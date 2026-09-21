<?php

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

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

    $uploadDirectory = __DIR__ . "/../uploads/";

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
        "C:\\Program Files\\gs\\gs10.07.1\\bin\\gswin64c.exe";

    if (!file_exists($ghostscript)) {
        throw new Exception("Ghostscript was not found.");
    }

    $command =
        '"' . $ghostscript . '"' .
        ' -sDEVICE=pdfwrite' .
        ' -dCompatibilityLevel=1.4' .
        ' -dPDFSETTINGS=/ebook' .
        ' -dNOPAUSE' .
        ' -dQUIET' .
        ' -dBATCH' .
        ' -sOutputFile="' . $outputFile . '"' .
        ' "' . $inputFile . '"';

    exec($command, $output, $returnCode);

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

    $fileId = registerProcessedFile($pdo, $user['id'], "compressed_" . $originalName, $fileName, $outputFile, "application/pdf");
    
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
            "http://localhost/OnlinePDFPlatform/backend/api/download.php?file=" .
            rawurlencode($fileName),
        "file_id" => $fileId
    ]);

} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', $e->getMessage());
    }

    http_response_code(500);

    echo json_encode([
        "success" => false,
        "message" => $e->getMessage()
    ]);
}