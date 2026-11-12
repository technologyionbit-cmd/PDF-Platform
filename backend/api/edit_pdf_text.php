<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

/**
 * Validated list of text edits (Task 6, T5-05). Each edit:
 *   page (int >= 1); x, y, width, height in PDF points (width/height >= 0, |value| <= 14400);
 *   text (string, max 2000 characters); fontSize (default 12; drawn clamped to 1-400);
 *   bg / txtColor ({r,g,b} integers 0-255, defaults white / black).
 * Anything else is a 400 option_invalid before a processing job exists. An empty list is
 * refused as well: there is nothing to edit.
 */
function fh_edit_text_modifications($raw): array
{
    $invalid = static function (): void {
        fh_api_error('option_invalid');
    };
    if (!is_string($raw) || strlen($raw) > 1000000) {
        $invalid();
    }
    $list = json_decode($raw, true);
    if (!is_array($list) || $list === [] || !array_is_list($list) || count($list) > 500) {
        $invalid();
    }
    $num = static function ($v, float $min, float $max) use ($invalid): float {
        if ((!is_int($v) && !is_float($v)) || !is_finite((float)$v) || $v < $min || $v > $max) {
            $invalid();
        }
        return (float)$v;
    };
    $color = static function ($c, array $default) use ($invalid): array {
        if ($c === null) {
            return $default;
        }
        if (!is_array($c)) {
            $invalid();
        }
        $out = [];
        foreach (['r', 'g', 'b'] as $k) {
            $v = $c[$k] ?? null;
            if ((!is_int($v) && !(is_float($v) && floor($v) === $v)) || $v < 0 || $v > 255) {
                $invalid();
            }
            $out[$k] = (int)$v;
        }
        return $out;
    };
    $clean = [];
    foreach ($list as $mod) {
        if (!is_array($mod) || !isset($mod['page']) || !is_int($mod['page']) || $mod['page'] < 1) {
            $invalid();
        }
        $text = $mod['text'] ?? '';
        if (!is_string($text) || !mb_check_encoding($text, 'UTF-8') || mb_strlen($text) > 2000) {
            $invalid();
        }
        $clean[] = [
            'page' => $mod['page'],
            'x' => $num($mod['x'] ?? null, -14400, 14400),
            'y' => $num($mod['y'] ?? null, -14400, 14400),
            'width' => $num($mod['width'] ?? null, 0, 14400),
            'height' => $num($mod['height'] ?? null, 0, 14400),
            'text' => $text,
            // Glyph-height based sizes can be below 1 pt; they are clamped when drawn, as before.
            'fontSize' => array_key_exists('fontSize', $mod) ? $num($mod['fontSize'], 0, 14400) : 12.0,
            'bg' => $color($mod['bg'] ?? null, ['r' => 255, 'g' => 255, 'b' => 255]),
            'txtColor' => $color($mod['txtColor'] ?? null, ['r' => 0, 'g' => 0, 'b' => 0]),
        ];
    }
    return $clean;
}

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
$modifications = fh_edit_text_modifications($_POST['modifications'] ?? null);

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
    foreach ($modifications as $i => $mod) {
        if ($mod['page'] > $pageCount) {
            throw new FhApiError('page_not_found', ['page' => $mod['page']]);
        }
        $modifications[$i]['text'] = $pdf->fhRenderableText($mod['text']); // T5-13
    }

    for ($pageNo = 1; $pageNo <= $pageCount; $pageNo++) {
        $templateId = $pdf->importPage($pageNo);
        $size = $pdf->getTemplateSize($templateId);
        
        $orientation = $size['width'] > $size['height'] ? 'L' : 'P';
        $pdf->AddPage($orientation, [$size['width'], $size['height']]);
        $pdf->useTemplate($templateId);

        // Process modifications for this page
        foreach ($modifications as $mod) {
            if ($mod['page'] === $pageNo) {
                $x = $mod['x'];
                $y = $mod['y'];
                $w = $mod['width'];
                $h = $mod['height'];
                $text = $mod['text'];
                $fontSize = $mod['fontSize'];
                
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
        fh_output_name($_FILES['file']['name'] ?? null, 'edited'), // T5-12: never the input's exact name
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
