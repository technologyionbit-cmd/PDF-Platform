<?php

require_once __DIR__ . '/../config/bootstrap.php';
setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    http_response_code(405);
    echo json_encode([
        "success" => false,
        "message" => "Only POST requests are allowed."
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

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
    $jobId = createProcessingJob($pdo, $user['id'], 'compress-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');

    if (!isset($_FILES["file"])) {
        throw new Exception("No PDF file was uploaded.");
    }

    if ($_FILES["file"]["error"] !== UPLOAD_ERR_OK) {
        throw new Exception("File upload failed.");
    }

    $inputFile = $_FILES["file"]["tmp_name"];

    if (!file_exists($inputFile)) {
        throw new Exception("Uploaded file does not exist.");
    }

    $extension = strtolower(
        pathinfo($_FILES["file"]["name"], PATHINFO_EXTENSION)
    );

    if ($extension !== "pdf") {
        throw new Exception("Only PDF files are supported.");
    }

    $uploadDirectory = fh_storage_dir('files') . '/';

    if (!is_dir($uploadDirectory)) {
        mkdir($uploadDirectory, 0777, true);
    }

    $fileName =
        "compressed_" .
        date("Ymd_His") .
        "_" .
        uniqid() .
        ".pdf";

    $outputFile = $uploadDirectory . $fileName;

    $ghostscript =
        fh_ghostscript_path();

    if (!file_exists($ghostscript)) {
        throw new Exception("Ghostscript was not found.");
    }

    // Shared runner (lib/process.php): -dSAFER, timeout, global concurrency limit,
    // partial output removed on failure.
    fh_ghostscript_run([
        '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.4', '-dPDFSETTINGS=/ebook',
        '-dNOPAUSE', '-dQUIET', '-dBATCH', '-sOutputFile=' . $outputFile, $inputFile,
    ], 'Ghostscript failed to compress the PDF.', ['outputs' => [$outputFile]]);
    $returnCode = 0;

    if ($returnCode !== 0) {
        throw new Exception(
            "Ghostscript failed to compress the PDF."
        );
    }

    if (!file_exists($outputFile)) {
        throw new Exception(
            "Compressed PDF was not created."
        );
    }

    $fileId = registerProcessedFile($pdo, $user['id'], fh_output_name($originalName, 'compressed'), $fileName, $outputFile, "application/pdf");
    
    if ($fileId && $jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    echo json_encode([
        "success" => true,
        "message" => "PDF compressed successfully!",
        "download_url" =>
            fh_download_url($fileName),
        "file_id" => $fileId
    ]);

} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', fh_public_error($e));
    }

    http_response_code(500);

    echo json_encode([
        "success" => false,
        "message" => fh_public_error($e)
    ]);
}