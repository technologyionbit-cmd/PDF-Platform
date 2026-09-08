<?php

header("Content-Type: application/json");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST");
header("Access-Control-Allow-Headers: Content-Type");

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

try {
    if (!isset($_FILES["files"]) || !is_array($_FILES["files"]["name"])) {
        respond(false, "Please upload at least 2 PDF files.", null, 400);
    }

    $files = $_FILES["files"];
    $fileCount = count($files["name"]);

    if ($fileCount < 2) {
        respond(false, "Please upload at least 2 PDF files.", null, 400);
    }

    $uploadDirectory = __DIR__ . "/../uploads/";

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

        $pageCount = $pdf->setSourceFile($temporaryFile);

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

    respond(
        true,
        "PDF files merged successfully!",
        "http://localhost/OnlinePDFPlatform/backend/uploads/" . $fileName
    );
} catch (Throwable $exception) {
    if ($outputFile !== null && is_file($outputFile)) {
        unlink($outputFile);
    }

    respond(false, $exception->getMessage(), null, 500);
}
