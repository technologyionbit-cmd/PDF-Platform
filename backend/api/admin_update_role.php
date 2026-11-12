<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    // This will return 401 if not logged in, or 403 if not admin
    $admin = requireAdmin($pdo);
    
    // Read JSON payload
    $data = json_decode(file_get_contents("php://input"), true);
    if (!$data) {
        respondJson(false, "Invalid JSON data.", null, 400);
    }
    
    $user_id = isset($data['user_id']) ? $data['user_id'] : null;
    $role = isset($data['role']) ? $data['role'] : null;
    
    if ($user_id === null || !is_numeric($user_id)) {
        respondJson(false, "Invalid user_id.", null, 400);
    }
    
    if ($role !== 'user' && $role !== 'admin') {
        respondJson(false, "Invalid role.", null, 400);
    }
    
    if ((int)$user_id === (int)$admin['id']) {
        respondJson(false, "You cannot change your own role.", null, 400);
    }
    
    // Check if user exists and get current role
    $deletedCol = fh_account_columns_ready($pdo) ? ", deleted_at" : ", NULL AS deleted_at";
    $stmt = $pdo->prepare("SELECT id, role{$deletedCol} FROM users WHERE id = ?");
    $stmt->execute([$user_id]);
    $userExists = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$userExists) {
        respondJson(false, "User not found.", null, 404);
    }
    
    if ($userExists['deleted_at'] !== null) {
        fh_api_error('account_deleted');
    }

    $old_role = $userExists['role'];
    $audit_warning = null;
    
    if ($old_role !== $role) {
        // Update role
        $updateStmt = $pdo->prepare("UPDATE users SET role = ? WHERE id = ?");
        $updateStmt->execute([$role, $user_id]);
        
        // Add audit log
        try {
            $details = json_encode([
                "old_role" => $old_role,
                "new_role" => $role
            ]);
            $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, 'role_change', ?, ?)");
            $auditStmt->execute([$admin['id'], $user_id, $details]);
        } catch (Exception $auditException) {
            error_log("Failed to insert audit log for role change: " . $auditException->getMessage());
            $audit_warning = "Role updated successfully, but failed to write audit log.";
        }
    }
    
    if ($audit_warning) {
        respondJson(true, $audit_warning, null, 200); // 207 Multi-Status could be used, but 200 is safer for frontend compatibility
    } else {
        respondJson(true, "User role updated successfully.", null, 200);
    }
} catch (PDOException $e) {
    error_log("Database error in admin_update_role.php: " . $e->getMessage());
    respondJson(false, "An error occurred while updating user role.", null, 500);
}
