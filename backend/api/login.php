<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

$email = trim($_POST['email'] ?? '');
$password = $_POST['password'] ?? '';

if (empty($email) || empty($password)) {
    respondJson(false, "Email and password are required.", null, 400);
}

try {
    $stmt = $pdo->prepare("SELECT id, name, email, password, role, email_verified, is_active FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user || !password_verify($password, $user['password'])) {
        respondJson(false, "Invalid email or password.", null, 401);
    }
    
    if (isset($user['email_verified']) && $user['email_verified'] == 0) {
        respondJson(false, "Please verify your email address before logging in.", null, 403);
    }
    
    if (isset($user['is_active']) && $user['is_active'] == 0) {
        respondJson(false, "Your account has been disabled.", null, 403);
    }
    
    // Generate secure session token
    $sessionToken = bin2hex(random_bytes(32));
    $expiresAt = date('Y-m-d H:i:s', strtotime('+30 days'));
    
    $insertStmt = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (:user_id, :token, :expires_at)");
    $insertStmt->execute([
        ':user_id' => $user['id'],
        ':token' => $sessionToken,
        ':expires_at' => $expiresAt
    ]);
    
    $userData = [
        "id" => $user['id'],
        "name" => $user['name'],
        "email" => $user['email'],
        "role" => $user['role']
    ];
    
    respondJson(true, "Login successful.", ["token" => $sessionToken, "user" => $userData], 200);
} catch (PDOException $e) {
    error_log("Login error: " . $e->getMessage());
    respondJson(false, "An error occurred during login.", null, 500);
}
