<?php
/**
 * Authenticated, ownership-checked file download.
 *
 *   GET download.php?file=<stored_name>   (stored names are random, server-generated)
 *
 * Files live in private storage (STORAGE_PATH); there is no direct URL to them.
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';

setCorsHeaders();

if (!in_array($_SERVER["REQUEST_METHOD"], ['GET', 'HEAD'], true)) {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

$user = requireUser($pdo);

$fileParam = (string)($_GET['file'] ?? '');
if (!fh_is_safe_stored_name($fileParam)) {
    respondJson(false, "Invalid file request.", null, 400);
}

$expiry = fh_schema_has($pdo, 'files', 'expires_at') ? ' AND (expires_at IS NULL OR expires_at > NOW())' : '';
$stmt = $pdo->prepare("SELECT id, stored_name, original_name, mime_type FROM files WHERE stored_name = :filename AND user_id = :user_id" . $expiry);
$stmt->execute([':filename' => $fileParam, ':user_id' => $user['id']]);
$fileRecord = $stmt->fetch(PDO::FETCH_ASSOC);

if (!$fileRecord) {
    // Same response for "missing" and "not yours" to avoid disclosure.
    respondJson(false, "File not found or permission denied.", null, 404);
}

$filePath = fh_resolve_stored_file((string)$fileRecord['stored_name']);
if ($filePath === null || !is_readable($filePath)) {
    respondJson(false, "File not found or permission denied.", null, 404);
}

$allowedMimes = [
    'application/pdf', 'application/zip', 'text/plain', 'image/jpeg', 'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];
$mimeType = (string)($fileRecord['mime_type'] ?? '');
if (!in_array($mimeType, $allowedMimes, true)) {
    $mimeType = 'application/octet-stream';
}

$downloadName = fh_sanitize_filename((string)($fileRecord['original_name'] ?: $fileRecord['stored_name']), 'download');
$asciiName = preg_replace('/[^\x20-\x7E]/', '_', $downloadName);
$asciiName = str_replace(['"', '\\'], '_', $asciiName);

header_remove('Content-Type');
header('Content-Type: ' . $mimeType);
header('Content-Disposition: attachment; filename="' . $asciiName . '"; filename*=UTF-8\'\'' . rawurlencode($downloadName));
header('Content-Length: ' . filesize($filePath));
header('X-Content-Type-Options: nosniff');
header('Content-Security-Policy: default-src \'none\'; sandbox');
header('Cache-Control: private, no-store');

if ($_SERVER["REQUEST_METHOD"] === 'HEAD') {
    exit;
}
while (ob_get_level() > 0) {
    ob_end_clean();
}
readfile($filePath);
exit;
