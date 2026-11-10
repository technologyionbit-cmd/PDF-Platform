<?php
/*
|--------------------------------------------------------------------------
| Error Handling
|--------------------------------------------------------------------------
*/
ini_set('display_errors', 0);

function handleJsonError($errno, $errstr, $errfile, $errline) {
    http_response_code(500);
    echo json_encode([
        "success" => false,
        "message" => "Server Error: $errstr in " . basename($errfile) . " on line $errline"
    ]);
    exit;
}
set_error_handler("handleJsonError");
set_exception_handler(function($e) {
    http_response_code(500);
    echo json_encode([
        "success" => false,
        "message" => "Server Exception: " . fh_public_error($e)
    ]);
    exit;
});

// Include configuration file
$configFile = __DIR__ . '/../config/database.php';
if (!file_exists($configFile)) {
    echo json_encode([
        "success" => false,
        "message" => "Configuration file missing. Please contact administrator."
    ]);
    exit;
}

require_once $configFile;

require_once __DIR__ . '/auth_middleware.php';
require_once __DIR__ . '/processing_helper.php';

setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    http_response_code(200);
    echo json_encode(["success" => true]);
    exit;
}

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
fh_validate_uploads(['file' => 'excel']);


$convertApiSecret = getenv('CONVERT_API_SECRET');

if (empty(trim($convertApiSecret))) {
    echo json_encode([
        "success" => false,
        "message" => "API key is missing. Please configure CONVERT_API_SECRET."
    ]);
    exit;
}

if (!isset($_FILES["file"])) {
    echo json_encode([
        "success" => false,
        "message" => "No Excel document was uploaded."
    ]);
    exit;
}

$file = $_FILES["file"];

if ($file["error"] !== UPLOAD_ERR_OK) {
    echo json_encode([
        "success" => false,
        "message" => "Failed to upload the file."
    ]);
    exit;
}

$extension = strtolower(pathinfo($file["name"], PATHINFO_EXTENSION));

if ($extension !== "xls" && $extension !== "xlsx" && $extension !== "csv") {
    echo json_encode([
        "success" => false,
        "message" => "Only Excel documents (.xlsx, .xls, .csv) are supported."
    ]);
    exit;
}

$uploadDir = fh_storage_dir('files') . '/';
if (!is_dir($uploadDir)) {
    mkdir($uploadDir, 0777, true);
}

try {
    $jobId = createProcessingJob($pdo, $user['id'], 'excel-to-pdf', $file['name']);
    updateJobStatus($pdo, $jobId, 'processing');
} catch (Exception $e) {
    echo json_encode([
        "success" => false,
        "message" => "Failed to create processing job."
    ]);
    exit;
}

// Temporary path of uploaded file
$tmpName = $file["tmp_name"];
$mimeType = $file["type"] ?: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Convert using ConvertAPI
// Secret goes in the Authorization header (never in the URL, where it would be logged).
$convertUrl = 'https://v2.convertapi.com/convert/' . $extension . '/to/pdf';
$ch = curl_init($convertUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, [
    'File' => new CURLFile($tmpName, $mimeType, $file['name'])
]);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: Bearer ' . trim($convertApiSecret)]);
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);

$response = curl_exec($ch);

if (curl_errno($ch)) {
    $error_msg = curl_error($ch);
    curl_close($ch);
    updateJobStatus($pdo, $jobId, 'failed', "cURL Error: " . $error_msg);
    echo json_encode([
        "success" => false,
        "message" => "cURL Error: " . $error_msg
    ]);
    exit;
}

$httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$data = json_decode($response, true);

if ($httpcode !== 200 || !isset($data['Files'][0]['FileData'])) {
    $errorMsg = isset($data['Message']) ? $data['Message'] : 'API conversion failed.';
    updateJobStatus($pdo, $jobId, 'failed', "ConvertAPI Error: " . $errorMsg);
    echo json_encode([
        "success" => false,
        "message" => "ConvertAPI Error: " . $errorMsg
    ]);
    exit;
}

// Decode base64 FileData and save as PDF
$pdfData = base64_decode($data['Files'][0]['FileData']);

$safeName = "excel_to_pdf_" . date("Ymd_His") . "_" . bin2hex(random_bytes(4)) . ".pdf";
$destination = $uploadDir . $safeName;

if (file_put_contents($destination, $pdfData) === false) {
    updateJobStatus($pdo, $jobId, 'failed', "Failed to save the converted PDF document.");
    echo json_encode([
        "success" => false,
        "message" => "Failed to save the converted PDF document."
    ]);
    exit;
}

$pdfOriginalName = pathinfo($file['name'], PATHINFO_FILENAME) . '.pdf';
$fileId = registerProcessedFile(
    $pdo,
    $user['id'],
    $pdfOriginalName,
    $safeName,
    $destination,
    'application/pdf'
);

if ($fileId && $jobId) {
    associateJobFile($pdo, $jobId, $fileId, 'output');
}

$downloadUrl = fh_download_url($safeName);
        updateJobStatus($pdo, $jobId, 'completed', $downloadUrl);

$downloadUrl = fh_download_url($safeName);

echo json_encode([
    "success" => true,
    "message" => "Excel converted to PDF successfully!",
    "download_url" => $downloadUrl,
    "download_text" => "Download PDF Document"
]);
