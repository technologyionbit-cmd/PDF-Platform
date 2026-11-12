<?php
/**
 * Profile of the logged-in user (Task 6, T5-04).
 *
 *   POST account_profile.php  JSON { "name": "New name" }  -> { user: {...} }
 *
 * Same name rules as registration: 1-100 characters after trimming.
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    fh_api_error('method_not_allowed');
}

$user = requireUser($pdo);
$userId = (int)$user['id'];
fh_rate_limit($pdo, 'account_user', (string)$userId, fh_env_int('ACCOUNT_CHANGES_MAX_PER_HOUR', 60), 3600);

$data = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($data) || !isset($data['name']) || !is_string($data['name'])) {
    fh_api_error('invalid_request', [], 400, 'Invalid input. "name" is required.');
}
$name = trim((string)preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $data['name']));
if ($name === '' || !mb_check_encoding($name, 'UTF-8')) {
    fh_api_error('name_invalid', [], 400, 'Name is required.');
}
if (mb_strlen($name) > 100) {
    fh_api_error('name_invalid', [], 400, 'Name is too long.');
}

try {
    $pdo->prepare('UPDATE users SET name = ? WHERE id = ?')->execute([$name, $userId]);
    $user['name'] = $name;
    $user['preferred_language'] = fh_user_language($pdo, $userId);
    respondJson(true, 'Your name was updated.', ['user' => fh_public_user($user) + ['pending_email' => fh_pending_email($pdo, $userId)['email'] ?? null]], 200);
} catch (PDOException $e) {
    error_log('account_profile: ' . $e->getMessage());
    fh_api_error('server_error');
}
