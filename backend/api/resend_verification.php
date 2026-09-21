<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/../config/mail.php";

$email = trim($_POST['email'] ?? '');

if (empty($email)) {
    respondJson(false, "Email is required.", null, 400);
}

try {
    $stmt = $pdo->prepare("SELECT id, name, email_verified, verification_expires_at FROM users WHERE email = :email");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        respondJson(false, "User not found.", null, 404);
    }
    
    if ($user['email_verified']) {
        respondJson(false, "Email is already verified.", null, 400);
    }
    
    // Basic rate limiting: prevent resend if it was sent less than 1 minute ago
    if (!empty($user['verification_expires_at'])) {
        $expiresTime = strtotime($user['verification_expires_at']);
        $now = time();
        // If it was sent 1 min ago, expiresTime is now + 9 mins
        if (($expiresTime - $now) > (9 * 60)) {
            respondJson(false, "Please wait before requesting a new code.", null, 429);
        }
    }
    
    $verificationCode = sprintf("%06d", random_int(100000, 999999));
    $hashedCode = password_hash($verificationCode, PASSWORD_DEFAULT);
    $expiresAt = date('Y-m-d H:i:s', strtotime('+10 minutes'));
    
    $updateStmt = $pdo->prepare("UPDATE users SET verification_code = :vcode, verification_expires_at = :vexpires WHERE id = :id");
    $updateStmt->execute([
        ':vcode' => $hashedCode,
        ':vexpires' => $expiresAt,
        ':id' => $user['id']
    ]);
    
    if (sendVerificationEmail($email, $user['name'], $verificationCode)) {
        respondJson(true, "A new verification code has been sent to your email.", null, 200);
    } else {
        respondJson(false, "Failed to send the verification email.", null, 500);
    }
    
} catch (PDOException $e) {
    error_log("Resend verification error: " . $e->getMessage());
    respondJson(false, "An error occurred during the request.", null, 500);
}
