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

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);


$outputFile = null;
$jobId = null;

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'split-pdf', 'Split PDF');
    if (!isset($_FILES["file"]) || !is_array($_FILES["file"])) {
        respond(false, "Please upload one PDF file.", null, 400);
    }

    $file = $_FILES["file"];

    if ($file["error"] !== UPLOAD_ERR_OK) {
        respond(false, "The PDF upload failed.", null, 400);
    }

    $temporaryFile = $file["tmp_name"];
    $extension = strtolower(pathinfo($file["name"], PATHINFO_EXTENSION));

    if ($extension !== "pdf" || !is_uploaded_file($temporaryFile)) {
        respond(false, "Only a valid PDF file is supported.", null, 400);
    }

    $fileHeader = file_get_contents($temporaryFile, false, null, 0, 5);

    if ($fileHeader !== "%PDF-") {
        respond(false, "The uploaded file is not a valid PDF.", null, 400);
    }

    $startPage = filter_var(
        $_POST["start_page"] ?? null,
        FILTER_VALIDATE_INT
    );
    $endPage = filter_var(
        $_POST["end_page"] ?? null,
        FILTER_VALIDATE_INT
    );

    if ($startPage === false || $endPage === false) {
        respond(false, "Start page and end page must be integers.", null, 400);
    }

    if ($startPage < 1 || $endPage < $startPage) {
        respond(false, "Please enter a valid page range.", null, 400);
    }

    $uploadDirectory = fh_storage_dir('files') . '/';

    if (!is_dir($uploadDirectory) && !mkdir($uploadDirectory, 0777, true)) {
        throw new RuntimeException("Unable to create the upload directory.");
    }

    require_once __DIR__ . "/../vendor/autoload.php";

    $pdf = new \setasign\Fpdi\Fpdi();
    $pageCount = fh_fpdi_set_source($pdf, $temporaryFile);

    if ($endPage > $pageCount) {
        respond(
            false,
            "The requested page range exceeds the number of pages in the PDF.",
            null,
            400
        );
    }

    for ($pageNumber = $startPage; $pageNumber <= $endPage; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $pageSize = $pdf->getTemplateSize($templateId);

        $pdf->AddPage(
            $pageSize["orientation"],
            [$pageSize["width"], $pageSize["height"]]
        );
        $pdf->useTemplate($templateId);
    }

    $fileName = "split_" . date("Ymd_His") . "_" . bin2hex(random_bytes(8)) . ".pdf";
    $outputFile = $uploadDirectory . $fileName;
    $pdf->Output("F", $outputFile);

    if (!is_file($outputFile)) {
        throw new RuntimeException("Split PDF could not be created.");
    }

    if ($user) {
        $fileId = registerProcessedFile($pdo, $user['id'], fh_output_name($_FILES['file']['name'] ?? null, 'split'), $fileName, $outputFile, "application/pdf");
        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    }

    if ($jobId) {
        $downloadUrl = fh_download_url($fileName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    respond(
        true,
        "PDF split successfully!",
        fh_download_url($fileName)
    );
} catch (Throwable $exception) {
    if ($outputFile !== null && is_file($outputFile)) {
        unlink($outputFile);
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', fh_public_error($exception));
    }

    respond(false, fh_public_error($exception), null, 500);
}
