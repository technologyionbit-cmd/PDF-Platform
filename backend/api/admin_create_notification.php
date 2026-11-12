<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    // Authenticate and get current admin details
    $admin = requireAdmin($pdo);

    $input = json_decode(file_get_contents("php://input"), true);
    
    if (!isset($input['user_id'], $input['title'], $input['message'])) {
        respondJson(false, "user_id, title, and message are required.", null, 400);
    }
    
    if (!is_string($input['title']) || !is_string($input['message']) || (isset($input['type']) && !is_string($input['type']))
        || !is_numeric($input['user_id'])) {
        respondJson(false, "Invalid input.", null, 400);
    }
    $user_id = (int)$input['user_id'];
    $title = trim($input['title']);
    $message = trim($input['message']);
    $type = isset($input['type']) ? trim($input['type']) : 'info';
    
    if ($user_id <= 0) {
        respondJson(false, "Invalid user_id.", null, 400);
    }
    if (empty($title)) {
        respondJson(false, "Title cannot be empty.", null, 400);
    }
    if (mb_strlen($title, "UTF-8") > 150) {
        respondJson(false, "Title cannot exceed 150 characters.", null, 400);
    }
    if ($message === '') {
        respondJson(false, "Message cannot be empty.", null, 400);
    }
    if (mb_strlen($message, "UTF-8") > 2000) {
        respondJson(false, "Message cannot exceed 2000 characters.", null, 400);
    }
    
    $allowed_types = ['success', 'error', 'info', 'warning'];
    if (!in_array($type, $allowed_types)) {
        respondJson(false, "Invalid notification type.", null, 400);
    }

    $pdo->beginTransaction();

    // Check if user exists and is active
    $stmtUser = $pdo->prepare("SELECT id, is_active FROM users WHERE id = :id");
    $stmtUser->execute([':id' => $user_id]);
    $targetUser = $stmtUser->fetch(PDO::FETCH_ASSOC);
    
    if (!$targetUser) {
        $pdo->rollBack();
        respondJson(false, "User not found.", null, 404);
    }
    
    if ($targetUser['is_active'] != 1) {
        $pdo->rollBack();
        respondJson(false, "Cannot send notification to a disabled user.", null, 400);
    }
    
    // Insert notification
    $stmtInsert = $pdo->prepare("
        INSERT INTO notifications (user_id, title, message, type)
        VALUES (:user_id, :title, :message, :type)
    ");
    $stmtInsert->execute([
        ':user_id' => $user_id,
        ':title' => $title,
        ':message' => $message,
        ':type' => $type
    ]);
    
    $notification_id = $pdo->lastInsertId();
    
    // Audit Log
    try {
        $details = json_encode([
            "title" => $title,
            "type" => $type
        ]);
        $stmtAudit = $pdo->prepare("
            INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details)
            VALUES (:admin_id, 'send_notification', :target_user_id, :details)
        ");
        $stmtAudit->execute([
            ':admin_id' => $admin['id'],
            ':target_user_id' => $user_id,
            ':details' => $details
        ]);
    } catch (Exception $auditEx) {
        error_log("Audit log failed for send_notification: " . $auditEx->getMessage());
        // Fall through and commit the transaction anyway, as per requirements
    }

    $pdo->commit();
    
    respondJson(true, "Notification sent successfully.", ["notification_id" => $notification_id], 200);

} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Admin create notification error: " . $e->getMessage());
    respondJson(false, "An error occurred creating the notification.", null, 500);
}
