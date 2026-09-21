<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
require_once __DIR__ . "/processing_helper.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    echo json_encode([
        "success" => false,
        "message" => "Only POST requests are allowed."
    ]);
    exit;
}

$user = validateSession($pdo);
if (!$user) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

$originalName = 'images_to.pdf';
if (isset($_FILES["files"]["name"]) && is_array($_FILES["files"]["name"]) && count($_FILES["files"]["name"]) > 0) {
    $originalName = pathinfo($_FILES["files"]["name"][0], PATHINFO_FILENAME) . '.pdf';
}

$jobId = null;
try {
    $jobId = createProcessingJob($pdo, $user['id'], 'png-to-pdf', $originalName);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Throwable $e) {
}

if (!isset($_FILES["files"])) {
    echo json_encode([
        "success" => false,
        "message" => "No image files were uploaded."
    ]);
    exit;
}

$uploadDir = __DIR__ . "/../uploads/";

if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0777, true);
}

$files = $_FILES["files"];

$allowedTypes = [
    
    
    "image/png"
];

$uploadedFiles = [];

$count = is_array($files["name"])
    ? count($files["name"])
    : 0;

if ($count === 0) {
    echo json_encode([
        "success" => false,
        "message" => "Please select at least one image."
    ]);
    exit;
}

for ($i = 0; $i < $count; $i++) {

    if ($files["error"][$i] !== UPLOAD_ERR_OK) {
        echo json_encode([
            "success" => false,
            "message" => "Failed to upload one of the images."
        ]);
        exit;
    }

    $tmpName = $files["tmp_name"][$i];

    $imageInfo = getimagesize($tmpName);

    if ($imageInfo === false) {
        echo json_encode([
            "success" => false,
            "message" => "One of the uploaded files is not a valid image."
        ]);
        exit;
    }

    $mimeType = $imageInfo["mime"];

    if (!in_array($mimeType, $allowedTypes, true)) {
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
    "png_to_pdf_" .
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

$fileId = registerProcessedFile(
    $pdo,
    $user['id'],
    $originalName,
    $outputName,
    $outputPath,
    'application/pdf'
);

if ($fileId && $jobId) {
    associateJobFile($pdo, $jobId, $fileId, 'output');
}

if ($jobId) {
    $downloadUrlTemp = "http://localhost/OnlinePDFPlatform/backend/uploads/" . $outputName;
    updateJobStatus($pdo, $jobId, 'completed', $downloadUrlTemp);
}

$downloadUrl =
    "http://localhost/OnlinePDFPlatform/backend/uploads/" .
    $outputName;

echo json_encode([
    "success" => true,
    "message" => "Images converted to PDF successfully!",
    "download_url" => $downloadUrl
]);