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
    $jobId = createProcessingJob($pdo, $user['id'], 'watermark', $originalName);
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

    if (!isset($_FILES['file'])) {
        throw new RuntimeException('Please upload one PDF file.');
    }

    if ($_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('The uploaded PDF could not be processed.');
    }

    $temporaryFile = $_FILES['file']['tmp_name'];
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $watermarkText = trim((string)($_POST['watermark_text'] ?? ''));

    if (mb_strlen($watermarkText) > 200) {
        throw new FhUserError('Watermark text must be 200 characters or fewer.');
    }

    if ($watermarkText === '') {
        throw new RuntimeException('Please enter watermark text.');
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'watermarked_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    // Unicode-capable FPDI (embedded TTF fonts, Arabic shaping) - see lib/unicode_text.php
    require_once __DIR__ . '/../lib/unicode_text.php';
    $pdf = new FhUnicodePdf();
    $watermarkText = $pdf->fhRenderableText($watermarkText); // T5-13: no empty boxes for emoji
    $totalPages = fh_fpdi_set_source($pdf, $temporaryFile);

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);

        $pdf->AddPage(
            $size['orientation'],
            [$size['width'], $size['height']]
        );
        $pdf->useTemplate($templateId);

        // Centred horizontally; baseline placed so the 24 pt text is vertically centred.
        $pdf->SetTextColor(150, 150, 150);
        $textWidth = $pdf->fhTextWidth($watermarkText, 24, 'B');
        $pdf->fhText(($size['width'] - $textWidth) / 2, ($size['height'] / 2) + 3, $watermarkText, 24, 'B');
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The watermarked PDF could not be created.');
    }

    $pdfOriginalName = preg_replace('/\.pdf$/i', '_watermarked.pdf', $originalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['file']['name'] ?? null, 'watermarked'), // T5-12: never the input's exact name
            $outputName,
            $outputPath,
            'application/pdf'
        );

        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    } catch (Throwable $dbErr) {
        // Ignore DB registration errors
    }

    if ($jobId) {
        $downloadUrl = fh_download_url($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'Watermark added successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Watermarked PDF'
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
