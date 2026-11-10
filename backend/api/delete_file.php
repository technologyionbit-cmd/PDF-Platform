<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';

setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

$user = requireUser($pdo);

$data = json_decode(file_get_contents("php://input"), true);
$file_id = isset($data['file_id']) ? (int)$data['file_id'] : 0;

if ($file_id <= 0) {
    respondJson(false, "Invalid file ID.", null, 400);
}

try {
    $stmt = $pdo->prepare("SELECT id, stored_name FROM files WHERE id = :file_id AND user_id = :user_id");
    $stmt->execute([":file_id" => $file_id, ":user_id" => $user["id"]]);
    $file = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$file) {
        respondJson(false, "File not found or permission denied.", null, 404);
    }

    $pdo->prepare("DELETE FROM processing_job_files WHERE file_id = :file_id")->execute([":file_id" => $file_id]);
    $pdo->prepare("DELETE FROM files WHERE id = :file_id AND user_id = :user_id")->execute([":file_id" => $file_id, ":user_id" => $user["id"]]);

    // The user explicitly asked to delete their own file.
    $filePath = fh_resolve_stored_file((string)$file['stored_name']);
    if ($filePath !== null) {
        @unlink($filePath);
    }

    respondJson(true, "File deleted successfully.", null, 200);
} catch (PDOException $e) {
    error_log("Database error in delete_file.php: " . $e->getMessage());
    respondJson(false, "An error occurred while deleting the file.", null, 500);
}
