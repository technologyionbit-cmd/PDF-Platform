<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    $user = requireUser($pdo);
    
    $stmt = $pdo->prepare("
        SELECT id, title, message, type, is_read, created_at
        FROM notifications
        WHERE user_id = :user_id
        ORDER BY created_at DESC
        LIMIT 50
    ");
    $stmt->execute([':user_id' => $user['id']]);
    $notifications = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    respondJson(true, "Notifications retrieved.", ["notifications" => $notifications], 200);
} catch (PDOException $e) {
    error_log("Notifications error: " . $e->getMessage());
    respondJson(false, "An error occurred retrieving notifications.", null, 500);
}
