<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';

setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    http_response_code(204);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

// 1. Authenticate user
$user = requireUser($pdo);

// 2. Get file parameter
$fileParam = $_GET['file'] ?? '';

// 3. Prevent path traversal
if (empty($fileParam) || strpos($fileParam, '/') !== false || strpos($fileParam, '\\') !== false || $fileParam === '..' || $fileParam === '.') {
    respondJson(false, "Invalid file request.", null, 400);
}

// 4. Verify ownership in database
$stmt = $pdo->prepare("SELECT id, stored_name, original_name, mime_type FROM files WHERE stored_name = :filename AND user_id = :user_id");
$stmt->execute([
    ':filename' => $fileParam,
    ':user_id' => $user['id']
]);
$fileRecord = $stmt->fetch(PDO::FETCH_ASSOC);

if (!$fileRecord) {
    // Return 404 to avoid information disclosure
    respondJson(false, "File not found or permission denied.", null, 404);
}

// 5. Construct safe path
$filePath = __DIR__ . '/../uploads/' . $fileRecord['stored_name'];

// 6. Check if readable
if (!file_exists($filePath) || !is_readable($filePath)) {
    respondJson(false, "File could not be read from server.", null, 404);
}

// 7. Determine MIME type
$mimeType = !empty($fileRecord['mime_type']) ? $fileRecord['mime_type'] : mime_content_type($filePath);
if (!$mimeType) {
    $mimeType = 'application/octet-stream';
}

$originalName = !empty($fileRecord['original_name']) ? $fileRecord['original_name'] : $fileRecord['stored_name'];

// 8. Output file securely
header('Content-Description: File Transfer');
header('Content-Type: ' . $mimeType);
header('Content-Disposition: attachment; filename="' . basename($originalName) . '"');
header('Expires: 0');
header('Cache-Control: must-revalidate');
header('Pragma: public');
header('Content-Length: ' . filesize($filePath));

if (ob_get_length()) {
    ob_clean();
}
flush();
readfile($filePath);
exit;
