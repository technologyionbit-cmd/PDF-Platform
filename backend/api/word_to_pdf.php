<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Only POST requests are allowed.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$user = validateSession($pdo);
if (!$user) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}
fh_validate_uploads(['file' => 'word']);
// Refuse before a job is created when ConvertAPI is not configured (no failed job, no notification).
if (!fh_convertapi_configured()) {
    fh_api_error('engine_not_configured', ['engine' => 'convertapi']);
}


try {
    $jobId = createProcessingJob($pdo, $user['id'], 'word-to-pdf', 'Word to PDF');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$temporaryInput = null;
$outputPath = null;

try {
    $secret = fh_convertapi_secret();
    if (!$secret || trim($secret) === '') {
        throw new RuntimeException('Conversion service is not configured.');
    }

    if (!function_exists('curl_init')) {
        throw new RuntimeException('Server conversion support is unavailable.');
    }

    if (!isset($_FILES['file']) || is_array($_FILES['file']['name'])) {
        throw new RuntimeException('Please upload exactly one Word document.');
    }

    $uploadedFile = $_FILES['file'];

    if ($uploadedFile['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded Word document could not be processed.');
    }

    if (!is_uploaded_file($uploadedFile['tmp_name'])) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $originalName = $uploadedFile['name'] ?? 'document.docx';
    $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));

    if ($extension !== 'doc' && $extension !== 'docx') {
        throw new RuntimeException('Only Word documents (.doc or .docx) are supported.');
    }

    // Size limits: one per upload kind (MAX_UPLOAD_MB_*), enforced by fh_validate_uploads().

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/word_to_pdf_input_' . $token . '.' . $extension;

    if (!move_uploaded_file($uploadedFile['tmp_name'], $temporaryInput)) {
        throw new RuntimeException('Unable to store the uploaded Word document.');
    }

    $mimeType = $extension === 'doc' ? 'application/msword' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    $convertUrl = fh_convertapi_url('/convert/' . $extension . '/to/pdf');

    $curl = curl_init($convertUrl);
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . trim($secret)
        ],
        CURLOPT_POSTFIELDS => [
            'File' => new CURLFile(
                $temporaryInput,
                $mimeType,
                $originalName
            )
        ],
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => fh_convertapi_timeout(),
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2
    ]);

    $response = curl_exec($curl);
    $curlError = curl_error($curl);
    $statusCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    // curl_close() is a no-op since PHP 8.0 and deprecated in 8.5
    unset($curl);

    if ($response === false || $curlError !== '') {
        throw new RuntimeException('Unable to contact the conversion service.');
    }

    $data = json_decode($response, true);

    if ($statusCode < 200 || $statusCode >= 300 || !is_array($data) || empty($data['Files'][0]['FileData'])) {
        throw new RuntimeException('The Word document could not be converted to PDF.');
    }

    $pdfData = base64_decode($data['Files'][0]['FileData'], true);

    if ($pdfData === false || substr($pdfData, 0, 5) !== "%PDF-") {
        throw new RuntimeException('The conversion service returned an invalid PDF document.');
    }

    $outputName = 'word_to_pdf_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.pdf';
    $outputPath = $uploadsDirectory . '/' . $outputName;

    if (file_put_contents($outputPath, $pdfData) === false || filesize($outputPath) === 0) {
        throw new RuntimeException('Unable to save the converted PDF document.');
    }

    $pdfOriginalName = pathinfo($originalName, PATHINFO_FILENAME) . '.pdf';
    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        $pdfOriginalName,
        $outputName,
        $outputPath,
        'application/pdf'
    );

    if ($fileId && $jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

    if ($jobId) {
        $downloadUrl = fh_download_url($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'Word document converted to PDF successfully.',
        'download_url' => fh_download_url($outputName),
        'download_text' => 'Download PDF Document'
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    $errorMsg = $e instanceof RuntimeException ? fh_public_error($e) : 'Unable to convert the Word document.';

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', $errorMsg);
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $errorMsg
    ], JSON_UNESCAPED_UNICODE);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }
}
