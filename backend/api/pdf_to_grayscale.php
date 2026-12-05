<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.'
    ]);
    exit;
}

/**
 * Refuse a password-protected (encrypted) PDF before a job is created. The shared upload
 * validation accepts encrypted PDFs (the Unlock tool needs them); this tool must not convert
 * them. A missing or repeated "file" upload is left to the checks further down.
 */
function fh_grayscale_reject_encrypted_pdf(array $upload): void
{
    if (is_array($upload['tmp_name'] ?? null) || (int)($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        return;
    }
    try {
        $summary = FhPdfStructure::inspectFile((string)$upload['tmp_name']);
    } catch (FhPdfException $e) {
        fh_api_error('pdf_damaged');
        return;
    }
    if ($summary['encrypted']) {
        fh_api_error('pdf_encrypted');
    }
}

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);
fh_grayscale_reject_encrypted_pdf($_FILES['file'] ?? []);
// Refuse before a job is created when the engine is missing (no failed job, no notification).
if (!fh_ghostscript_available()) {
    fh_api_error('engine_unavailable', ['engine' => 'ghostscript']);
}


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'pdf-to-grayscale', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}



$temporaryInput = null;
$outputPath = null;

try {
    if (!isset($_FILES['file']) || is_array($_FILES['file']['name'])) {
        throw new RuntimeException('Please upload exactly one PDF file.');
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PDF could not be processed.');
    }

    $uploadedFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (!is_uploaded_file($uploadedFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    // Size limits: one per upload kind (MAX_UPLOAD_MB_*), enforced by fh_validate_uploads().

    $signature = file_get_contents($uploadedFile, false, null, 0, 5);

    if ($signature !== '%PDF-') {
        throw new RuntimeException('The uploaded file is not a valid PDF.');
    }

    $ghostscript = fh_ghostscript_path();

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('PDF conversion is not available.');
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to prepare PDF output.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/grayscale_input_' . $token . '.pdf';

    if (!move_uploaded_file($uploadedFile, $temporaryInput)) {
        throw new RuntimeException('Unable to process the uploaded PDF.');
    }

    $outputName = 'grayscale_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.pdf';
    $outputPath = $uploadsDirectory . '/' . $outputName;
    fh_ghostscript_run([
        '-sDEVICE=pdfwrite', '-sColorConversionStrategy=Gray', '-sProcessColorModel=DeviceGray',
        '-dOverrideICC', '-dNOPAUSE', '-dBATCH', '-sOutputFile=' . $outputPath, $temporaryInput,
    ], 'The PDF could not be converted to grayscale.', ['outputs' => [$outputPath]]);
    $returnCode = 0;

    if ($returnCode !== 0 || !file_exists($outputPath) || filesize($outputPath) === 0) {
        throw new RuntimeException('The PDF could not be converted to grayscale.');
    }

    $outputSignature = file_get_contents($outputPath, false, null, 0, 5);

    if ($outputSignature !== '%PDF-') {
        throw new RuntimeException('The converted PDF could not be verified.');
    }

    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        fh_output_name($_FILES['file']['name'] ?? null, 'grayscale'), // T5-12: never the input's exact name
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
        'message' => 'PDF converted to grayscale successfully.',
        'download_url' => $downloadUrl,
        'download_text' => 'Download Grayscale PDF'
    ]);
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => fh_public_error($e)
    ]);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }
}
