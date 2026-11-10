<?php
/**
 * Step 2 of password reset: verify the code and set a new password.
 * Codes expire (PASSWORD_RESET_TTL_MINUTES) and allow a limited number of
 * attempts (PASSWORD_RESET_MAX_ATTEMPTS). A successful reset signs the user
 * out everywhere.
 */
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

$email = strtolower(trim((string)($_POST['email'] ?? '')));
$code = trim((string)($_POST['code'] ?? ''));
$password = (string)($_POST['password'] ?? '');

if ($email === '' || $code === '' || $password === '') {
    respondJson(false, "Email, code and new password are required.", null, 400);
}
if (strlen($password) < 8 || strlen($password) > 72) {
    respondJson(false, "Password must be between 8 and 72 characters.", null, 400);
}

fh_rate_limit($pdo, 'reset_confirm_ip', fh_client_ip(), fh_env_int('RESET_CONFIRM_MAX_PER_IP', 30), 900);

$maxAttempts = fh_env_int('PASSWORD_RESET_MAX_ATTEMPTS', 5);
$invalid = "Invalid or expired reset code.";

try {
    $stmt = $pdo->prepare("SELECT pr.id, pr.user_id, pr.code_hash, pr.expires_at, pr.attempts
        FROM password_resets pr JOIN users u ON u.id = pr.user_id
        WHERE u.email = :email AND pr.used_at IS NULL
        ORDER BY pr.id DESC LIMIT 1");
    $stmt->execute([':email' => $email]);
    $reset = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$reset || strtotime((string)$reset['expires_at']) < time()) {
        respondJson(false, $invalid, null, 400);
    }
    if ((int)$reset['attempts'] >= $maxAttempts) {
        respondJson(false, "Too many incorrect attempts. Please request a new code.", ["code_locked" => true], 429);
    }
    if (!preg_match('/^\d{6}$/', $code) || !password_verify($code, $reset['code_hash'])) {
        $pdo->prepare("UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?")->execute([$reset['id']]);
        respondJson(false, $invalid, ["attempts_left" => max(0, $maxAttempts - (int)$reset['attempts'] - 1)], 400);
    }

    $pdo->beginTransaction();
    $pdo->prepare("UPDATE password_resets SET used_at = NOW() WHERE id = ?")->execute([$reset['id']]);
    // Completing a reset proves control of the mailbox, so the address is verified too.
    $pdo->prepare("UPDATE users SET password = ?, email_verified = 1, verification_code = NULL, verification_expires_at = NULL WHERE id = ?")
        ->execute([password_hash($password, PASSWORD_DEFAULT), $reset['user_id']]);
    fh_revoke_user_sessions($pdo, (int)$reset['user_id']);
    $pdo->commit();

    fh_rate_reset($pdo, 'login_fail', $email);
    fh_clear_session_cookie();

    respondJson(true, "Your password has been reset. You can now log in.", null, 200);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log("Password reset confirm error: " . $e->getMessage());
    respondJson(false, "An error occurred. Please try again later.", null, 500);
}
