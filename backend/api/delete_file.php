<?php
ini_set('display_errors', 0);
require_once "../config/database.php";
require_once "auth_middleware.php";

setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] === "OPTIONS") {
    http_response_code(204);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

// Authenticate user
$user = requireUser($pdo);

// Read JSON input
$data = json_decode(file_get_contents("php://input"), true);
$file_id = isset($data['file_id']) ? (int)$data['file_id'] : 0;

if ($file_id <= 0) {
    respondJson(false, "Invalid file ID.", null, 400);
}

try {
    // Check if the file belongs to the user
    $stmt = $pdo->prepare("SELECT id, stored_name FROM files WHERE id = :file_id AND user_id = :user_id");
    $stmt->execute([":file_id" => $file_id, ":user_id" => $user["id"]]);
    $file = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$file) {
        respondJson(false, "File not found or permission denied.", null, 404);
    }

    // Delete from DB
    $delStmt = $pdo->prepare("DELETE FROM files WHERE id = :file_id");
    $delStmt->execute([":file_id" => $file_id]);

    // Unlink the file
    $filePath = "../uploads/" . $file['stored_name'];
    if (file_exists($filePath)) {
        unlink($filePath);
    }

    respondJson(true, "File deleted successfully.", null, 200);
} catch (PDOException $e) {
    error_log("Database error in delete_file.php: " . $e->getMessage());
    respondJson(false, "An error occurred while deleting the file.", null, 500);
}
