<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
require_once __DIR__ . "/processing_helper.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    http_response_code(405);
    echo json_encode([
        "success" => false,
        "message" => "Only POST requests are allowed."
    ]);
    exit;
}

$user = requireUser($pdo);
fh_validate_uploads(['files' => 'image']);


if (!isset($_FILES["files"])) {
    echo json_encode([
        "success" => false,
        "message" => "No image files were uploaded."
    ]);
    exit;
}

$uploadDir = fh_storage_dir('files') . '/';

if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0777, true);
}

$files = $_FILES["files"];

$jobId = null;
try {
    $firstOriginalName = is_array($files["name"]) && count($files["name"]) > 0 ? $files["name"][0] : 'images.pdf';
    $pdfOriginalName = preg_replace('/\.(jpg|jpeg|png)$/i', '.pdf', $firstOriginalName);
    if (!preg_match('/\.pdf$/i', $pdfOriginalName)) {
        $pdfOriginalName .= '.pdf';
    }
    
    $jobId = createProcessingJob($pdo, $user['id'], 'jpg-to-pdf', $pdfOriginalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
    if ($jobId) {
        updateJobStatus($pdo, $jobId, 'failed');
    }
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to create processing job.']);
    exit;
}

$allowedTypes = [
    "image/jpeg",
    "image/jpg",
    "image/png"
];

$uploadedFiles = [];

$count = is_array($files["name"])
    ? count($files["name"])
    : 0;

if ($count === 0) {
    if ($jobId) updateJobStatus($pdo, $jobId, 'failed');
    echo json_encode([
        "success" => false,
        "message" => "Please select at least one image."
    ]);
    exit;
}

for ($i = 0; $i < $count; $i++) {

    if ($files["error"][$i] !== UPLOAD_ERR_OK) {
        if ($jobId) updateJobStatus($pdo, $jobId, 'failed');
        echo json_encode([
            "success" => false,
            "message" => "Failed to upload one of the images."
        ]);
        exit;
    }

    $tmpName = $files["tmp_name"][$i];

    $imageInfo = getimagesize($tmpName);

    if ($imageInfo === false) {
        if ($jobId) updateJobStatus($pdo, $jobId, 'failed');
        echo json_encode([
            "success" => false,
            "message" => "One of the uploaded files is not a valid image."
        ]);
        exit;
    }

    $mimeType = $imageInfo["mime"];

    if (!in_array($mimeType, $allowedTypes, true)) {
        if ($jobId) updateJobStatus($pdo, $jobId, 'failed');
        echo json_encode([
            "success" => false,
            "message" => "Only JPG and PNG images are supported."
        ]);
        exit;
    }

    $extension = strtolower(
        pathinfo($files["name"][$i], PATHINFO_EXTENSION)
    );

    $safeName =
        "image_" .
        date("Ymd_His") .
        "_" .
        bin2hex(random_bytes(4)) .
        "." .
        $extension;

    $destination = $uploadDir . $safeName;

    if (!move_uploaded_file($tmpName, $destination)) {
        if ($jobId) updateJobStatus($pdo, $jobId, 'failed');
        echo json_encode([
            "success" => false,
            "message" => "Failed to save uploaded image."
        ]);
        exit;
    }

    $uploadedFiles[] = $destination;
}


/*
|--------------------------------------------------------------------------
| Create PDF
|--------------------------------------------------------------------------
*/

require_once __DIR__ . "/../vendor/autoload.php";

use setasign\Fpdi\Fpdi;

$pdf = new Fpdi();

foreach ($uploadedFiles as $imagePath) {

    $imageInfo = getimagesize($imagePath);

    $width = $imageInfo[0];
    $height = $imageInfo[1];

    $orientation =
        $width > $height
            ? "L"
            : "P";

    $pageWidth = 210;
    $pageHeight = 297;

    if ($orientation === "L") {
        $pageWidth = 297;
        $pageHeight = 210;
    }

    $pdf->AddPage(
        $orientation,
        [$pageWidth, $pageHeight]
    );

    $margin = 10;

    $availableWidth =
        $pageWidth - ($margin * 2);

    $availableHeight =
        $pageHeight - ($margin * 2);

    $ratio = min(
        $availableWidth / $width,
        $availableHeight / $height
    );

    $displayWidth = $width * $ratio;
    $displayHeight = $height * $ratio;

    $x =
        ($pageWidth - $displayWidth) / 2;

    $y =
        ($pageHeight - $displayHeight) / 2;

    $pdf->Image(
        $imagePath,
        $x,
        $y,
        $displayWidth,
        $displayHeight
    );
}

$outputName =
    "jpg_to_pdf_" .
    date("Ymd_His") .
    "_" .
    bin2hex(random_bytes(4)) .
    ".pdf";

$outputPath =
    $uploadDir . $outputName;

$pdf->Output(
    "F",
    $outputPath
);

if (!file_exists($outputPath)) {
    if ($jobId) updateJobStatus($pdo, $jobId, 'failed');
    echo json_encode([
        "success" => false,
        "message" => "Failed to create PDF file."
    ]);
    exit;
}

try {
    $fileId = registerProcessedFile(
        $pdo,
        $user['id'],
        $pdfOriginalName,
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


/*
|--------------------------------------------------------------------------
| Delete temporary images
|--------------------------------------------------------------------------
*/

foreach ($uploadedFiles as $imagePath) {
    if (file_exists($imagePath)) {
        unlink($imagePath);
    }
}


/*
|--------------------------------------------------------------------------
| Response
|--------------------------------------------------------------------------
*/

$downloadUrl =
    fh_download_url($outputName);

if ($jobId) {
    updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);
}

echo json_encode([
    "success" => true,
    "message" => "Images converted to PDF successfully!",
    "download_url" => $downloadUrl
]);