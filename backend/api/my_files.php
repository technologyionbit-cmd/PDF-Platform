<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

$user = requireUser($pdo);

try {
    $stmt = $pdo->prepare("SELECT id, original_name, stored_name, mime_type, file_size, created_at FROM files WHERE user_id = :user_id ORDER BY created_at DESC");
    $stmt->execute([":user_id" => $user["id"]]);
    $files = $stmt->fetchAll(PDO::FETCH_ASSOC);

    foreach ($files as &$file) {
        // Relative to the API base URL; served only through the authenticated download endpoint.
        $file['download_url'] = fh_download_url((string)$file['stored_name']);
    }
    unset($file);

    respondJson(true, "Files retrieved successfully.", ["files" => $files], 200);
} catch (PDOException $e) {
    error_log("Database error in my_files.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving files.", null, 500);
}
