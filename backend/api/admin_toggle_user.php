<?php
ini_set('display_errors', 0);
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';

require_once __DIR__ . '/../config/bootstrap.php';
setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(["success" => false, "message" => "Method not allowed. Please use POST."]);
    exit();
}

// Require Admin Privilege
$currentUser = requireAdmin($pdo);

// Parse JSON Body
$data = json_decode(file_get_contents("php://input"));

if (!isset($data->user_id) || !isset($data->is_active)) {
    http_response_code(400);
    echo json_encode(["success" => false, "message" => "Invalid input. 'user_id' and 'is_active' are required."]);
    exit();
}

$user_id = filter_var($data->user_id, FILTER_VALIDATE_INT);
if ($user_id === false) {
    http_response_code(400);
    echo json_encode(["success" => false, "message" => "'user_id' must be a valid integer."]);
    exit();
}

if (!is_bool($data->is_active)) {
    http_response_code(400);
    echo json_encode(["success" => false, "message" => "'is_active' must be a boolean."]);
    exit();
}

$is_active = $data->is_active;

// Prevent Admin from disabling themselves
if ($user_id === (int)$currentUser['id'] && $is_active === false) {
    http_response_code(400);
    echo json_encode(["success" => false, "message" => "You cannot disable your own account."]);
    exit();
}

try {
    // Check if user exists
    $deletedCol = fh_account_columns_ready($pdo) ? ", deleted_at" : ", NULL AS deleted_at";
    $stmt = $pdo->prepare("SELECT id, is_active{$deletedCol} FROM users WHERE id = :id");
    $stmt->execute([':id' => $user_id]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        http_response_code(404);
        echo json_encode(["success" => false, "message" => "User not found."]);
        exit();
    }

    if ($user['deleted_at'] !== null) {
        fh_api_error('account_deleted'); // deleted (anonymised) accounts can never be re-enabled
    }

    $old_is_active = (bool)$user['is_active'];
    $audit_warning = null;

    // Update status
    $updateStmt = $pdo->prepare("UPDATE users SET is_active = :is_active WHERE id = :id");
    $activeValue = $is_active ? 1 : 0;
    
    if ($updateStmt->execute([':is_active' => $activeValue, ':id' => $user_id])) {
        if ($activeValue === 0) {
            fh_revoke_user_sessions($pdo, (int)$user_id); // disabled users are signed out immediately
        }
        if ($old_is_active !== $is_active) {
            try {
                $action = $is_active ? 'enable_user' : 'disable_user';
                $old_status = $old_is_active ? 'active' : 'disabled';
                $new_status = $is_active ? 'active' : 'disabled';
                $details = json_encode([
                    "old_status" => $old_status,
                    "new_status" => $new_status
                ]);
                
                $auditStmt = $pdo->prepare("INSERT INTO admin_audit_logs (admin_id, action, target_user_id, details) VALUES (?, ?, ?, ?)");
                $auditStmt->execute([$currentUser['id'], $action, $user_id, $details]);
            } catch (Exception $auditException) {
                error_log("Failed to insert audit log for toggle user: " . $auditException->getMessage());
                $audit_warning = "User status updated successfully, but failed to write audit log.";
            }
        }
        
        $message = "User status updated successfully.";
        if ($audit_warning) {
            $message = $audit_warning;
        }

        http_response_code(200);
        echo json_encode([
            "success" => true,
            "message" => $message,
            "is_active" => $is_active
        ]);
    } else {
        throw new Exception("Failed to update user status.");
    }

} catch (Exception $e) {
    error_log("Error in admin_toggle_user.php: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(["success" => false, "message" => "An internal server error occurred."]);
}
