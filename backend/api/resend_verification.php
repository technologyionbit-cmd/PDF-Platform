<?php
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/mail.php";

$email = strtolower(trim((string)($_POST['email'] ?? '')));

if ($email === '') {
    respondJson(false, "Email is required.", null, 400);
}
// Page language: used for the e-mail only when the account has no saved language.
// Validated before the account lookup, so the answer never depends on whether the account exists.
$requestLanguage = fh_request_language();

fh_rate_limit($pdo, 'resend_ip', fh_client_ip(), fh_env_int('RESEND_MAX_PER_IP_HOUR', 10), 3600);
fh_rate_limit($pdo, 'resend_email', $email, fh_env_int('RESEND_MAX_PER_EMAIL_HOUR', 5), 3600);

// Same answer whether or not the account exists (no account enumeration).
$generic = "If an unverified account exists for this email, a new verification code has been sent.";

try {
    // Elapsed time is measured on the database clock only (the same clock that wrote
    // verification_sent_at), in milliseconds, so the cooldown is exact.
    $stmt = $pdo->prepare("SELECT id, name, email_verified, verification_sent_at,
        TIMESTAMPDIFF(MICROSECOND, verification_sent_at, NOW(3)) / 1000000 AS elapsed
        FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || (int)$user['email_verified'] === 1) {
        respondJson(true, $generic, null, 200);
    }

    $cooldown = fh_env_int('RESEND_COOLDOWN_SECONDS', 60);
    if ($user['elapsed'] !== null && (float)$user['elapsed'] < $cooldown) {
        $wait = max(1, (int)ceil($cooldown - (float)$user['elapsed']));
        header('Retry-After: ' . $wait);
        $unit = $wait === 1 ? 'second' : 'seconds';
        respondJson(false, "Please wait {$wait} {$unit} before requesting a new code.", ["retry_after" => $wait], 429);
    }

    $verificationCode = sprintf("%06d", random_int(0, 999999));
    $expiresAt = date('Y-m-d H:i:s', time() + fh_env_int('VERIFICATION_CODE_TTL_MINUTES', 10) * 60);

    $updateStmt = $pdo->prepare("UPDATE users SET verification_code = :vcode, verification_expires_at = :vexpires, verification_attempts = 0, verification_sent_at = NOW(3) WHERE id = :id");
    $updateStmt->execute([
        ':vcode' => password_hash($verificationCode, PASSWORD_DEFAULT),
        ':vexpires' => $expiresAt,
        ':id' => $user['id'],
    ]);

    $mailLanguage = fh_mail_language(fh_user_language($pdo, (int)$user['id']), $requestLanguage);
    if (!sendVerificationEmail($email, $user['name'], $verificationCode, $mailLanguage)) {
        // Not delivered: do not hold the user to a cooldown for a mail they never got
        // (the per-e-mail and per-IP hourly limits above still apply).
        $pdo->prepare("UPDATE users SET verification_sent_at = NULL WHERE id = :id")->execute([':id' => $user['id']]);
        respondJson(false, "The verification email could not be sent right now. Please try again later.", ["email_sent" => false], 503);
    }

    respondJson(true, $generic, null, 200);
} catch (PDOException $e) {
    error_log("Resend verification error: " . $e->getMessage());
    respondJson(false, "An error occurred during the request.", null, 500);
}
