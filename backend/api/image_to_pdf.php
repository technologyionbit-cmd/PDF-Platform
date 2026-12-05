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

/**
 * Refuse a password-protected PDF before a job is created or the image is processed. The shared
 * upload validation accepts encrypted PDFs (the Unlock tool needs them), but their pages cannot
 * be imported here. A missing or multiple pdf_file is left to the checks further down.
 */
function fh_image_to_pdf_reject_encrypted_pdf(array $upload): void
{
    if (is_array($upload['tmp_name'] ?? null) || (int)($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        return;
    }
    try {
        $summary = FhPdfStructure::inspectFile((string)$upload['tmp_name']);
    } catch (FhPdfException $e) {
        fh_api_error('pdf_damaged');
        return;
    }
    if ($summary['encrypted']) {
        fh_api_error('pdf_encrypted');
    }
}

$user = requireUser($pdo);
fh_validate_uploads(['file' => 'pdf', 'pdf_file' => 'pdf', 'image_file' => 'image']);
fh_image_to_pdf_reject_encrypted_pdf($_FILES['pdf_file'] ?? []);


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'image-to-pdf', $originalName);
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
$temporaryImage = null;

try {
    $autoload = __DIR__ . '/../vendor/autoload.php';

    if (!file_exists($autoload)) {
        throw new RuntimeException('Composer autoload.php was not found.');
    }

    require_once $autoload;

    if (!class_exists('setasign\\Fpdi\\Fpdi')) {
        throw new RuntimeException('FPDI is not installed.');
    }

    if (!isset($_FILES['pdf_file']) || !is_array($_FILES['pdf_file']) ||
        !isset($_FILES['image_file']) || !is_array($_FILES['image_file'])) {
        throw new RuntimeException('Please upload exactly one PDF and one image.');
    }

    if (is_array($_FILES['pdf_file']['name'] ?? null) ||
        is_array($_FILES['image_file']['name'] ?? null)) {
        throw new RuntimeException('Please upload exactly one PDF and one image.');
    }

    if ($_FILES['pdf_file']['error'] !== UPLOAD_ERR_OK ||
        $_FILES['image_file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('One of the uploaded files could not be processed.');
    }

    $pdfTemporaryFile = $_FILES['pdf_file']['tmp_name'];
    $pdfOriginalName = $_FILES['pdf_file']['name'] ?? 'document.pdf';
    $temporaryFile = $_FILES['image_file']['tmp_name'];
    $originalName = $_FILES['image_file']['name'] ?? 'image';

    if (!is_uploaded_file($pdfTemporaryFile) ||
        !is_uploaded_file($temporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    if (strtolower(pathinfo($pdfOriginalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('The first file must be a PDF.');
    }

    if (file_get_contents($pdfTemporaryFile, false, null, 0, 5) !== '%PDF-') {
        throw new RuntimeException('The uploaded PDF is not valid.');
    }

    // Size limits: one per upload kind (MAX_UPLOAD_MB_*), enforced by fh_validate_uploads().

    $imageInfo = getimagesize($temporaryFile);

    if ($imageInfo === false) {
        throw new RuntimeException('The uploaded file is not a valid image.');
    }

    $allowedTypes = ['image/jpeg', 'image/png'];
    $mimeType = $imageInfo['mime'] ?? '';
    $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
    $allowedExtensions = ['jpg', 'jpeg', 'png'];

    if (!in_array($mimeType, $allowedTypes, true) ||
        !in_array($extension, $allowedExtensions, true)) {
        throw new RuntimeException('Only JPG, JPEG, and PNG images are supported.');
    }

    $width = (int)$imageInfo[0];
    $height = (int)$imageInfo[1];

    if ($width < 1 || $height < 1 || $width > 10000 || $height > 10000) {
        throw new RuntimeException('The image dimensions are not supported.');
    }

    if ($width * $height > 50000000) {
        throw new RuntimeException('The image contains too many pixels.');
    }

    if (!function_exists('imagecreatefrompng') ||
        !function_exists('imagecreatetruecolor')) {
        throw new RuntimeException('The PHP GD extension is required for image processing.');
    }

    $imagePath = $temporaryFile;

    if ($mimeType === 'image/png') {
        $sourceImage = imagecreatefrompng($temporaryFile);

        if ($sourceImage === false) {
            throw new RuntimeException('The PNG image could not be decoded.');
        }

        $flattenedImage = imagecreatetruecolor($width, $height);
        $white = imagecolorallocate($flattenedImage, 255, 255, 255);
        imagefill($flattenedImage, 0, 0, $white);
        imagecopy($flattenedImage, $sourceImage, 0, 0, 0, 0, $width, $height);
        imagedestroy($sourceImage);

        $temporaryImage = sys_get_temp_dir() . DIRECTORY_SEPARATOR .
            'image_to_pdf_' . bin2hex(random_bytes(8)) . '.jpg';

        if (!imagejpeg($flattenedImage, $temporaryImage, 92)) {
            imagedestroy($flattenedImage);
            throw new RuntimeException('The PNG image could not be prepared.');
        }

        imagedestroy($flattenedImage);
        $imagePath = $temporaryImage;
    } else {
        $temporaryImage = sys_get_temp_dir() . DIRECTORY_SEPARATOR .
            'image_to_pdf_' . bin2hex(random_bytes(8)) . '.jpg';

        if (!copy($temporaryFile, $temporaryImage)) {
            throw new RuntimeException('The JPEG image could not be prepared.');
        }

        $imagePath = $temporaryImage;
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'image_to_pdf_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = fh_fpdi_set_source($pdf, $pdfTemporaryFile);

    for ($pageNumber = 1; $pageNumber <= $totalPages; $pageNumber++) {
        $templateId = $pdf->importPage($pageNumber);
        $size = $pdf->getTemplateSize($templateId);
        $pdf->AddPage($size['orientation'], [$size['width'], $size['height']]);
        $pdf->useTemplate($templateId);
    }

    $pageWidth = 210;
    $pageHeight = 297;
    $margin = 10;
    $availableWidth = $pageWidth - ($margin * 2);
    $availableHeight = $pageHeight - ($margin * 2);
    $scale = min($availableWidth / $width, $availableHeight / $height);
    $displayWidth = $width * $scale;
    $displayHeight = $height * $scale;
    $x = ($pageWidth - $displayWidth) / 2;
    $y = ($pageHeight - $displayHeight) / 2;

    $pdf->AddPage('P', [$pageWidth, $pageHeight]);
    $pdf->Image($imagePath, $x, $y, $displayWidth, $displayHeight);
    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The image PDF could not be created.');
    }

    $pdfFinalOriginalName = preg_replace('/\.pdf$/i', '_image.pdf', $pdfOriginalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['pdf_file']['name'] ?? ($_FILES['file']['name'] ?? null), 'with_image'), // T5-12: never the input's exact name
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
        'message' => 'Image added to PDF successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download PDF with Image'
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
} finally {
    if ($temporaryImage !== null && file_exists($temporaryImage)) {
        @unlink($temporaryImage);
    }
}
