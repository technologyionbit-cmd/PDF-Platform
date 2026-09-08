<?php

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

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

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    $ghostscript = 'C:\\Program Files\\gs\\gs10.07.1\\bin\\gswin64c.exe';

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('Ghostscript was not found.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'extracted_text_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.txt';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $command =
        escapeshellarg($ghostscript) .
        ' -sDEVICE=txtwrite' .
        ' -dNOPAUSE' .
        ' -dBATCH' .
        ' -dSAFER' .
        ' -sOutputFile=' . escapeshellarg($outputPath) .
        ' ' . escapeshellarg($temporaryFile);

    exec($command, $commandOutput, $returnCode);

    if ($returnCode !== 0 || !file_exists($outputPath)) {
        throw new RuntimeException('Ghostscript failed to extract text from the PDF.');
    }

    $message = filesize($outputPath) > 0
        ? 'PDF text extracted successfully!'
        : 'PDF processed successfully, but no extractable text was found.';

    echo json_encode([
        'success' => true,
        'message' => $message,
        'download_url' =>
            'http://localhost/OnlinePDFPlatform/backend/uploads/' .
            rawurlencode($outputName),
        'download_text' => 'Download Extracted Text'
    ]);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
