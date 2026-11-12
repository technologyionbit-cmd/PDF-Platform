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
    $jobId = createProcessingJob($pdo, $user['id'], 'page-numbers', $originalName);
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

    // T5-14: localised label. format: number | page (default) | page_of | fraction.
    // language: en | ar | fr | es (default: the account's language, else English).
    $format = (string)($_POST['format'] ?? 'page');
    if (!in_array($format, ['number', 'page', 'page_of', 'fraction'], true)) {
        throw new FhApiError('option_invalid');
    }
    $labelLanguage = null;
    if (isset($_POST['language']) && $_POST['language'] !== '') {
        $labelLanguage = fh_valid_language($_POST['language']);
        if ($labelLanguage === null) {
            throw new FhApiError('language_invalid');
        }
    }
    $labelLanguage = $labelLanguage ?? fh_user_language($pdo, (int)$user['id']) ?? 'en';
    $labelTemplates = [
        'en' => ['page' => 'Page {n}', 'page_of' => 'Page {n} of {total}'],
        'ar' => ['page' => 'صفحة {n}', 'page_of' => 'صفحة {n} من {total}'],
        'fr' => ['page' => 'Page {n}', 'page_of' => 'Page {n} sur {total}'],
        'es' => ['page' => 'Página {n}', 'page_of' => 'Página {n} de {total}'],
    ];

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'page_numbers_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    // Unicode-capable FPDI (embedded fonts, Arabic shaping): see lib/unicode_text.php.
    require_once __DIR__ . '/../lib/unicode_text.php';
    $pdf = new FhUnicodePdf();
    // The label sits inside FPDF's default 2 cm auto-break zone; without this every
    // page number spilled onto an extra blank page (pages were doubled).
    $pdf->SetAutoPageBreak(false);
    $totalPages = fh_fpdi_set_source($pdf, $temporaryFile);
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

        $pdf->SetTextColor(0, 0, 0);

        $n = (string)($startNumber + $pageNumber - 1);
        $total = (string)($startNumber + $totalPages - 1);
        if ($format === 'number') {
            $pageLabel = $n;
        } elseif ($format === 'fraction') {
            $pageLabel = $n . ' / ' . $total;
        } else {
            $pageLabel = strtr($labelTemplates[$labelLanguage][$format], ['{n}' => $n, '{total}' => $total]);
        }

        // Same placement as before: 10 mm side margins, label centred in an 8 mm band whose
        // bottom is 12 mm above the page edge.
        $labelWidth = $pdf->fhTextWidth($pageLabel, 10);
        if ($position === 'left') {
            $x = 10;
        } elseif ($position === 'right') {
            $x = $size['width'] - 10 - $labelWidth;
        } else {
            $x = ($size['width'] - $labelWidth) / 2;
        }
        $baseline = $size['height'] - $bottomMargin - ($textHeight / 2) + 1.3;
        $pdf->fhText($x, $baseline, $pageLabel, 10);
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The numbered PDF could not be created.');
    }
    
    $pdfOriginalName = preg_replace('/\.pdf$/i', '_numbered.pdf', $originalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['file']['name'] ?? null, 'numbered'), // T5-12: never the input's exact name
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
        'message' => 'Page numbers added successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Numbered PDF'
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
