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
    $deletedCol = fh_account_columns_ready($pdo) ? ', deleted_at' : ', NULL AS deleted_at';
    $stmt = $pdo->prepare("SELECT id, name, email, role, is_active{$deletedCol} FROM users WHERE id = ?");
    $stmt->execute([$user_id]);
    $userExists = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$userExists) {
        respondJson(false, "User not found.", null, 404);
    }
    if ($userExists['deleted_at'] !== null) {
        fh_api_error('account_deleted');
    }

    $old_name = $userExists['name'];
    $old_email = $userExists['email'];
    $old_role = $userExists['role'];
    $old_is_active = (int)$userExists['is_active'];
    // T5-08: a new address never replaces the current one directly. It becomes the pending
    // address and only takes effect once its owner confirms the code sent to it; until then
    // the current, verified address keeps working for sign-in and e-mail.
    $email_changed = $email !== strtolower((string)$old_email);
    $pending_before = fh_pending_email($pdo, (int)$user_id);

    // Check email uniqueness (current and pending addresses of other accounts)
    if ($email_changed && fh_email_in_use($pdo, $email, (int)$user_id)) {
        respondJson(false, "Email already exists.", null, 400);
    }
    if ($email_changed) {
        fh_require_account_columns($pdo);
    }

    // Update user (the e-mail address itself is handled below)
    $updateStmt = $pdo->prepare("UPDATE users SET name = ?, role = ?, is_active = ? WHERE id = ?");
    $updateStmt->execute([$name, $role, $is_active, $user_id]);
    $email_sent = null;
    if ($email_changed && ($pending_before === null || $pending_before['email'] !== $email)) {
        $email_sent = fh_email_change_send_code($pdo, (int)$user_id, $email, $name);
        createNotification($pdo, (int)$user_id, 'E-mail change requested',
            "An administrator asked to change your e-mail address to {$email}. Enter the code sent to that address on your Account page to confirm it.", 'warning');
    }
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
    
    if ($email_sent !== null) {
        try {
            $details = json_encode([
                "old_email" => $old_email,
                "new_email" => $email,
                "status" => "pending_verification",
                "email_sent" => $email_sent
            ]);
            $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, 'update_user_email', ?, ?)");
            $auditStmt->execute([$admin['id'], $user_id, $details]);
        } catch (Exception $e) {
            error_log("Failed to insert audit log for email change: " . $e->getMessage());
            $audit_warning = "User updated successfully, but failed to write audit log.";
        }
    }
    
    $message = "User updated successfully.";
    if ($email_sent === true) {
        $message = "User updated. The new e-mail address must be confirmed before it replaces the current one.";
    } elseif ($email_sent === false) {
        $message = "User updated. The confirmation e-mail to the new address could not be sent; the user can request a new code from the Account page.";
    }
    if ($audit_warning) {
        $message = $audit_warning;
    }
    $pending_now = fh_pending_email($pdo, (int)$user_id);

    respondJson(true, $message, [
        "pending_email" => $pending_now['email'] ?? null,
        "email_sent" => $email_sent,
    ], 200);
} catch (PDOException $e) {
    error_log("Database error in admin_update_user.php: " . $e->getMessage());
    respondJson(false, "An error occurred while updating the user.", null, 500);
}
