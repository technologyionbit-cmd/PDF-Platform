<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    $admin = requireAdmin($pdo);
    
    if (!isset($_GET['user_id']) || !is_numeric($_GET['user_id']) || (int)$_GET['user_id'] <= 0) {
        respondJson(false, "Invalid user ID.", null, 400);
    }
    
    $user_id = (int)$_GET['user_id'];
    
    // 1. Get User Basic Info
    $extra = fh_account_columns_ready($pdo) ? ", pending_email, deleted_at" : ", NULL AS pending_email, NULL AS deleted_at";
    $stmt = $pdo->prepare("SELECT id, name, email, role, is_active, created_at, email_verified{$extra} FROM users WHERE id = ?");
    $stmt->execute([$user_id]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$user) {
        respondJson(false, "User not found.", null, 404);
    }
    
    // 2. Get Stats
    $stats = [
        'files_count' => 0,
        'jobs_count' => 0,
        'notifications_count' => 0
    ];
    
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM files WHERE user_id = ?");
    $stmt->execute([$user_id]);
    $stats['files_count'] = (int)$stmt->fetchColumn();
    
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM processing_jobs WHERE user_id = ?");
    $stmt->execute([$user_id]);
    $stats['jobs_count'] = (int)$stmt->fetchColumn();
    
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM notifications WHERE user_id = ?");
    $stmt->execute([$user_id]);
    $stats['notifications_count'] = (int)$stmt->fetchColumn();
    
    // 3. Get Recent Files (last 10)
    $stmt = $pdo->prepare("SELECT id, original_name, mime_type, file_size, created_at FROM files WHERE user_id = ? ORDER BY created_at DESC LIMIT 10");
    $stmt->execute([$user_id]);
    $files = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // 4. Get Recent Jobs (last 10)
    $stmt = $pdo->prepare("
        SELECT id, operation_type, status, created_at, error_message 
        FROM processing_jobs 
        WHERE user_id = ? 
        ORDER BY created_at DESC 
        LIMIT 10
    ");
    $stmt->execute([$user_id]);
    $jobs = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    respondJson(true, "User details retrieved.", [
        "user" => $user,
        "stats" => $stats,
        "files" => $files,
        "jobs" => $jobs
    ], 200);
} catch (PDOException $e) {
    error_log("Database error in admin_user_details.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving user details.", null, 500);
}
