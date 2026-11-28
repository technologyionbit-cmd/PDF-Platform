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
    echo json_encode([
        'success' => false,
        'message' => 'Failed to create processing job.'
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

    if (strtolower(pathinfo($originalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('Only PDF files are supported.');
    }

    if (!is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    $watermarkText = trim((string) ($_POST['watermark_text'] ?? ''));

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

    require_once __DIR__ . '/../lib/unicode_text.php';

    $pdf = new FhUnicodePdf();
    $watermarkText = $pdf->fhRenderableText($watermarkText);
    $totalPages = fh_fpdi_set_source($pdf, $temporaryFile);

    // By default, keep the old behavior: watermark every page.
    $pageMode = (string) ($_POST['page_mode'] ?? 'all');

    if (!in_array($pageMode, ['all', 'specific'], true)) {
        throw new FhUserError('Invalid watermark page selection mode.');
    }

    // Set of selected page numbers, keyed for fast lookup on large PDFs.
    $selectedPages = [];

    if ($pageMode === 'specific') {
        $pagesInput = trim((string) ($_POST['pages'] ?? ''));

        if ($pagesInput === '') {
            throw new FhUserError('Please select at least one page.');
        }

        foreach (explode(',', $pagesInput) as $entry) {
            $entry = trim($entry);

            // Accept individual pages (1,10,40) and ranges (5-8).
            if (!preg_match('/\A([0-9]+)(?:\s*-\s*([0-9]+))?\z/', $entry, $matches)) {
                throw new FhUserError('Please enter valid page numbers.');
            }

            $from = (int) $matches[1];
            $to = isset($matches[2]) ? (int) $matches[2] : $from;

            if ($from < 1 || $to < $from || $to > $totalPages) {
                throw new FhUserError('Selected page numbers must be within the PDF page count.');
            }

            for ($number = $from; $number <= $to; $number++) {
                $selectedPages[$number] = true;
            }
        }
    }

    // Wrap words; split oversized words only when necessary.
    $wrapText = static function (
        string $text,
        float $fontSize,
        float $maxWidth
    ) use ($pdf): ?array {
        $words = preg_split('/\s+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $lines = [];
        $currentLine = '';

        foreach ($words as $word) {
            if ($currentLine !== '') {
                $candidate = $currentLine . ' ' . $word;

                if ($pdf->fhTextWidth($candidate, $fontSize, 'B') <= $maxWidth) {
                    $currentLine = $candidate;
                    continue;
                }

                $lines[] = $currentLine;
                $currentLine = '';
            }

            if ($pdf->fhTextWidth($word, $fontSize, 'B') <= $maxWidth) {
                $currentLine = $word;
                continue;
            }

            // Unicode grapheme clusters keep combined characters together.
            preg_match_all('/\X/u', $word, $matches);
            $part = '';

            foreach ($matches[0] as $character) {
                // Even one character does not fit at this font size.
                if ($pdf->fhTextWidth($character, $fontSize, 'B') > $maxWidth) {
                    return null;
                }

                $candidate = $part . $character;

                if (
                    $part !== '' &&
                    $pdf->fhTextWidth($candidate, $fontSize, 'B') > $maxWidth
                ) {
                    $lines[] = $part;
                    $part = $character;
                } else {
                    $part = $candidate;
                }
            }

            $currentLine = $part;
        }

        if ($currentLine !== '') {
            $lines[] = $currentLine;
        }

        return $lines;
    };

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);

        $pdf->AddPage(
            $size['orientation'],
            [$size['width'], $size['height']]
        );
        $pdf->useTemplate($templateId);

        // Keep unselected pages in the output, without adding a watermark.
        if ($pageMode === 'specific' && !isset($selectedPages[$pageNumber])) {
            continue;
        }

        // Keep the original font family, bold style, and gray color.
        $pdf->SetTextColor(150, 150, 150);

        $margin = 10.0;
        $maxTextWidth = $size['width'] - (2 * $margin);
        $maxTextHeight = $size['height'] - (2 * $margin);

        if ($maxTextWidth <= 0 || $maxTextHeight <= 0) {
            throw new FhUserError('This PDF page is too small for a watermark.');
        }

        $fontSize = 24.0;
        $minFontSize = 10.0;
        $idealMaxLines = 3;

        while (true) {
            $lines = $wrapText($watermarkText, $fontSize, $maxTextWidth);

            if ($lines !== null && count($lines) > 0) {
                $lineHeight = $fontSize * 0.5;
                $textHeight = count($lines) * $lineHeight;

                if (
                    $textHeight <= $maxTextHeight &&
                    (count($lines) <= $idealMaxLines || $fontSize <= $minFontSize)
                ) {
                    break;
                }
            }

            if ($fontSize <= $minFontSize) {
                throw new FhUserError(
                    'Watermark text is too long to fit on this PDF page.'
                );
            }

            $fontSize = max($minFontSize, $fontSize - 2.0);
        }

        $startY =
            ($size['height'] / 2) -
            ((count($lines) - 1) * $lineHeight / 2) +
            ($fontSize / 8);

        foreach ($lines as $index => $line) {
            $lineWidth = $pdf->fhTextWidth($line, $fontSize, 'B');
            $x = ($size['width'] - $lineWidth) / 2;
            $y = $startY + ($index * $lineHeight);

            $pdf->fhText($x, $y, $line, $fontSize, 'B');
        }
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The watermarked PDF could not be created.');
    }

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['file']['name'] ?? null, 'watermarked'),
            $outputName,
            $outputPath,
            'application/pdf'
        );

        if ($fileId && $jobId) {
            associateJobFile($pdo, $jobId, $fileId, 'output');
        }
    } catch (Throwable $dbErr) {
        // Ignore DB registration errors.
    }

    if ($jobId) {
        $downloadUrl = fh_download_url($outputName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
    }

    echo json_encode([
        'success' => true,
        'message' => 'Watermark added successfully!',
        'download_url' => fh_download_url($outputName),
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
