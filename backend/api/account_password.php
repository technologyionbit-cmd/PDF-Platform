<?php
/**
 * Change the password while signed in (Task 6, T5-04).
 *
 *   POST account_password.php  JSON { "current_password": "...", "new_password": "..." }
 *
 * The current password is verified first (wrong attempts are rate limited per account and
 * per IP). On success every OTHER session of the account is signed out and outstanding
 * password-reset codes are invalidated; this session stays signed in.
 * Accounts created with Google sign-in have a random password: they set one with
 * "Forgot password" first.
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    fh_api_error('method_not_allowed');
}

$user = requireUser($pdo);
$userId = (int)$user['id'];

$data = json_decode((string)file_get_contents('php://input'), true);
$current = is_array($data) && is_string($data['current_password'] ?? null) ? $data['current_password'] : '';
$new = is_array($data) && is_string($data['new_password'] ?? null) ? $data['new_password'] : '';
if ($current === '' || $new === '') {
    fh_api_error('fields_required');
}
if (strlen($new) < 8 || strlen($new) > 72) {
    fh_api_error('password_policy'); // bcrypt uses at most 72 bytes
}

fh_rate_limit($pdo, 'account_pw_user', (string)$userId, fh_env_int('ACCOUNT_PASSWORD_MAX_PER_HOUR', 10), 3600);
fh_rate_limit($pdo, 'account_pw_ip', fh_client_ip(), fh_env_int('ACCOUNT_PASSWORD_MAX_PER_IP_HOUR', 30), 3600);

try {
    $stmt = $pdo->prepare('SELECT password FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $hash = (string)$stmt->fetchColumn();
    if ($hash === '' || !password_verify($current, $hash)) {
        fh_api_error('current_password_wrong');
    }

    $pdo->beginTransaction();
    $pdo->prepare('UPDATE users SET password = ? WHERE id = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $userId]);
    $token = getSessionToken();
    $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ? AND session_token <> ?')
        ->execute([$userId, $token !== null ? fh_hash_session_token($token) : '']);
    if (fh_schema_has($pdo, 'password_resets', 'user_id')) {
        $pdo->prepare('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([$userId]);
    }
    $pdo->commit();
    createNotification($pdo, $userId, 'Password changed', 'Your password was changed. Other devices were signed out.', 'info');
    respondJson(true, 'Your password was changed. Other devices were signed out.', null, 200);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('account_password: ' . $e->getMessage());
    fh_api_error('server_error');
}
