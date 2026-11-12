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
fh_validate_uploads(['file' => 'pdf', 'pdf_file' => 'pdf', 'signature_file' => 'image']);


$jobId = null;
try {
    $originalName = $_FILES['file']['name'] ?? 'document.pdf';
    $jobId = createProcessingJob($pdo, $user['id'], 'signature', $originalName);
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
        !isset($_FILES['signature_file']) || !is_array($_FILES['signature_file'])) {
        throw new RuntimeException('Please upload exactly one PDF and one signature image.');
    }

    if (is_array($_FILES['pdf_file']['name'] ?? null) ||
        is_array($_FILES['signature_file']['name'] ?? null)) {
        throw new RuntimeException('Please upload exactly one PDF and one signature image.');
    }

    if ($_FILES['pdf_file']['error'] !== UPLOAD_ERR_OK ||
        $_FILES['signature_file']['error'] !== UPLOAD_ERR_OK) {
        throw new RuntimeException('One of the uploaded files could not be processed.');
    }

    $pdfTemporaryFile = $_FILES['pdf_file']['tmp_name'];
    $pdfOriginalName = $_FILES['pdf_file']['name'] ?? 'document.pdf';
    $signatureTemporaryFile = $_FILES['signature_file']['tmp_name'];
    $signatureOriginalName = $_FILES['signature_file']['name'] ?? 'signature';

    if (!is_uploaded_file($pdfTemporaryFile) ||
        !is_uploaded_file($signatureTemporaryFile)) {
        throw new RuntimeException('Invalid uploaded file.');
    }

    if (strtolower(pathinfo($pdfOriginalName, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new RuntimeException('The first file must be a PDF.');
    }

    if (file_get_contents($pdfTemporaryFile, false, null, 0, 5) !== '%PDF-') {
        throw new RuntimeException('The uploaded PDF is not valid.');
    }

    // Size limits: one per upload kind (MAX_UPLOAD_MB_*), enforced by fh_validate_uploads().

    $imageInfo = getimagesize($signatureTemporaryFile);

    if ($imageInfo === false) {
        throw new RuntimeException('The signature file is not a valid image.');
    }

    $allowedTypes = ['image/jpeg', 'image/png'];
    $allowedExtensions = ['jpg', 'jpeg', 'png'];
    $mimeType = $imageInfo['mime'] ?? '';
    $extension = strtolower(pathinfo($signatureOriginalName, PATHINFO_EXTENSION));

    if (!in_array($mimeType, $allowedTypes, true) ||
        !in_array($extension, $allowedExtensions, true)) {
        throw new RuntimeException('Only JPG, JPEG, and PNG signatures are supported.');
    }

    $imageWidth = (int)$imageInfo[0];
    $imageHeight = (int)$imageInfo[1];

    if ($imageWidth < 1 || $imageHeight < 1 ||
        $imageWidth > 10000 || $imageHeight > 10000) {
        throw new RuntimeException('The signature image dimensions are not supported.');
    }

    if ($imageWidth * $imageHeight > 50000000) {
        throw new RuntimeException('The signature image contains too many pixels.');
    }

    $pageNumber = filter_var(
        $_POST['page_number'] ?? null,
        FILTER_VALIDATE_INT
    );

    if ($pageNumber === false || $pageNumber < 1) {
        throw new RuntimeException('Page number must be at least 1.');
    }

    $position = (string)($_POST['position'] ?? 'bottom_right');
    $allowedPositions = [
        'top_left',
        'top_center',
        'top_right',
        'center',
        'bottom_left',
        'bottom_center',
        'bottom_right'
    ];

    if (!in_array($position, $allowedPositions, true)) {
        throw new RuntimeException('Invalid signature position.');
    }

    $signatureWidth = filter_var(
        $_POST['signature_width'] ?? 50,
        FILTER_VALIDATE_FLOAT
    );

    if ($signatureWidth === false || $signatureWidth <= 0 || $signatureWidth > 180) {
        throw new RuntimeException('Signature width must be between 1 and 180 mm.');
    }

    if (!function_exists('imagecreatefrompng') ||
        !function_exists('imagecreatetruecolor')) {
        throw new RuntimeException('The PHP GD extension is required for image processing.');
    }

    $imagePath = $signatureTemporaryFile;

    if ($mimeType === 'image/png') {
        $sourceImage = imagecreatefrompng($signatureTemporaryFile);

        if ($sourceImage === false) {
            throw new RuntimeException('The PNG signature could not be decoded.');
        }

        $flattenedImage = imagecreatetruecolor($imageWidth, $imageHeight);
        $white = imagecolorallocate($flattenedImage, 255, 255, 255);
        imagefill($flattenedImage, 0, 0, $white);
        imagecopy(
            $flattenedImage,
            $sourceImage,
            0,
            0,
            0,
            0,
            $imageWidth,
            $imageHeight
        );
        imagedestroy($sourceImage);

        $temporaryImage = sys_get_temp_dir() . DIRECTORY_SEPARATOR .
            'sign_' . bin2hex(random_bytes(8)) . '.jpg';

        if (!imagejpeg($flattenedImage, $temporaryImage, 92)) {
            imagedestroy($flattenedImage);
            throw new RuntimeException('The PNG signature could not be prepared.');
        }

        imagedestroy($flattenedImage);
        $imagePath = $temporaryImage;
    } else {
        $temporaryImage = sys_get_temp_dir() . DIRECTORY_SEPARATOR .
            'sign_' . bin2hex(random_bytes(8)) . '.jpg';

        if (!copy($signatureTemporaryFile, $temporaryImage)) {
            throw new RuntimeException('The JPEG signature could not be prepared.');
        }

        $imagePath = $temporaryImage;
    }

    $uploadsDirectory = fh_storage_dir('files');

    if (!is_dir($uploadsDirectory) && !mkdir($uploadsDirectory, 0775, true)) {
        throw new RuntimeException('Unable to create the uploads directory.');
    }

    $outputName =
        'signed_visual_' .
        date('Ymd_His') . '_' .
        bin2hex(random_bytes(8)) .
        '.pdf';

    $outputPath = $uploadsDirectory . '/' . $outputName;

    $pdf = new \setasign\Fpdi\Fpdi();
    $totalPages = fh_fpdi_set_source($pdf, $pdfTemporaryFile);

    if ($pageNumber > $totalPages) {
        throw new RuntimeException("Page number cannot exceed {$totalPages}.");
    }

    for ($currentPage = 1; $currentPage <= $totalPages; $currentPage++) {
        $templateId = $pdf->importPage($currentPage);
        $size = $pdf->getTemplateSize($templateId);

        $pdf->AddPage(
            $size['orientation'],
            [$size['width'], $size['height']]
        );
        $pdf->useTemplate($templateId);

        if ($currentPage !== $pageNumber) {
            continue;
        }

        $margin = 10;
        $signatureHeight = $signatureWidth * ($imageHeight / $imageWidth);
        $safeWidth = $size['width'] - ($margin * 2);
        $safeHeight = $size['height'] - ($margin * 2);

        if ($signatureWidth > $safeWidth || $signatureHeight > $safeHeight) {
            throw new RuntimeException('Signature size does not fit on the selected page.');
        }

        $x = $margin;
        $y = $margin;

        if ($position === 'top_center' || $position === 'center' ||
            $position === 'bottom_center') {
            $x = ($size['width'] - $signatureWidth) / 2;
        } elseif ($position === 'top_right' || $position === 'bottom_right') {
            $x = $size['width'] - $margin - $signatureWidth;
        }

        if ($position === 'center') {
            $y = ($size['height'] - $signatureHeight) / 2;
        } elseif ($position === 'bottom_left' ||
            $position === 'bottom_center' ||
            $position === 'bottom_right') {
            $y = $size['height'] - $margin - $signatureHeight;
        }

        $pdf->Image(
            $imagePath,
            $x,
            $y,
            $signatureWidth,
            $signatureHeight
        );
    }

    $pdf->Output('F', $outputPath);

    if (!file_exists($outputPath)) {
        throw new RuntimeException('The signed PDF could not be created.');
    }
    
    $pdfFinalOriginalName = preg_replace('/\.pdf$/i', '_signed.pdf', $pdfOriginalName);

    try {
        $fileId = registerProcessedFile(
            $pdo,
            $user['id'],
            fh_output_name($_FILES['pdf_file']['name'] ?? ($_FILES['file']['name'] ?? null), 'signed'), // T5-12: never the input's exact name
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
        'message' => 'Visual signature added successfully!',
        'download_url' =>
            fh_download_url($outputName),
        'download_text' => 'Download Signed PDF'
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
