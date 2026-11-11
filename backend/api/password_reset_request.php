<?php
/**
 * Step 1 of password reset: e-mail a 6-digit code.
 * Always answers with the same generic message (no account enumeration).
 */
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/mail.php";

$email = strtolower(trim((string)($_POST['email'] ?? '')));
if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respondJson(false, "A valid email address is required.", null, 400);
}
// Page language: used for the e-mail only when the account has no saved language.
// Validated before the account lookup, so the answer never depends on whether the account exists.
$requestLanguage = fh_request_language();

fh_rate_limit($pdo, 'reset_req_ip', fh_client_ip(), fh_env_int('RESET_MAX_PER_IP_HOUR', 10), 3600);
fh_rate_limit($pdo, 'reset_req_email', $email, fh_env_int('RESET_MAX_PER_EMAIL_HOUR', 3), 3600);

$generic = "If an account exists for this email, a password reset code has been sent.";

try {
    $stmt = $pdo->prepare("SELECT id, name, is_active FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || (int)$user['is_active'] === 0) {
        respondJson(true, $generic, null, 200);
    }

    // Invalidate earlier outstanding codes.
    $pdo->prepare("UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL")->execute([$user['id']]);

    $code = sprintf("%06d", random_int(0, 999999));
    $expiresAt = date('Y-m-d H:i:s', time() + fh_env_int('PASSWORD_RESET_TTL_MINUTES', 15) * 60);
    $pdo->prepare("INSERT INTO password_resets (user_id, code_hash, expires_at, attempts, requested_ip) VALUES (?, ?, ?, 0, ?)")
        ->execute([$user['id'], password_hash($code, PASSWORD_DEFAULT), $expiresAt, substr(fh_client_ip(), 0, 45)]);

    $mailLanguage = fh_mail_language(fh_user_language($pdo, (int)$user['id']), $requestLanguage);
    if (!sendPasswordResetEmail($email, (string)$user['name'], $code, $mailLanguage)) {
        error_log('[fileaholic] password reset mail could not be sent for user ' . $user['id']);
    }

    respondJson(true, $generic, null, 200);
} catch (PDOException $e) {
    error_log("Password reset request error: " . $e->getMessage());
    respondJson(false, "An error occurred. Please try again later.", null, 500);
}
