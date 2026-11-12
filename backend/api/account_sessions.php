<?php
/**
 * Sessions of the logged-in user (Task 6, T5-04).
 *
 *   GET  account_sessions.php  -> { active_sessions: N, other_sessions: N - 1 }
 *   POST account_sessions.php  -> signs out every OTHER session ("sign out everywhere
 *                                 else"); this one stays signed in. { signed_out: N }
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'POST') {
    fh_api_error('method_not_allowed');
}

$user = requireUser($pdo);
$userId = (int)$user['id'];
$token = getSessionToken();
$current = $token !== null ? fh_hash_session_token($token) : '';

try {
    if ($method === 'GET') {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM user_sessions WHERE user_id = ? AND expires_at > NOW()');
        $stmt->execute([$userId]);
        $n = (int)$stmt->fetchColumn();
        respondJson(true, 'Sessions loaded.', ['active_sessions' => $n, 'other_sessions' => max(0, $n - 1)], 200);
    }
    fh_rate_limit($pdo, 'account_user', (string)$userId, fh_env_int('ACCOUNT_CHANGES_MAX_PER_HOUR', 60), 3600);
    $stmt = $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ? AND session_token <> ?');
    $stmt->execute([$userId, $current]);
    $n = $stmt->rowCount();
    respondJson(true, 'You were signed out on all other devices.', ['signed_out' => $n], 200);
} catch (PDOException $e) {
    error_log('account_sessions: ' . $e->getMessage());
    fh_api_error('server_error');
}
