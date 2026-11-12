<?php
/**
 * Delete the logged-in account (Task 6, T5-04 / T5-19).
 *
 *   POST account_delete.php  JSON { "password": "...", "confirm": "<the account e-mail>" }
 *
 * Explicit confirmation: the current password AND the account's e-mail address typed out.
 * The account is anonymised (see lib/account.php): files, history, notifications and
 * sessions are deleted, personal fields are overwritten, audit records stay intact.
 * The last active administrator cannot delete their account (409 last_admin).
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    fh_api_error('method_not_allowed');
}

$user = requireUser($pdo);
$userId = (int)$user['id'];
fh_require_account_columns($pdo);

$data = json_decode((string)file_get_contents('php://input'), true);
$password = is_array($data) && is_string($data['password'] ?? null) ? $data['password'] : '';
$confirm = is_array($data) && is_string($data['confirm'] ?? null) ? strtolower(trim($data['confirm'])) : '';
if ($password === '' || $confirm === '') {
    fh_api_error('fields_required');
}

fh_rate_limit($pdo, 'account_del_user', (string)$userId, fh_env_int('ACCOUNT_DELETE_MAX_PER_HOUR', 10), 3600);
fh_rate_limit($pdo, 'account_del_ip', fh_client_ip(), fh_env_int('ACCOUNT_PASSWORD_MAX_PER_IP_HOUR', 30), 3600);

try {
    $stmt = $pdo->prepare('SELECT password, email, role FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row || !password_verify($password, (string)$row['password'])) {
        fh_api_error('current_password_wrong');
    }
    if (!hash_equals(strtolower((string)$row['email']), $confirm)) {
        fh_api_error('confirmation_mismatch');
    }
    if ($row['role'] === 'admin' && fh_other_active_admins($pdo, $userId) === 0) {
        fh_api_error('last_admin');
    }
    $removed = fh_delete_account($pdo, $userId);
    fh_clear_session_cookie();
    respondJson(true, 'Your account was deleted.', ['files_removed' => $removed], 200);
} catch (PDOException $e) {
    error_log('account_delete: ' . $e->getMessage());
    fh_api_error('server_error');
}
