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

    if (filesize($uploadedFile) > 25 * 1024 * 1024) {
        throw new RuntimeException('The PDF must not exceed 25 MB.');
    }

    $signature = file_get_contents($uploadedFile, false, null, 0, 5);

    if ($signature !== '%PDF-') {
        throw new RuntimeException('The uploaded file is not a valid PDF.');
    }

    $ghostscript = 'C:\\Program Files\\gs\\gs10.07.1\\bin\\gswin64c.exe';

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('PDF conversion is not available.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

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
    $command =
        escapeshellarg($ghostscript) .
        ' -sDEVICE=pdfwrite' .
        ' -sColorConversionStrategy=Gray' .
        ' -sProcessColorModel=DeviceGray' .
        ' -dOverrideICC' .
        ' -dNOPAUSE' .
        ' -dBATCH' .
        ' -dSAFER' .
        ' -sOutputFile=' . escapeshellarg($outputPath) .
        ' ' . escapeshellarg($temporaryInput) .
        ' 2>&1';

    exec($command, $commandOutput, $returnCode);

    if ($returnCode !== 0 || !file_exists($outputPath) || filesize($outputPath) === 0) {
        throw new RuntimeException('The PDF could not be converted to grayscale.');
    }

    $outputSignature = file_get_contents($outputPath, false, null, 0, 5);

    if ($outputSignature !== '%PDF-') {
        throw new RuntimeException('The converted PDF could not be verified.');
    }

    echo json_encode([
        'success' => true,
        'message' => 'PDF converted to grayscale successfully.',
        'download_url' => 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName),
        'download_text' => 'Download Grayscale PDF'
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
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }
}
