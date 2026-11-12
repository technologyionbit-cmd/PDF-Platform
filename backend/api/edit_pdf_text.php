<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    http_response_code(204);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    http_response_code(405);
    echo json_encode([
        "success" => false,
        "message" => "Only POST requests are allowed."
    ]);
    exit;
}

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf']);

$jobId = null;
$outputPath = null;

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'edit-pdf-text', 'Edit PDF Text');
} catch (Throwable $e) {
    // Continue even if history tracking fails
}

try {

    if (!isset($_FILES["file"])) {
        throw new Exception("No PDF file was uploaded.");
    }

    if ($_FILES["file"]["error"] !== UPLOAD_ERR_OK) {
        throw new Exception("File upload failed.");
    }

    $inputFile = $_FILES["file"]["tmp_name"];

    if (!file_exists($inputFile)) {
        throw new Exception("Uploaded file does not exist.");
    }

    $extension = strtolower(pathinfo($_FILES["file"]["name"], PATHINFO_EXTENSION));

    if ($extension !== "pdf") {
        throw new Exception("Only PDF files are supported.");
    }

    $modificationsJson = $_POST['modifications'] ?? '[]';
    $modifications = json_decode($modificationsJson, true);

    if (!is_array($modifications)) {
        $modifications = [];
    }

    $autoload = __DIR__ . '/../vendor/autoload.php';
    if (!file_exists($autoload)) {
        throw new Exception("Composer autoload not found.");
    }
    require_once $autoload;

    // Use points ('pt') to match PDF.js viewport at scale=1
    // Unicode-capable FPDI (embedded TTF fonts, Arabic shaping) - see lib/unicode_text.php
    require_once __DIR__ . '/../lib/unicode_text.php';
    $pdf = new FhUnicodePdf('P', 'pt');
    $pageCount = fh_fpdi_set_source($pdf, $inputFile);

    for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
        $templateId = $pdf->importPage($pageNo);
        $size = $pdf->getTemplateSize($templateId);
        
        $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
        $pdf->AddPage($orientation, [$size['width'], $size['height']]);
        $pdf->useTemplate($templateId);

        // Process modifications for this page
        foreach ($modifications as $mod) {
            if (isset($mod['page']) && $mod['page'] == $pageNo) {
                $x = floatval($mod['x']);
                $y = floatval($mod['y']);
                $w = floatval($mod['width']);
                $h = floatval($mod['height']);
                $text = $mod['text'] ?? '';
                $fontSize = floatval($mod['fontSize'] ?? 12);
                
                $bg = $mod['bg'] ?? ['r' => 255, 'g' => 255, 'b' => 255];
                $txtColor = $mod['txtColor'] ?? ['r' => 0, 'g' => 0, 'b' => 0];

                // 1. Draw opaque box to cover old text
                // Use the sampled background color
                $pdf->SetFillColor($bg['r'], $bg['g'], $bg['b']);
                
                // Add padding to ensure old text remnants are completely hidden
                // 1.5 points of padding around the text
                $pad = 1.5;
                $pdf->Rect($x - $pad, $y - $pad, $w + ($pad * 2), $h + ($pad * 2), 'F');

                // 2. Draw new text
                // Use the sampled text color (or default to black)
                $pdf->SetTextColor($txtColor['r'], $txtColor['g'], $txtColor['b']);

                // Same vertical placement as FPDF Cell(): baseline at the middle of the box + 0.3 em.
                // Text stays UTF-8 (embedded Unicode fonts); RTL (Arabic) text is right-aligned in the box.
                $text = (string)$text;
                $fontSize = max(1.0, min($fontSize, 400.0));
                $baseline = $y + ($h / 2) + (0.3 * $fontSize);
                $textWidth = $pdf->fhTextWidth($text, $fontSize);
                $textX = $pdf->fhIsRtl($text) ? $x + $w - $textWidth : $x;
                $pdf->fhText($textX, $baseline, $text, $fontSize);
            }
        }
    }

    $uploadDirectory = fh_storage_dir('files') . '/';
    if (!is_dir($uploadDirectory)) {
        mkdir($uploadDirectory, 0777, true);
    }

    $fileName = "edited_text_" . date("Ymd_His") . "_" . uniqid() . ".pdf";
    $outputPath = $uploadDirectory . $fileName;

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new Exception("Output PDF was not created.");
    }

    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        $_FILES["file"]["name"],
        $fileName,
        $outputPath,
        'application/pdf'
    );

    if ($fileId && $jobId) {
        associateJobFile($pdo, $jobId, $fileId, 'output');
    }

    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'completed');
    }

    echo json_encode([
        "success" => true,
        "message" => "PDF text edited successfully!",
        "download_url" => fh_download_url($fileName),
        "download_text" => "Download Edited PDF"
    ]);

} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed', fh_public_error($e));
    }

    if ($outputPath !== null && file_exists($outputPath)) {
        @unlink($outputPath);
    }

    http_response_code(500);
    echo json_encode([
        "success" => false,
        "message" => fh_public_error($e)
    ]);
}
