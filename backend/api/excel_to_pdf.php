<?php
/*
|--------------------------------------------------------------------------
| Error Handling
|--------------------------------------------------------------------------
*/
ini_set('display_errors', 0);

function handleJsonError($errno, $errstr, $errfile, $errline) {
    error_log("excel_to_pdf: [$errno] $errstr in $errfile:$errline");
    // Notices and deprecations (e.g. new PHP versions) must not abort a conversion.
    if (in_array($errno, [E_NOTICE, E_USER_NOTICE, E_DEPRECATED, E_USER_DEPRECATED], true)) {
        return true;
    }
    http_response_code(500);
    echo json_encode([
        "success" => false,
        "message" => "Server error while converting the document."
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
    http_response_code(405);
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
// Refuse before a job is created when ConvertAPI is not configured (no failed job, no notification).
if (!fh_convertapi_configured()) {
    fh_api_error('engine_not_configured', ['engine' => 'convertapi']);
}


$convertApiSecret = fh_convertapi_secret();

if (empty(trim((string)$convertApiSecret))) {
    http_response_code(503);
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
// MIME type from the validated extension, never from the browser.
$mimeType = [
    'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'xls' => 'application/vnd.ms-excel',
    'csv' => 'text/csv',
][$extension];

// Convert using ConvertAPI
// Secret goes in the Authorization header (never in the URL, where it would be logged).
$convertUrl = fh_convertapi_url('/convert/' . $extension . '/to/pdf');
$ch = curl_init($convertUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, [
    'File' => new CURLFile($tmpName, $mimeType, $file['name'])
]);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Authorization: Bearer ' . trim($convertApiSecret)]);
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 15);
curl_setopt($ch, CURLOPT_TIMEOUT, fh_convertapi_timeout());

$response = curl_exec($ch);

if (curl_errno($ch)) {
    error_log('excel_to_pdf ConvertAPI transport error: ' . curl_error($ch));
    updateJobStatus($pdo, $jobId, 'failed', "Unable to contact the conversion service.");
    http_response_code(502);
    echo json_encode([
        "success" => false,
        "message" => "Unable to contact the conversion service."
    ]);
    exit;
}

$httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
// curl_close() is a no-op since PHP 8.0 and deprecated in 8.5
unset($ch);

$data = json_decode($response, true);

if ($httpcode !== 200 || !isset($data['Files'][0]['FileData'])) {
    // The service's own text is logged, never shown: it is untranslatable and may describe the account.
    error_log('[fileaholic] ConvertAPI excel_to_pdf HTTP ' . $httpcode . ': ' . substr(fh_strip_paths((string)($data['Message'] ?? 'no message')), 0, 200));
    $errorMsg = 'The Excel file could not be converted to PDF.';
    updateJobStatus($pdo, $jobId, 'failed', $errorMsg);
    http_response_code(502);
    echo json_encode([
        "success" => false,
        "message" => $errorMsg
    ]);
    exit;
}

// Decode base64 FileData and save as PDF
$pdfData = base64_decode((string)$data['Files'][0]['FileData'], true);

if ($pdfData === false || strncmp($pdfData, '%PDF-', 5) !== 0) {
    updateJobStatus($pdo, $jobId, 'failed', "The conversion service returned an invalid PDF.");
    http_response_code(502);
    echo json_encode([
        "success" => false,
        "message" => "The conversion service returned an invalid PDF."
    ]);
    exit;
}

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
