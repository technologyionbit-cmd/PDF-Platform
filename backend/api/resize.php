<?php

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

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
    $jobId = createProcessingJob($pdo, $user['id'], 'resize-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');


    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    $resizeMode = (string)($_POST['resize_mode'] ?? '');
    $allowedModes = ['original', 'a4', 'letter'];

    if (!in_array($resizeMode, $allowedModes, true)) {
        throw new RuntimeException('Invalid resize mode.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'resized_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = $pdf->setSourceFile($temporaryFile);

    foreach (range(1, $totalPages) as $pageNumber) {
        $templateId = $pdf->importPage($pageNumber);
        $sourceSize = $pdf->getTemplateSize($templateId);

        if ($resizeMode === 'original') {
            $pageWidth = $sourceSize['width'];
            $pageHeight = $sourceSize['height'];
            $x = 0;
            $y = 0;
            $templateWidth = $pageWidth;
            $templateHeight = $pageHeight;
        } else {
            $isLandscape = $sourceSize['orientation'] === 'L';
            $shortSide = $resizeMode === 'a4' ? 210 : 216;
            $longSide = $resizeMode === 'a4' ? 297 : 279;

            $pageWidth = $isLandscape ? $longSide : $shortSide;
            $pageHeight = $isLandscape ? $shortSide : $longSide;

            $scale = min(
                $pageWidth / $sourceSize['width'],
                $pageHeight / $sourceSize['height']
            );

            $templateWidth = $sourceSize['width'] * $scale;
            $templateHeight = $sourceSize['height'] * $scale;
            $x = ($pageWidth - $templateWidth) / 2;
            $y = ($pageHeight - $templateHeight) / 2;
        }

        $orientation = $pageWidth > $pageHeight ? 'L' : 'P';

        $pdf->AddPage(
            $orientation,
            [$pageWidth, $pageHeight]
        );
        $pdf->useTemplate(
            $templateId,
            $x,
            $y,
            $templateWidth,
            $templateHeight
        );
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The resized PDF could not be created.');
    }

    
    $pdfOriginalName = pathinfo($originalName, PATHINFO_FILENAME) . '.pdf';
    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        $pdfOriginalName,
        $outputName,
        $outputPath,
        'application/pdf'
    );

    if ($fileId && $jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

    if ($jobId) { 
        $downloadUrl = 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl); 
    }
    echo json_encode([
        'success' => true,
        'message' => 'PDF resized successfully!',
        'download_url' =>
            'http://localhost/OnlinePDFPlatform/backend/uploads/' .
            rawurlencode($outputName),
        'download_text' => 'Download Resized PDF'
    ]);
} catch (Throwable $e) {
    if ($outputPath !== null && file_exists($outputPath)) {
        if (is_file($outputPath)) { if (is_file($outputPath)) { @unlink($outputPath); } }
    }

    if ($jobId) { updateJobStatus($pdo, $jobId, 'failed'); }
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => $e->getMessage()
    ]);
}
