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

$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'add-blank-pages', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}



$temporaryInput = null;
$outputPath = null;

try {
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('PDF processing is not available.');
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException('PDF processing is not available.');
    }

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

    $placement = (string)($_POST['placement'] ?? '');

    if (!in_array($placement, ['before', 'after', 'end'], true)) {
        throw new RuntimeException('Please choose Before, After, or End placement.');
    }

    $blankPageCountInput = $_POST['blank_page_count'] ?? null;

    if (!is_string($blankPageCountInput) || !preg_match('/^\d+$/', $blankPageCountInput)) {
        throw new RuntimeException('Blank page count must be an integer from 1 to 50.');
    }

    $blankPageCount = (int)$blankPageCountInput;

    if ($blankPageCount < 1 || $blankPageCount > 50) {
        throw new RuntimeException('Blank page count must be an integer from 1 to 50.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to prepare PDF output.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/add_blank_input_' . $token . '.pdf';

    if (!move_uploaded_file($uploadedFile, $temporaryInput)) {
        throw new RuntimeException('Unable to process the uploaded PDF.');
    }

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = $pdf->setSourceFile($temporaryInput);

    if ($totalPages < 1) {
        throw new RuntimeException('The PDF does not contain any pages.');
    }

    $positionPage = null;

    if ($placement !== 'end') {
        $positionPageInput = $_POST['position_page'] ?? null;

        if (!is_string($positionPageInput) || !preg_match('/^\d+$/', $positionPageInput)) {
            throw new RuntimeException('Please enter a valid page number.');
        }

        $positionPage = (int)$positionPageInput;

        if ($positionPage < 1 || $positionPage > $totalPages) {
            throw new RuntimeException("Page number must be between 1 and {$totalPages}.");
        }
    }

    $outputName = 'blank_pages_added_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.pdf';
    $outputPath = $uploadsDirectory . '/' . $outputName;
    $lastPageSize = null;

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);
        $lastPageSize = $size;

        if ($placement === 'before' && $pageNumber === $positionPage) {
            for ($blankPage = 0; $blankPage < $blankPageCount; $blankPage++) {
                $pdf->AddPage($size['orientation'], [$size['width'], $size['height']]);
            }
        }

        $pdf->AddPage($size['orientation'], [$size['width'], $size['height']]);
        $pdf->useTemplate($templateId);

        if ($placement === 'after' && $pageNumber === $positionPage) {
            for ($blankPage = 0; $blankPage < $blankPageCount; $blankPage++) {
                $pdf->AddPage($size['orientation'], [$size['width'], $size['height']]);
            }
        }
    }

    if ($placement === 'end' && $lastPageSize !== null) {
        for ($blankPage = 0; $blankPage < $blankPageCount; $blankPage++) {
            $pdf->AddPage(
                $lastPageSize['orientation'],
                [$lastPageSize['width'], $lastPageSize['height']]
            );
        }
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath) || filesize($outputPath) === 0) {
        throw new RuntimeException('The output PDF could not be created.');
    }

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            $originalName,
            $outputName,
            $outputPath,
            'application/pdf'
        );

        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    } catch (Throwable $dbErr) {
        // Ignore DB registration errors, just proceed with returning the PDF
    }

    if ($jobId) {
        $downloadUrl = 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => "Added {$blankPageCount} blank page(s) successfully.",
        'download_url' => 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName),
        'download_text' => 'Download PDF With Blank Pages'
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
        'message' => $e->getMessage()
    ]);
} finally {
    if ($temporaryInput !== null && file_exists($temporaryInput)) {
        @unlink($temporaryInput);
    }
}
