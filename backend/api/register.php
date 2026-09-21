<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/../config/mail.php";

$name = trim($_POST['name'] ?? '');
$email = trim($_POST['email'] ?? '');
$password = $_POST['password'] ?? '';

if (empty($name) || empty($email) || empty($password)) {
    respondJson(false, "Name, email, and password are required.", null, 400);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respondJson(false, "Invalid email format.", null, 400);
}

if (strlen($password) < 6) {
    respondJson(false, "Password must be at least 6 characters.", null, 400);
}

try {
    $stmt = $pdo->prepare("SELECT id FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    if ($stmt->fetch()) {
        respondJson(false, "Email is already registered.", null, 409);
    }
    
    $hashedPassword = password_hash($password, PASSWORD_DEFAULT);
    
    $verificationCode = sprintf("%06d", random_int(100000, 999999));
    $hashedCode = password_hash($verificationCode, PASSWORD_DEFAULT);
    $expiresAt = date('Y-m-d H:i:s', strtotime('+10 minutes'));
    
    $insertStmt = $pdo->prepare("INSERT INTO users (name, email, password, role, email_verified, verification_code, verification_expires_at) VALUES (:name, :email, :password, 'user', 0, :vcode, :vexpires)");
    $insertStmt->execute([
        ':name' => $name,
        ':email' => $email,
        ':password' => $hashedPassword,
        ':vcode' => $hashedCode,
        ':vexpires' => $expiresAt
    ]);
    
    // Send email
    if (sendVerificationEmail($email, $name, $verificationCode)) {
        respondJson(true, "Registration successful. Please check your email for the verification code.", ["requires_verification" => true, "email" => $email], 201);
    } else {
        respondJson(false, "Registration successful, but we failed to send the verification email.", ["requires_verification" => true, "email" => $email], 500);
    }
    
} catch (PDOException $e) {
    error_log("Registration error: " . $e->getMessage());
    respondJson(false, "An error occurred during registration.", null, 500);
}
