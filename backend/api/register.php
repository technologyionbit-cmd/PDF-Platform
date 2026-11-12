<?php
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/mail.php";

$name = trim((string)($_POST['name'] ?? ''));
$email = strtolower(trim((string)($_POST['email'] ?? '')));
$password = (string)($_POST['password'] ?? '');
// Interface language the user signed up in (optional; validated, stored on the account).
$language = fh_request_language();

if ($name === '' || $email === '' || $password === '') {
    respondJson(false, "Name, email, and password are required.", null, 400);
}
if (mb_strlen($name) > 100) {
    respondJson(false, "Name is too long.", null, 400);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) {
    respondJson(false, "Invalid email format.", null, 400);
}
if (strlen($password) < 8) {
    respondJson(false, "Password must be at least 8 characters.", null, 400);
}
if (strlen($password) > 72) {
    respondJson(false, "Password must be at most 72 characters.", null, 400);
}

fh_rate_limit($pdo, 'register_ip', fh_client_ip(), fh_env_int('REGISTER_MAX_PER_IP_HOUR', 10), 3600);

try {
    $stmt = $pdo->prepare("SELECT id FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    if ($stmt->fetch()) {
        respondJson(false, "Email is already registered.", null, 409);
    }

    $verificationCode = sprintf("%06d", random_int(0, 999999));
    $expiresAt = date('Y-m-d H:i:s', time() + fh_env_int('VERIFICATION_CODE_TTL_MINUTES', 10) * 60);

    $insertStmt = $pdo->prepare("INSERT INTO users (name, email, password, role, email_verified, verification_code, verification_expires_at, verification_attempts, verification_sent_at)
        VALUES (:name, :email, :password, 'user', 0, :vcode, :vexpires, 0, NOW(3))");
    $insertStmt->execute([
        ':name' => $name,
        ':email' => $email,
        ':password' => password_hash($password, PASSWORD_DEFAULT),
        ':vcode' => password_hash($verificationCode, PASSWORD_DEFAULT),
        ':vexpires' => $expiresAt,
    ]);
    $userId = (int)$pdo->lastInsertId();
    if ($language !== null) {
        fh_set_user_language($pdo, $userId, $language);
    }

    // Mail failures never block or fail registration; the user can resend the code.
    $sent = sendVerificationEmail($email, $name, $verificationCode, fh_mail_language($language));
    if (!$sent) {
        // Nothing was delivered, so no resend cooldown: "Resend code" must work right away.
        $pdo->prepare("UPDATE users SET verification_sent_at = NULL WHERE id = :id")->execute([':id' => $userId]);
    }

    $message = $sent
        ? "Registration successful. Please check your email for the verification code."
        : "Your account was created, but the verification email could not be sent right now. Use \"Resend code\" to try again.";

    respondJson(true, $message, ["requires_verification" => true, "email" => $email, "email_sent" => $sent], 201);
} catch (PDOException $e) {
    if ((int)($e->errorInfo[1] ?? 0) === 1062) {
        respondJson(false, "Email is already registered.", null, 409);
    }
    error_log("Registration error: " . $e->getMessage());
    respondJson(false, "An error occurred during registration.", null, 500);
}
