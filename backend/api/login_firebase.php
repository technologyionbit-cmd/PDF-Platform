<?php
/**
 * Google sign-in via Firebase Authentication.
 *
 * The browser signs in with Firebase (Google provider) and posts the Firebase
 * ID token here. The token is verified in-process (lib/firebase_token.php);
 * no external verifier service or service-account file is needed, only
 * FIREBASE_PROJECT_ID.
 */
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
require_once __DIR__ . "/../lib/firebase_token.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

$projectId = (string)fh_env('FIREBASE_PROJECT_ID', '');
if ($projectId === '') {
    respondJson(false, "Google sign-in is not configured on this server.", null, 503);
}

fh_rate_limit($pdo, 'google_login_ip', fh_client_ip(), fh_env_int('LOGIN_MAX_ATTEMPTS_PER_IP', 30), 900);

$data = json_decode((string)file_get_contents('php://input'), true);
$idToken = is_array($data) ? (string)($data['idToken'] ?? '') : '';
if ($idToken === '' || strlen($idToken) > 8192) {
    respondJson(false, "idToken is required.", null, 400);
}
// Interface language of the page; saved only when this sign-in creates the account.
$requestLanguage = fh_request_language(is_array($data) ? $data : []);

try {
    $claims = fh_verify_firebase_id_token($idToken, $projectId);
} catch (FhFirebaseTokenException $e) {
    error_log('[fileaholic] Firebase token rejected: ' . $e->getMessage());
    respondJson(false, "Google sign-in could not be verified. Please try again.", null, 401);
}

$uid = (string)$claims['sub'];
$email = strtolower(trim((string)($claims['email'] ?? '')));
$emailVerified = ($claims['email_verified'] ?? false) === true;
$name = trim((string)($claims['name'] ?? '')) ?: ($email !== '' ? explode('@', $email)[0] : 'User');

if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respondJson(false, "Your Google account has no email address.", null, 400);
}

try {
    $stmt = $pdo->prepare("SELECT id, name, email, role, firebase_uid, is_active FROM users WHERE firebase_uid = :uid");
    $stmt->execute([':uid' => $uid]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        $stmtEmail = $pdo->prepare("SELECT id, name, email, role, firebase_uid, is_active FROM users WHERE email = :email");
        $stmtEmail->execute([':email' => $email]);
        $user = $stmtEmail->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            // Linking to an existing password account requires a provider-verified email,
            // otherwise anyone could claim an account by registering that address elsewhere.
            if (!$emailVerified) {
                respondJson(false, "Your Google email address is not verified.", null, 403);
            }
            if (!empty($user['firebase_uid']) && $user['firebase_uid'] !== $uid) {
                respondJson(false, "This email is linked to a different Google account.", null, 409);
            }
            $pdo->prepare("UPDATE users SET firebase_uid = :uid, email_verified = 1 WHERE id = :id")->execute([':uid' => $uid, ':id' => $user['id']]);
        } else {
            $insertStmt = $pdo->prepare("INSERT INTO users (name, email, password, role, email_verified, firebase_uid) VALUES (:name, :email, :password, 'user', :verified, :uid)");
            $insertStmt->execute([
                ':name' => mb_substr($name, 0, 100),
                ':email' => $email,
                ':password' => password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT),
                ':verified' => $emailVerified ? 1 : 0,
                ':uid' => $uid,
            ]);
            $user = ['id' => (int)$pdo->lastInsertId(), 'name' => $name, 'email' => $email, 'role' => 'user', 'is_active' => 1];
            // A new account starts with the language its owner signed up in.
            if ($requestLanguage !== null) {
                fh_set_user_language($pdo, (int)$user['id'], $requestLanguage);
            }
        }
    }

    if ((int)($user['is_active'] ?? 1) === 0) {
        respondJson(false, "Your account has been disabled.", null, 403);
    }

    fh_start_session($pdo, (int)$user['id']);
    // Existing accounts keep their saved language (or none); the device never overwrites it.
    $user['preferred_language'] = fh_user_language($pdo, (int)$user['id']);
    respondJson(true, "Login successful.", ["user" => fh_public_user($user)], 200);
} catch (PDOException $e) {
    error_log("Firebase login error: " . $e->getMessage());
    respondJson(false, "An error occurred during login.", null, 500);
}
