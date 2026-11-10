<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

$user = requireUser($pdo);

if (!isset($_FILES["file"])) {
    respondJson(false, "No file uploaded.", null, 400);
}

try {
    $upload = fh_validate_uploaded_file($_FILES["file"], 'pdf');
} catch (FhUserError $e) {
    respondJson(false, $e->getMessage(), null, 400);
}

$storedName = 'upload_' . date('Ymd_His') . '_' . bin2hex(random_bytes(12)) . '.pdf';
$filePath = fh_storage_dir('files') . '/' . $storedName;

if (!move_uploaded_file($upload['tmp'], $filePath)) {
    respondJson(false, "Server error: unable to save the uploaded file.", null, 500);
}

try {
    $fileId = registerProcessedFile($pdo, $user["id"], $upload['name'], $storedName, $filePath, 'application/pdf');
    if (!$fileId) {
        throw new RuntimeException('File registration failed.');
    }
    respondJson(true, "File uploaded successfully.", ["data" => [
        "id" => (int)$fileId,
        "original_name" => $upload['name'],
        "stored_name" => $storedName,
        "mime_type" => 'application/pdf',
        "file_size" => $upload['size'],
        "download_url" => fh_download_url($storedName),
    ]], 201);
} catch (Throwable $e) {
    @unlink($filePath);
    error_log('upload_file.php: ' . $e->getMessage());
    respondJson(false, "The file could not be stored.", null, 500);
}
