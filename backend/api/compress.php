<?php

header("Content-Type: application/json");

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    echo json_encode([
        "success" => false,
        "message" => "Only POST requests are allowed."
    ]);
    exit;
}

try {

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

    echo json_encode([
        "success" => true,
        "message" => "PDF compressed successfully!",
        "download_url" =>
            "http://localhost/OnlinePDFPlatform/backend/uploads/" .
            $fileName
    ]);

} catch (Throwable $e) {

    http_response_code(500);

    echo json_encode([
        "success" => false,
        "message" => $e->getMessage()
    ]);
}