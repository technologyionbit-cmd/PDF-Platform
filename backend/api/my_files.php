<?php
ini_set('display_errors', 0);
require_once "../config/database.php";
require_once "auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

// Authenticate user
$user = requireUser($pdo);

try {
    $stmt = $pdo->prepare("SELECT id, user_id, original_name, stored_name, mime_type, file_size, created_at FROM files WHERE user_id = :user_id ORDER BY created_at DESC");
    $stmt->execute([":user_id" => $user["id"]]);
    $files = $stmt->fetchAll(PDO::FETCH_ASSOC);

    // Add download_url
    $baseUrl = "http://localhost/OnlinePDFPlatform/backend/uploads/";
    foreach ($files as &$file) {
        $file['download_url'] = $baseUrl . rawurlencode($file['stored_name']);
    }

    respondJson(true, "Files retrieved successfully.", ["files" => $files], 200);
} catch (PDOException $e) {
    error_log("Database error in my_files.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving files.", null, 500);
}
