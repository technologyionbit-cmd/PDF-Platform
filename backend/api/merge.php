<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

function respond($success, $message, $downloadUrl = null, $statusCode = 200)
{
    http_response_code($statusCode);

    $response = [
        "success" => $success,
        "message" => $message
    ];

    if ($downloadUrl !== null) {
        $response["download_url"] = $downloadUrl;
    }

    echo json_encode($response);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respond(false, "Only POST requests are allowed.", null, 405);
}

$outputFile = null;
$jobId = null;

$user = requireUser($pdo);
fh_validate_uploads(['files' => 'pdf']);

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'merge-pdf', 'Merge PDF Files');
} catch (Throwable $e) {
    // Continue even if history tracking fails
}

try {
    if (!isset($_FILES["files"]) || !is_array($_FILES["files"]["name"])) {
        respond(false, "Please upload at least 2 PDF files.", null, 400);
    }

    $files = $_FILES["files"];
    $fileCount = count($files["name"]);

    if ($fileCount < 2) {
        respond(false, "Please upload at least 2 PDF files.", null, 400);
    }

    $uploadDirectory = fh_storage_dir('files') . '/';

    if (!is_dir($uploadDirectory) && !mkdir($uploadDirectory, 0777, true)) {
        throw new RuntimeException("Unable to create the upload directory.");
    }

    require_once __DIR__ . "/../vendor/autoload.php";

    $pdf = new \setasign\Fpdi\Fpdi();

    for ($index = 0; $index < $fileCount; $index++) {
        if ($files["error"][$index] !== UPLOAD_ERR_OK) {
            throw new RuntimeException("One of the PDF uploads failed.");
        }

        $temporaryFile = $files["tmp_name"][$index];
        $originalName = $files["name"][$index];
        $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));

        if ($extension !== "pdf" || !is_uploaded_file($temporaryFile)) {
            throw new RuntimeException("Only valid PDF files are supported.");
        }

        $fileHeader = file_get_contents($temporaryFile, false, null, 0, 5);

        if ($fileHeader !== "%PDF-") {
            throw new RuntimeException("One of the uploaded files is not a valid PDF.");
        }

        $pageCount = fh_fpdi_set_source($pdf, $temporaryFile);

        for ($pageNumber = 1; $pageNumber <= $pageCount; $pageNumber++) {
            $templateId = $pdf->importPage($pageNumber);
            $pageSize = $pdf->getTemplateSize($templateId);

            $pdf->AddPage(
                $pageSize["orientation"],
                [$pageSize["width"], $pageSize["height"]]
            );
            $pdf->useTemplate($templateId);
        }
    }

    $fileName = "merged_" . date("Ymd_His") . "_" . bin2hex(random_bytes(8)) . ".pdf";
    $outputFile = $uploadDirectory . $fileName;
    $pdf->Output("F", $outputFile);

    if (!is_file($outputFile)) {
        throw new RuntimeException("Merged PDF could not be created.");
    }

    if ($user) {
        $fileId = registerProcessedFile($pdo, $user['id'], fh_output_name($_FILES['files']['name'][0] ?? null, 'merged'), $fileName, $outputFile, "application/pdf");
        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    respond(
        true,
        "PDF files merged successfully!",
        fh_download_url($fileName)
    );
} catch (Throwable $exception) {
    if ($outputFile !== null && is_file($outputFile)) {
        @unlink($outputFile);
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', fh_public_error($exception));
    }

    respond(false, fh_public_error($exception), null, 500);
}
