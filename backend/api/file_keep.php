<?php
/**
 * Keep a file in My Files, or let it expire again (Task 4 retention).
 *
 *   POST file_keep.php   JSON { "file_id": 12, "keep": true|false }
 *
 * keep=true  -> the file stays until the user deletes it (still counts toward the quota)
 * keep=false -> the file expires FILE_RETENTION_DAYS from now
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respondJson(false, 'Only POST requests are allowed.', null, 405);
}

$user = requireUser($pdo);
$data = json_decode((string)file_get_contents('php://input'), true);
$fileId = is_array($data) && isset($data['file_id']) ? (int)$data['file_id'] : 0;
if ($fileId <= 0 || !is_array($data) || !array_key_exists('keep', $data) || !is_bool($data['keep'])) {
    fh_api_error('invalid_request', [], 400, 'Invalid input. "file_id" and boolean "keep" are required.');
}
if (!fh_schema_has($pdo, 'files', 'expires_at')) {
    fh_api_error('server_misconfigured', [], 503, 'File retention is not set up on this server (run bin/migrate.php).');
}

try {
    $stmt = $pdo->prepare('SELECT id FROM files WHERE id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > NOW())');
    $stmt->execute([$fileId, $user['id']]);
    if (!$stmt->fetchColumn()) {
        fh_api_error('not_found');
    }
    $expires = $data['keep'] ? null : fh_new_file_expiry();
    $pdo->prepare('UPDATE files SET expires_at = ? WHERE id = ? AND user_id = ?')->execute([$expires, $fileId, $user['id']]);
    respondJson(true, $data['keep'] ? 'File will be kept.' : 'File will expire.', [
        'file' => ['id' => $fileId, 'kept' => $expires === null, 'expires_at' => $expires],
    ], 200);
} catch (PDOException $e) {
    error_log('[fileaholic] file_keep failed: ' . $e->getMessage());
    fh_api_error('server_error');
}
