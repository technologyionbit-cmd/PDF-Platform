<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

$email = trim($_POST['email'] ?? '');
$code = trim($_POST['code'] ?? '');

if (empty($email) || empty($code)) {
    respondJson(false, "Email and verification code are required.", null, 400);
}

try {
    $stmt = $pdo->prepare("SELECT id, verification_code, verification_expires_at FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        respondJson(false, "User not found.", null, 404);
    }
    
    if (empty($user['verification_code'])) {
        respondJson(false, "Email is already verified or no code was generated.", null, 400);
    }
    
    if (strtotime($user['verification_expires_at']) < time()) {
        respondJson(false, "Verification code has expired. Please request a new one.", null, 400);
    }
    
    if (!password_verify($code, $user['verification_code'])) {
        respondJson(false, "Invalid verification code.", null, 400);
    }
    
    $updateStmt = $pdo->prepare("UPDATE users SET email_verified = 1, verification_code = NULL, verification_expires_at = NULL WHERE id = :id");
    $updateStmt->execute([':id' => $user['id']]);
    
    respondJson(true, "Email verified successfully. You can now login.", null, 200);
} catch (PDOException $e) {
    error_log("Verification error: " . $e->getMessage());
    respondJson(false, "An error occurred during verification.", null, 500);
}
