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
    
    // Parse JSON payload
    $data = json_decode(file_get_contents("php://input"), true);
    if (!is_array($data) || !$data) {
        respondJson(false, "Invalid JSON data.", null, 400);
    }
    foreach (['name', 'email', 'role'] as $field) {
        if (isset($data[$field]) && !is_string($data[$field])) {
            respondJson(false, "Invalid input.", null, 400);
        }
    }
    
    $user_id = isset($data['user_id']) ? $data['user_id'] : null;
    $name = isset($data['name']) ? trim($data['name']) : '';
    // Same normalisation as registration: addresses are stored trimmed and lower-case.
    $email = isset($data['email']) ? strtolower(trim($data['email'])) : '';
    $role = isset($data['role']) ? $data['role'] : null;
    $is_active = isset($data['is_active']) && is_numeric($data['is_active']) ? (int)$data['is_active'] : null;
    
    // Validation
    if ($user_id === null || !is_numeric($user_id)) {
        respondJson(false, "Invalid user_id.", null, 400);
    }
    
    if ($name === '') {
        respondJson(false, "Name is required.", null, 400);
    }
    if (mb_strlen($name) > 100) {
        respondJson(false, "Name is too long.", null, 400);
    }

    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) {
        respondJson(false, "Invalid email address.", null, 400);
    }
    
    if ($role !== 'user' && $role !== 'admin') {
        respondJson(false, "Invalid role.", null, 400);
    }
    
    if ($is_active !== 0 && $is_active !== 1) {
        respondJson(false, "Invalid status.", null, 400);
    }
    
    // Self-protection
    if ((int)$user_id === (int)$admin['id']) {
        if ($is_active === 0) {
            respondJson(false, "You cannot disable your own account.", null, 400);
        }
        if ($role === 'user') {
            respondJson(false, "You cannot remove your own admin role.", null, 400);
        }
    }
    
    // Check if user exists
    $stmt = $pdo->prepare("SELECT id, name, email, role, is_active FROM users WHERE id = ?");
    $stmt->execute([$user_id]);
    $userExists = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$userExists) {
        respondJson(false, "User not found.", null, 404);
    }
    
    $old_name = $userExists['name'];
    $old_email = $userExists['email'];
    $old_role = $userExists['role'];
    $old_is_active = (int)$userExists['is_active'];
    
    // Check email uniqueness
    $stmt = $pdo->prepare("SELECT id FROM users WHERE email = ? AND id != ?");
    $stmt->execute([$email, $user_id]);
    if ($stmt->fetch(PDO::FETCH_ASSOC)) {
        respondJson(false, "Email already exists.", null, 400);
    }
    
    // Update user
    $updateStmt = $pdo->prepare("UPDATE users SET name = ?, email = ?, role = ?, is_active = ? WHERE id = ?");
    $updateStmt->execute([$name, $email, $role, $is_active, $user_id]);
    if ((int)$is_active === 0) {
        fh_revoke_user_sessions($pdo, (int)$user_id); // disabled users are signed out immediately
    }
    
    $audit_warning = null;
    
    if ($old_name !== $name) {
        try {
            $details = json_encode([
                "old_name" => $old_name,
                "new_name" => $name
            ]);
            $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, 'update_user_name', ?, ?)");
            $auditStmt->execute([$admin['id'], $user_id, $details]);
        } catch (Exception $e) {
            error_log("Failed to insert audit log for name change: " . $e->getMessage());
            $audit_warning = "User updated successfully, but failed to write audit log.";
        }
    }
    
    if ($old_role !== $role) {
        try {
            $details = json_encode([
                "old_role" => $old_role,
                "new_role" => $role
            ]);
            $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, 'role_change', ?, ?)");
            $auditStmt->execute([$admin['id'], $user_id, $details]);
        } catch (Exception $e) {
            error_log("Failed to insert audit log for role change: " . $e->getMessage());
            $audit_warning = "User updated successfully, but failed to write audit log.";
        }
    }
    
    if ($old_is_active !== $is_active) {
        try {
            $action = $is_active ? 'enable_user' : 'disable_user';
            $old_status_str = $old_is_active ? 'active' : 'disabled';
            $new_status_str = $is_active ? 'active' : 'disabled';
            $details = json_encode([
                "old_status" => $old_status_str,
                "new_status" => $new_status_str
            ]);
            $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, ?, ?, ?)");
            $auditStmt->execute([$admin['id'], $action, $user_id, $details]);
        } catch (Exception $e) {
            error_log("Failed to insert audit log for status change: " . $e->getMessage());
            $audit_warning = "User updated successfully, but failed to write audit log.";
        }
    }
    
    if ($old_email !== $email) {
        try {
            $details = json_encode([
                "old_email" => $old_email,
                "new_email" => $email
            ]);
            $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, 'update_user_email', ?, ?)");
            $auditStmt->execute([$admin['id'], $user_id, $details]);
        } catch (Exception $e) {
            error_log("Failed to insert audit log for email change: " . $e->getMessage());
            $audit_warning = "User updated successfully, but failed to write audit log.";
        }
    }
    
    $message = "User updated successfully.";
    if ($audit_warning) {
        $message = $audit_warning;
    }
    
    respondJson(true, $message, null, 200);
} catch (PDOException $e) {
    error_log("Database error in admin_update_user.php: " . $e->getMessage());
    respondJson(false, "An error occurred while updating the user.", null, 500);
}
