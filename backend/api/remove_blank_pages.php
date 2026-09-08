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
$renderedFiles = [];

try {
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('Composer autoload.php was not found.');
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException('FPDI is not installed.');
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

    $signature = file_get_contents($uploadedFile, false, null, 0, 5);

    if ($signature !== '%PDF-') {
        throw new RuntimeException('The uploaded file is not a valid PDF.');
    }

    $ghostscript = 'C:\\Program Files\\gs\\gs10.07.1\\bin\\gswin64c.exe';

    if (!file_exists($ghostscript)) {
        throw new RuntimeException('Ghostscript was not found.');
    }

    if (!function_exists('imagecreatefrompng')) {
        throw new RuntimeException('PHP GD PNG support is required.');
    }

    $uploadsDirectory = dirname(__DIR__) . '/uploads';

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $token = bin2hex(random_bytes(12));
    $temporaryInput = $uploadsDirectory . '/remove_blank_input_' . $token . '.pdf';

    if (!move_uploaded_file($uploadedFile, $temporaryInput)) {
        throw new RuntimeException('Unable to store the uploaded PDF.');
    }

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = $pdf->setSourceFile($temporaryInput);

    if ($totalPages < 1) {
        throw new RuntimeException('The PDF does not contain any pages.');
    }

    $renderPattern = $uploadsDirectory . '/remove_blank_render_' . $token . '-%d.png';
    // This path is generated server-side. Do not use escapeshellarg() here on
    // Windows: it replaces %d and prevents Ghostscript from numbering pages.
    $quotedRenderPattern = '"' . str_replace('"', '""', $renderPattern) . '"';
    $command =
        escapeshellarg($ghostscript) .
        ' -sDEVICE=pnggray' .
        ' -r120' .
        ' -dFirstPage=1' .
        ' -dLastPage=' . $totalPages .
        ' -dNOPAUSE' .
        ' -dBATCH' .
        ' -dSAFER' .
        ' -sOutputFile=' . $quotedRenderPattern .
        ' ' . escapeshellarg($temporaryInput) .
        ' 2>&1';

    exec($command, $commandOutput, $returnCode);

    if ($returnCode !== 0) {
        throw new RuntimeException('Ghostscript failed to render the PDF pages.');
    }

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $renderedFile = $uploadsDirectory . '/remove_blank_render_' . $token . '-' . $pageNumber . '.png';

        if (!file_exists($renderedFile)) {
            throw new RuntimeException('Ghostscript did not render every PDF page.');
        }

        $renderedFiles[] = $renderedFile;
    }

    $removedPages = [];

    foreach ($renderedFiles as $index => $renderedFile) {
        $image = @imagecreatefrompng($renderedFile);

        if ($image === false) {
            throw new RuntimeException('A rendered PDF page could not be inspected.');
        }

        try {
            $width = imagesx($image);
            $height = imagesy($image);

            // Ignore only a one-pixel outer edge, which avoids renderer edge artifacts.
            // Any non-white pixel inside that edge retains the page.
            $isBlank = true;

            for ($y = 1; $y < $height - 1 && $isBlank; $y++) {
                for ($x = 1; $x < $width - 1; $x++) {
                    $gray = imagecolorat($image, $x, $y) & 0xFF;

                    if ($gray < 255) {
                        $isBlank = false;
                        break;
                    }
                }
            }
        } finally {
            imagedestroy($image);
        }

        if ($isBlank) {
            $removedPages[] = $index + 1;
        }
    }

    $removedCount = count($removedPages);
    $remainingPages = $totalPages - $removedCount;

    if ($removedCount === 0) {
        echo json_encode([
            'success' => true,
            'message' => 'No visually blank pages were found. No replacement PDF was created.',
            'download_url' => '',
            'download_text' => '',
            'total_pages' => $totalPages,
            'removed_pages' => [],
            'removed_count' => 0,
            'remaining_pages' => $totalPages
        ]);
        return;
    }

    if ($remainingPages === 0) {
        throw new RuntimeException('Every page was detected as blank. No empty PDF was created.');
    }

    $outputName = 'blank_pages_removed_' . date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.pdf';
    $outputPath = $uploadsDirectory . '/' . $outputName;
    $removedLookup = array_fill_keys($removedPages, true);

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        if (isset($removedLookup[$pageNumber])) {
            continue;
        }

        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);
        $pdf->AddPage($size['orientation'], [$size['width'], $size['height']]);
        $pdf->useTemplate($templateId);
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath) || filesize($outputPath) === 0) {
        throw new RuntimeException('The output PDF could not be created.');
    }

    echo json_encode([
        'success' => true,
        'message' => "Removed {$removedCount} visually blank page(s). Kept {$remainingPages} page(s).",
        'download_url' => 'http://localhost/OnlinePDFPlatform/backend/uploads/' . rawurlencode($outputName),
        'download_text' => 'Download PDF Without Blank Pages',
        'total_pages' => $totalPages,
        'removed_pages' => $removedPages,
        'removed_count' => $removedCount,
        'remaining_pages' => $remainingPages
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

    foreach ($renderedFiles as $renderedFile) {
        if (file_exists($renderedFile)) {
            @unlink($renderedFile);
        }
    }
}
