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
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('Composer autoload.php was not found.');
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException('FPDI is not installed.');
    }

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

    $startNumber = filter_var(
        $_POST['start_number'] ?? 1,
        FILTER_VALIDATE_INT
    );

    if ($startNumber === false || $startNumber < 1) {
        throw new RuntimeException('Starting number must be at least 1.');
    }

    $position = (string)($_POST['position'] ?? 'center');
    $allowedPositions = ['left', 'center', 'right'];

    if (!in_array($position, $allowedPositions, true)) {
        throw new RuntimeException('Invalid page number position.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'page_numbers_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = $pdf->setSourceFile($temporaryFile);
    $bottomMargin = 12;
    $textHeight = 8;

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);

        $pdf->AddPage(
            $size['orientation'],
            [$size['width'], $size['height']]
        );
        $pdf->useTemplate($templateId);

        $pdf->SetFont('Arial', '', 10);
        $pdf->SetTextColor(0, 0, 0);
        $pdf->SetY($size['height'] - $bottomMargin - $textHeight);

        $pageLabel = 'Page ' . ($startNumber + $pageNumber - 1);
        $cellWidth = $size['width'] - 20;
        $alignment = 'C';

        if ($position === 'left') {
            $alignment = 'L';
        } elseif ($position === 'right') {
            $alignment = 'R';
        }

        $pdf->SetX(10);
        $pdf->Cell($cellWidth, $textHeight, $pageLabel, 0, 0, $alignment);
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The numbered PDF could not be created.');
    }

    echo json_encode([
        'success' => true,
        'message' => 'Page numbers added successfully!',
        'download_url' =>
            'http://localhost/OnlinePDFPlatform/backend/uploads/' .
            rawurlencode($outputName),
        'download_text' => 'Download Numbered PDF'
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
