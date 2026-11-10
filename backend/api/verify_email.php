<?php
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

$email = strtolower(trim((string)($_POST['email'] ?? '')));
$code = trim((string)($_POST['code'] ?? ''));

if ($email === '' || $code === '') {
    respondJson(false, "Email and verification code are required.", null, 400);
}

fh_rate_limit($pdo, 'verify_ip', fh_client_ip(), fh_env_int('VERIFY_MAX_PER_IP', 30), 900);

$maxAttempts = fh_env_int('VERIFICATION_MAX_ATTEMPTS', 5);
$invalid = "Invalid or expired verification code.";

try {
    $stmt = $pdo->prepare("SELECT id, email_verified, verification_code, verification_expires_at, verification_attempts FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || empty($user['verification_code'])) {
        if ($user && (int)$user['email_verified'] === 1) {
            respondJson(false, "This email address is already verified. You can log in.", null, 400);
        }
        respondJson(false, $invalid, null, 400);
    }

    if ((int)$user['verification_attempts'] >= $maxAttempts) {
        respondJson(false, "Too many incorrect attempts. Please request a new code.", ["code_locked" => true], 429);
    }

    if (strtotime((string)$user['verification_expires_at']) < time()) {
        respondJson(false, "Verification code has expired. Please request a new one.", ["code_expired" => true], 400);
    }

    if (!preg_match('/^\d{6}$/', $code) || !password_verify($code, $user['verification_code'])) {
        $pdo->prepare("UPDATE users SET verification_attempts = verification_attempts + 1 WHERE id = :id")->execute([':id' => $user['id']]);
        $left = max(0, $maxAttempts - (int)$user['verification_attempts'] - 1);
        respondJson(false, $left > 0 ? "Invalid verification code. {$left} attempt(s) left." : "Too many incorrect attempts. Please request a new code.", ["attempts_left" => $left], 400);
    }

    $updateStmt = $pdo->prepare("UPDATE users SET email_verified = 1, verification_code = NULL, verification_expires_at = NULL, verification_attempts = 0 WHERE id = :id");
    $updateStmt->execute([':id' => $user['id']]);

    respondJson(true, "Email verified successfully. You can now login.", null, 200);
} catch (PDOException $e) {
    error_log("Verification error: " . $e->getMessage());
    respondJson(false, "An error occurred during verification.", null, 500);
}
