<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

function respond($success, $message, $downloadUrl = null, $fileName = null, $statusCode = 200)
{
    http_response_code($statusCode);

    $response = [
        "success" => $success,
        "message" => $message
    ];

    if ($downloadUrl !== null) {
        $response["download_url"] = $downloadUrl;
    }
    if ($fileName !== null) {
        $response["filename"] = $fileName;
    }

    echo json_encode($response);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respond(false, "Only POST requests are allowed.", null, null, 405);
}

$outputFile = null;
$jobId = null;

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'edit_pdf', 'Edit PDF');
} catch (Throwable $e) {
    // Continue even if history tracking fails
}

try {
    if (!isset($_FILES["file"]) || $_FILES["file"]["error"] !== UPLOAD_ERR_OK) {
        respond(false, "Please upload a valid PDF file.", null, null, 400);
    }

    $file = $_FILES["file"];
    $temporaryFile = $file["tmp_name"];
    $originalName = $file["name"];
    $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));

    if ($extension !== "pdf" || !is_uploaded_file($temporaryFile)) {
        throw new RuntimeException("Only valid PDF files are supported.");
    }

    $uploadDirectory = fh_storage_dir('files') . '/';

    if (!is_dir($uploadDirectory) && !mkdir($uploadDirectory, 0777, true)) {
        throw new RuntimeException("Unable to create the upload directory.");
    }

    $fileName = "edited_" . date("Ymd_His") . "_" . bin2hex(random_bytes(8)) . ".pdf";
    $outputFile = $uploadDirectory . $fileName;

    if (!move_uploaded_file($temporaryFile, $outputFile)) {
        throw new RuntimeException("Unable to save the uploaded file.");
    }

    if (!is_file($outputFile)) {
        throw new RuntimeException("Edited PDF could not be created.");
    }

    if ($user) {
        $fileId = registerProcessedFile($pdo, $user['id'], fh_output_name($originalName, 'edited'), $fileName, $outputFile, "application/pdf");
        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    respond(
        true,
        "Edited PDF saved successfully!",
        fh_download_url($fileName),
        $fileName
    );
} catch (Throwable $exception) {
    if ($outputFile !== null && is_file($outputFile)) {
        @unlink($outputFile);
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', fh_public_error($exception));
    }

    respond(false, fh_public_error($exception), null, null, 500);
}
