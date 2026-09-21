<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';

setCorsHeaders();

try {
    $user = requireUser($pdo);
    $userId = $user['id'];
    
    $stmt = $pdo->prepare("
        SELECT 
            pj.id AS job_id,
            pj.status,
            pj.operation_type,
            pj.error_message,
            pj.started_at,
            pj.completed_at,
            pj.created_at,
            t.name AS tool_name,
            t.slug AS tool_slug
        FROM processing_jobs pj
        JOIN tools t ON pj.tool_id = t.id
        WHERE pj.user_id = :user_id
        ORDER BY pj.created_at DESC
    ");
    
    $stmt->execute(['user_id' => $userId]);
    $jobs = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // We could also fetch associated files here, but keeping it lightweight.
    
    respondJson(true, "History retrieved successfully.", ["jobs" => $jobs], 200);
} catch (Exception $e) {
    error_log("Database error in history.php: " . $e->getMessage());
    respondJson(false, "An error occurred while fetching history.", null, 500);
}
