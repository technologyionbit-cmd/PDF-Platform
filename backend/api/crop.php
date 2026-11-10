<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'message' => 'Only POST requests are allowed.'
    ]);
    exit;
}

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'crop', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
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

    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        throw new RuntimeException('Please upload one PDF file.');
    }

    if (is_array($_FILES['file']['name'] ?? null)) {
        throw new RuntimeException('Please upload exactly one PDF file.');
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

    if (file_get_contents($temporaryFile, false, null, 0, 5) !== '%PDF-') {
        throw new RuntimeException('The uploaded PDF is not valid.');
    }

    $marginNames = ['top', 'right', 'bottom', 'left'];
    $margins = [];
    $maximumMargin = 500.0;

    foreach ($marginNames as $marginName) {
        $value = $_POST[$marginName] ?? '0';

        if (is_array($value) || !is_string($value) || trim($value) === '' ||
            !is_numeric($value)) {
            throw new RuntimeException('Crop margins must be numeric values.');
        }

        $margin = (float)$value;

        if (!is_finite($margin) || $margin < 0 || $margin > $maximumMargin) {
            throw new RuntimeException('Crop margins must be between 0 and 500 mm.');
        }

        $margins[$marginName] = $margin;
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'cropped_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = fh_fpdi_set_source($pdf, $temporaryFile);

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $sourceSize = $pdf->getTemplateSize($templateId);

        $croppedWidth =
            $sourceSize['width'] - $margins['left'] - $margins['right'];
        $croppedHeight =
            $sourceSize['height'] - $margins['top'] - $margins['bottom'];

        if ($croppedWidth <= 0 || $croppedHeight <= 0) {
            throw new RuntimeException(
                "Crop margins are too large for page {$pageNumber}."
            );
        }

        $pdf->AddPage(
            $sourceSize['orientation'],
            [$croppedWidth, $croppedHeight]
        );
        $pdf->useTemplate(
            $templateId,
            -$margins['left'],
            -$margins['top']
        );
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The cropped PDF could not be created.');
    }

    // Register the output so the authenticated download endpoint can serve it.
    $croppedName = preg_replace('/\.pdf$/i', '', fh_sanitize_filename((string)($_FILES['file']['name'] ?? 'document.pdf'))) . '_cropped.pdf';
    $fileId = registerProcessedFile($pdo, $user['id'], $croppedName, $outputName, $outputPath, 'application/pdf');
    if (!$fileId) {
        throw new RuntimeException('The cropped PDF could not be stored.');
    }
    if ($jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

        if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    echo json_encode([
        'success' => true,
        'message' => 'PDF cropped successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Cropped PDF'
    ]);
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    http_response_code(400);
    echo json_encode([
        'success' => false,
        'message' => fh_public_error($e)
    ]);
}
