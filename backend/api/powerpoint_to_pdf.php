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

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'powerpoint-to-pdf', 'PowerPoint to PDF');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$temporaryInput = null;
$outputPath = null;

try {
    $secret = getenv('CONVERT_API_SECRET');
    if (!$secret || trim($secret) === '') {
        throw new RuntimeException('Conversion service is not configured.');
    }

    if (!function_exists('curl_init')) {
        throw new RuntimeException('Server conversion support is unavailable.');
    }

    if (!isset($_FILES['file']) || is_array($_FILES['file']['name'])) {
        throw new RuntimeException('Please upload exactly one PowerPoint file.');
    }

    $uploadedFile = $_FILES['file'];

    if ($uploadedFile['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PowerPoint file could not be processed.');
    }

    if (!is_uploaded_file($uploadedFile['tmp_name'])) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $originalName = $uploadedFile['name'] ?? 'presentation.pptx';

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pptx') {
        throw new RuntimeException('Only PowerPoint .pptx files are supported.');
    }

    if (filesize($uploadedFile['tmp_name']) > 25 * 1024 * 1024) {
        throw new RuntimeException('The PowerPoint file must not exceed 25 MB.');
    }

    $signature = file_get_contents($uploadedFile['tmp_name'], false, null, 0, 4);

    if ($signature !== "PK\x03\x04") {
        throw new RuntimeException('The uploaded file is not a valid PowerPoint document.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/powerpoint_to_pdf_input_' . $token . '.pptx';

    if (!move_uploaded_file($uploadedFile['tmp_name'], $temporaryInput)) {
        throw new RuntimeException('Unable to store the uploaded PowerPoint file.');
    }

    $curl = curl_init('https://v2.convertapi.com/convert/pptx/to/pdf');
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . trim($secret)
        ],
        CURLOPT_POSTFIELDS => [
            'File' => new CURLFile(
                $temporaryInput,
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'presentation.pptx'
            )
        ],
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => 180,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2
    ]);

    $response = curl_exec($curl);
    $curlError = curl_error($curl);
    $statusCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    curl_close($curl);

    if ($response === false || $curlError !== '') {
        throw new RuntimeException('Unable to contact the conversion service.');
    }

    $data = json_decode($response, true);

    if ($statusCode < 200 || $statusCode >= 300 || !is_array($data) || empty($data['Files'][0]['FileData'])) {
        throw new RuntimeException('The PowerPoint file could not be converted to PDF.');
    }

    $pdfData = base64_decode($data['Files'][0]['FileData'], true);

    if ($pdfData === false || substr($pdfData, 0, 5) !== '%PDF-') {
        throw new RuntimeException('The conversion service returned an invalid PDF.');
    }

    $outputName = 'powerpoint_to_pdf_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.pdf';
    $outputPath = $uploadsDirectory . '/' . $outputName;

    if (file_put_contents($outputPath, $pdfData) === false || filesize($outputPath) === 0) {
        throw new RuntimeException('Unable to save the converted PDF.');
    }

    $pdfOriginalName = preg_replace('/\.(pptx|ppt)$/i', '.pdf', $originalName);

    try {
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
    } catch (Throwable $dbErr) {
        // Ignore DB registration errors, just proceed with returning the PDF
    }

    if ($jobId) {
        $downloadUrl = 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'PowerPoint converted to PDF successfully.',
        'download_url' => 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName),
        'download_text' => 'Download PDF Document'
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    $errorMsg = $e instanceof RuntimeException ? $e->getMessage() : 'Unable to convert the PowerPoint file.';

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
