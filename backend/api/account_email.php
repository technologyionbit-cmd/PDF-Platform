<?php
/**
 * Pending e-mail change of the logged-in user (Task 6, T5-08). An administrator set a new
 * address; it only replaces the current one after the new address is confirmed.
 *
 *   GET  account_email.php                              -> { pending_email: "..."|null, resend_wait: s }
 *   POST account_email.php  { "action": "verify", "code": "123456" } -> address replaced
 *   POST account_email.php  { "action": "resend" }       -> new code to the pending address
 *   POST account_email.php  { "action": "cancel" }       -> pending change discarded
 *
 * Codes: 6 digits, hashed, EMAIL_CHANGE_CODE_TTL_MINUTES (30), 5 wrong attempts invalidate
 * the code (resend for a new one), resend cooldown RESEND_COOLDOWN_SECONDS (60).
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
fh_require_account_columns($pdo);
$pending = fh_pending_email($pdo, $userId);

if ($method === 'GET') {
    respondJson(true, 'E-mail status loaded.', [
        'email' => $user['email'],
        'pending_email' => $pending['email'] ?? null,
        'resend_wait' => $pending ? fh_email_change_wait($pdo, $userId) : 0,
    ], 200);
}

$data = json_decode((string)file_get_contents('php://input'), true);
$action = is_array($data) && is_string($data['action'] ?? null) ? $data['action'] : '';
if (!in_array($action, ['verify', 'resend', 'cancel'], true)) {
    fh_api_error('invalid_request', [], 400, 'Invalid input. "action" must be verify, resend or cancel.');
}
if ($pending === null) {
    fh_api_error('email_change_none');
}

try {
    if ($action === 'cancel') {
        fh_email_change_clear($pdo, $userId);
        respondJson(true, 'The e-mail change was cancelled. Your address was not changed.', ['pending_email' => null], 200);
    }

    if ($action === 'resend') {
        fh_rate_limit($pdo, 'email_change_resend', (string)$userId, fh_env_int('RESEND_MAX_PER_EMAIL_HOUR', 5), 3600);
        $wait = fh_email_change_wait($pdo, $userId);
        if ($wait > 0) {
            header('Retry-After: ' . $wait);
            $unit = $wait === 1 ? 'second' : 'seconds';
            fh_api_error('resend_cooldown', ['seconds' => $wait], 429, "Please wait {$wait} {$unit} before requesting a new code.", ['retry_after' => $wait]);
        }
        if (fh_email_in_use($pdo, $pending['email'], $userId)) {
            fh_email_change_clear($pdo, $userId);
            fh_api_error('email_taken');
        }
        if (!fh_email_change_send_code($pdo, $userId, $pending['email'], (string)$user['name'])) {
            fh_api_error('mail_failed', [], 503, null, ['email_sent' => false]);
        }
        respondJson(true, 'A new code was sent to ' . $pending['email'] . '.', ['pending_email' => $pending['email']], 200);
    }

    // verify
    $code = is_string($data['code'] ?? null) ? preg_replace('/\D/', '', $data['code']) : '';
    if (strlen($code) !== 6) {
        fh_api_error('code_invalid_or_expired');
    }
    fh_rate_limit($pdo, 'email_change_verify', (string)$userId, fh_env_int('VERIFY_MAX_PER_HOUR', 30), 3600);
    $stmt = $pdo->prepare('SELECT pending_email_code, pending_email_attempts, pending_email_expires_at > UTC_TIMESTAMP() AS valid FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row || $row['pending_email_code'] === null || !(int)$row['valid']) {
        fh_api_error('code_invalid_or_expired');
    }
    if ((int)$row['pending_email_attempts'] >= FH_EMAIL_CHANGE_MAX_ATTEMPTS) {
        fh_api_error('code_attempts_exceeded');
    }
    if (!password_verify($code, (string)$row['pending_email_code'])) {
        $pdo->prepare('UPDATE users SET pending_email_attempts = pending_email_attempts + 1 WHERE id = ?')->execute([$userId]);
        $left = FH_EMAIL_CHANGE_MAX_ATTEMPTS - (int)$row['pending_email_attempts'] - 1;
        if ($left <= 0) {
            fh_api_error('code_attempts_exceeded');
        }
        fh_api_error('code_invalid', ['attempts' => $left]);
    }
    if (fh_email_in_use($pdo, $pending['email'], $userId)) {
        fh_email_change_clear($pdo, $userId);
        fh_api_error('email_taken');
    }
    $pdo->prepare('UPDATE users SET email = ?, email_verified = 1 WHERE id = ?')->execute([$pending['email'], $userId]);
    fh_email_change_clear($pdo, $userId);
    $user['email'] = $pending['email'];
    $user['preferred_language'] = fh_user_language($pdo, $userId);
    respondJson(true, 'Your e-mail address was changed.', ['user' => fh_public_user($user) + ['pending_email' => null]], 200);
} catch (PDOException $e) {
    if ((int)($e->errorInfo[1] ?? 0) === 1062) {
        fh_email_change_clear($pdo, $userId);
        fh_api_error('email_taken');
    }
    error_log('account_email: ' . $e->getMessage());
    fh_api_error('server_error');
}
