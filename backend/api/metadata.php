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
    $jobId = createProcessingJob($pdo, $user['id'], 'edit-metadata', $originalName);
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

    $fields = ['title', 'author', 'subject', 'keywords'];
    $metadata = [];

    foreach ($fields as $field) {
        $value = $_POST[$field] ?? '';

        if (!is_string($value)) {
            throw new RuntimeException('Metadata fields must be text values.');
        }

        // Valid UTF-8 only (FPDF converts it to UTF-16BE for the Info dictionary).
        $value = trim(mb_scrub($value, 'UTF-8'));
        if (mb_strlen($value) > 500) {
            throw new FhUserError('Metadata values must be 500 characters or fewer.');
        }
        $metadata[$field] = $value;
    }

    if ($metadata['title'] === '' &&
        $metadata['author'] === '' &&
        $metadata['subject'] === '' &&
        $metadata['keywords'] === '') {
        throw new RuntimeException('Please provide at least one metadata field.');
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'metadata_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $pdf = new \setasign\Fpdi\Fpdi();

    $pdf->SetTitle($metadata['title'], true); // input is UTF-8 (was double-encoded)
    $pdf->SetAuthor($metadata['author'], true);
    $pdf->SetSubject($metadata['subject'], true);
    $pdf->SetKeywords($metadata['keywords'], true);

    $totalPages = fh_fpdi_set_source($pdf, $temporaryFile);

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);

        $pdf->AddPage(
            $size['orientation'],
            [$size['width'], $size['height']]
        );
        $pdf->useTemplate($templateId);
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The metadata PDF could not be created.');
    }
    
    $pdfOriginalName = preg_replace('/\.pdf$/i', '_metadata.pdf', $originalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['file']['name'] ?? null, 'metadata'), // T5-12: never the input's exact name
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
        'message' => 'PDF metadata updated successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Metadata PDF'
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
