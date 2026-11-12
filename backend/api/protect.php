<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

require_once __DIR__ . '/../config/bootstrap.php';
setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.'
    ]);
    exit;
}

$user = validateSession($pdo);
if (!$user) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}
fh_validate_uploads(['file' => 'pdf']);
// Refuse before a job is created when the engine is missing (no failed job, no notification).
if (!fh_ghostscript_available()) {
    fh_api_error('engine_unavailable', ['engine' => 'ghostscript']);
}


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'protect-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$outputPath = null;

try {
    if (!isset($_FILES['file'])) {
        throw new RuntimeException('Please upload one PDF file.');
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PDF could not be processed.');
    }

    $temporaryFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $password = (string)($_POST['password'] ?? '');

    $passwordError = fh_pdf_password_error($password, true);
    if ($passwordError !== null) {
        throw new FhUserError($passwordError);
    }

    $ghostscript = fh_ghostscript_path();

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('Ghostscript was not found.');
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'protected_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    // The password goes through a private argument file, never the command line
    // (other local users can read process command lines).
    fh_ghostscript_run([
        '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.4', '-dNOPAUSE', '-dBATCH',
        '-sOutputFile=' . $outputPath, $temporaryFile,
    ], 'Ghostscript failed to protect the PDF.', [
        'secret_args' => ['-sOwnerPassword=' . $password, '-sUserPassword=' . $password],
        'outputs' => [$outputPath],
    ]);
    $returnCode = 0;

    if ($returnCode !== 0 || !file_exists($outputPath)) {
        throw new RuntimeException('Ghostscript failed to protect the PDF.');
    }
    
    $pdfOriginalName = preg_replace('/\.pdf$/i', '_protected.pdf', $originalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['file']['name'] ?? null, 'protected'), // T5-12: never the input's exact name
            $outputName,
            $outputPath,
            'application/pdf'
        );

        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    } catch (Throwable $dbErr) {
        // Ignore DB registration errors
    }

    if ($jobId) {
        $downloadUrl = fh_download_url($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'PDF protected successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Protected PDF'
    ]);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }
    
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => fh_public_error($e)
    ]);
}
