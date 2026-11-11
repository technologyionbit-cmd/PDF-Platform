<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

$user = requireUser($pdo);

try {
    $hasExpiry = fh_schema_has($pdo, 'files', 'expires_at');
    $sql = $hasExpiry
        // Expired files are no longer offered (bin/cleanup.php removes them).
        ? "SELECT id, original_name, stored_name, mime_type, file_size, created_at, expires_at FROM files WHERE user_id = :user_id AND (expires_at IS NULL OR expires_at > NOW()) ORDER BY created_at DESC"
        : "SELECT id, original_name, stored_name, mime_type, file_size, created_at, NULL AS expires_at FROM files WHERE user_id = :user_id ORDER BY created_at DESC";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([":user_id" => $user["id"]]);
    $files = $stmt->fetchAll(PDO::FETCH_ASSOC);

    foreach ($files as &$file) {
        // Relative to the API base URL; served only through the authenticated download endpoint.
        $file['download_url'] = fh_download_url((string)$file['stored_name']);
        // kept = true: stays until the user deletes it; otherwise removed after expires_at.
        $file['kept'] = $file['expires_at'] === null;
    }
    unset($file);

    $storage = [
        'used_bytes' => fh_user_storage_used($pdo, (int)$user['id']),
        'quota_bytes' => fh_quota_bytes(),
        'output_retention_days' => fh_output_retention_days(),
        'expiry_supported' => $hasExpiry,
    ];
    respondJson(true, "Files retrieved successfully.", ["files" => $files, "storage" => $storage], 200);
} catch (PDOException $e) {
    error_log("Database error in my_files.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving files.", null, 500);
}
