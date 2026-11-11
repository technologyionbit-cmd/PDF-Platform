<?php
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

$email = strtolower(trim((string)($_POST['email'] ?? '')));
$password = (string)($_POST['password'] ?? '');

if ($email === '' || $password === '') {
    respondJson(false, "Email and password are required.", null, 400);
}

$ip = fh_client_ip();
$maxFailures = fh_env_int('LOGIN_MAX_FAILURES', 5);
$lockWindow = fh_env_int('LOGIN_LOCK_MINUTES', 15) * 60;

// Per-IP throttle (all attempts) and per-account lockout (failed attempts only).
fh_rate_limit($pdo, 'login_ip', $ip, fh_env_int('LOGIN_MAX_ATTEMPTS_PER_IP', 30), 900);
fh_rate_guard($pdo, 'login_fail', $email, $maxFailures, $lockWindow);

try {
    $stmt = $pdo->prepare("SELECT id, name, email, password, role, email_verified, is_active FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    // Constant-ish time: always run a hash verification.
    $hash = $user['password'] ?? '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG';
    $valid = password_verify($password, $hash);

    if (!$user || !$valid) {
        fh_rate_hit($pdo, 'login_fail', $email, $lockWindow);
        respondJson(false, "Invalid email or password.", null, 401);
    }

    if ((int)$user['is_active'] === 0) {
        respondJson(false, "Your account has been disabled.", null, 403);
    }

    if ((int)$user['email_verified'] === 0) {
        respondJson(false, "Please verify your email address before logging in.", ["requires_verification" => true, "email" => $user['email']], 403);
    }

    fh_rate_reset($pdo, 'login_fail', $email);

    if (password_needs_rehash($user['password'], PASSWORD_DEFAULT)) {
        $pdo->prepare("UPDATE users SET password = ? WHERE id = ?")->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
    }

    fh_start_session($pdo, (int)$user['id']);
    // The saved account language wins at login (the frontend applies it).
    $user['preferred_language'] = fh_user_language($pdo, (int)$user['id']);

    respondJson(true, "Login successful.", ["user" => fh_public_user($user)], 200);
} catch (PDOException $e) {
    error_log("Login error: " . $e->getMessage());
    respondJson(false, "An error occurred during login.", null, 500);
}
