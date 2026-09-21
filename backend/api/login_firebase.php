<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

$input = file_get_contents('php://input');
$data = json_decode($input, true);

if (!isset($data['idToken']) || empty($data['idToken'])) {
    respondJson(false, "idToken is required.", null, 400);
}

// 1. Forward the idToken to our PHP 8.2 Microservice
$ch = curl_init('http://127.0.0.1:8081/verifier.php');
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode(['idToken' => $data['idToken']]));

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($httpCode !== 200 || !$response) {
    // Attempt to decode error message
    $err = json_decode($response, true);
    $msg = $err['message'] ?? 'Failed to verify Firebase token.';
    respondJson(false, $msg, null, 401);
}

$fbData = json_decode($response, true);
if (!$fbData || !$fbData['success'] || !isset($fbData['user'])) {
    respondJson(false, "Invalid verification response.", null, 401);
}

$fbUser = $fbData['user'];
$email = $fbUser['email'];
$name = $fbUser['name'] ?? explode('@', $email)[0];
$uid = $fbUser['uid'];

try {
    // 2. Check if user exists by firebase_uid first
    $stmt = $pdo->prepare("SELECT id, name, email, password, role, firebase_uid, is_active FROM users WHERE firebase_uid = :uid");
    $stmt->execute([':uid' => $uid]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        // Fallback: check by email
        $stmtEmail = $pdo->prepare("SELECT id, name, email, password, role, firebase_uid, is_active FROM users WHERE email = :email");
        $stmtEmail->execute([':email' => $email]);
        $user = $stmtEmail->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            // Update existing user with firebase_uid
            $updateStmt = $pdo->prepare("UPDATE users SET firebase_uid = :uid WHERE id = :id");
            $updateStmt->execute([':uid' => $uid, ':id' => $user['id']]);
            $user['firebase_uid'] = $uid;
        } else {
            // Create new user
            $randomPassword = password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
            $insertStmt = $pdo->prepare("INSERT INTO users (name, email, password, role, email_verified, firebase_uid) VALUES (:name, :email, :password, 'user', 1, :uid)");
            $insertStmt->execute([
                ':name' => $name,
                ':email' => $email,
                ':password' => $randomPassword,
                ':uid' => $uid
            ]);
            
            $userId = $pdo->lastInsertId();
            
            $user = [
                'id' => $userId,
                'name' => $name,
                'email' => $email,
                'role' => 'user',
                'firebase_uid' => $uid
            ];
        }
    }

    if (isset($user['is_active']) && $user['is_active'] == 0) {
        respondJson(false, "Your account has been disabled.", null, 403);
    }

    // 3. Create Session Token using existing mechanism
    $sessionToken = bin2hex(random_bytes(32));
    $expiresAt = date('Y-m-d H:i:s', strtotime('+30 days'));
    
    $insertSession = $pdo->prepare("INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (:user_id, :token, :expires_at)");
    $insertSession->execute([
        ':user_id' => $user['id'],
        ':token' => $sessionToken,
        ':expires_at' => $expiresAt
    ]);
    
    // Safety step: DO NOT return firebase_uid or password hashes to frontend
    $userData = [
        "id" => $user['id'],
        "name" => $user['name'],
        "email" => $user['email'],
        "role" => $user['role']
    ];
    
    respondJson(true, "Login successful.", ["token" => $sessionToken, "user" => $userData], 200);

} catch (PDOException $e) {
    error_log("Firebase login error: " . $e->getMessage());
    respondJson(false, "An error occurred during login.", null, 500);
}
