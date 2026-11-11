<?php
/**
 * Authentication / session helpers shared by all API endpoints.
 *
 * Sessions: a random 256-bit token is issued in an HttpOnly, SameSite cookie
 * (SESSION_COOKIE_NAME, default "fh_session"). Only its SHA-256 hash is stored
 * in user_sessions.session_token, so a database leak does not leak live
 * sessions. JavaScript never sees the token (no localStorage), which removes
 * token theft via XSS. CSRF is mitigated by SameSite=Lax plus the Origin
 * allow-list enforced in fh_send_api_headers() for every non-GET request.
 */

require_once dirname(__DIR__) . '/config/bootstrap.php';

function setCorsHeaders()
{
    fh_send_api_headers();
}

function respondJson($success, $message, $data = null, $statusCode = 200)
{
    fh_json_exit((bool)$success, (string)$message, $data, (int)$statusCode);
}

function fh_session_cookie_name(): string
{
    $name = (string)fh_env('SESSION_COOKIE_NAME', 'fh_session');
    return preg_match('/^[A-Za-z0-9_]+$/', $name) ? $name : 'fh_session';
}

function fh_session_ttl_seconds(): int
{
    return max(1, fh_env_int('SESSION_TTL_HOURS', 168)) * 3600;
}

function fh_cookie_options(int $expires): array
{
    $sameSite = ucfirst(strtolower((string)fh_env('SESSION_COOKIE_SAMESITE', 'Lax')));
    if (!in_array($sameSite, ['Lax', 'Strict', 'None'], true)) {
        $sameSite = 'Lax';
    }
    $secure = fh_env('SESSION_COOKIE_SECURE') !== null
        ? fh_env_bool('SESSION_COOKIE_SECURE')
        : fh_request_is_https();
    if ($sameSite === 'None') {
        $secure = true; // browsers reject SameSite=None without Secure
    }
    $options = [
        'expires' => $expires,
        'path' => (string)fh_env('SESSION_COOKIE_PATH', '/'),
        'secure' => $secure,
        'httponly' => true,
        'samesite' => $sameSite,
    ];
    $domain = (string)fh_env('SESSION_COOKIE_DOMAIN', '');
    if ($domain !== '') {
        $options['domain'] = $domain;
    }
    return $options;
}

function fh_hash_session_token(string $token): string
{
    return hash('sha256', $token);
}

/** Raw session token from the request cookie. */
function getSessionToken(): ?string
{
    $token = $_COOKIE[fh_session_cookie_name()] ?? null;
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) {
        return null;
    }
    return $token;
}

/** @deprecated Kept for backwards compatibility; tokens now travel only in the cookie. */
function getBearerToken()
{
    return getSessionToken();
}

/** Create a session for $userId and set the cookie. */
function fh_start_session(PDO $pdo, int $userId): void
{
    $token = bin2hex(random_bytes(32));
    $ttl = fh_session_ttl_seconds();
    $expiresAt = date('Y-m-d H:i:s', time() + $ttl);
    $stmt = $pdo->prepare('INSERT INTO user_sessions (user_id, session_token, expires_at) VALUES (:user_id, :token, :expires_at)');
    $stmt->execute([':user_id' => $userId, ':token' => fh_hash_session_token($token), ':expires_at' => $expiresAt]);
    setcookie(fh_session_cookie_name(), $token, fh_cookie_options(time() + $ttl));

    // Housekeeping: drop expired sessions occasionally.
    if (random_int(1, 20) === 1) {
        try {
            $pdo->exec('DELETE FROM user_sessions WHERE expires_at < NOW()');
        } catch (PDOException $e) {
            error_log('[fileaholic] session cleanup failed: ' . $e->getMessage());
        }
    }
}

function fh_clear_session_cookie(): void
{
    setcookie(fh_session_cookie_name(), '', fh_cookie_options(time() - 3600));
}

function fh_end_session(PDO $pdo): void
{
    $token = getSessionToken();
    if ($token !== null) {
        $stmt = $pdo->prepare('DELETE FROM user_sessions WHERE session_token = :token');
        $stmt->execute([':token' => fh_hash_session_token($token)]);
    }
    fh_clear_session_cookie();
}

/** Revoke every session of a user (disable account, password reset, ...). */
function fh_revoke_user_sessions(PDO $pdo, int $userId): void
{
    $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ?')->execute([$userId]);
}

function validateSession($pdo)
{
    $token = getSessionToken();
    if (!$token) {
        return false;
    }

    $stmt = $pdo->prepare("
        SELECT u.id, u.name, u.email, u.role, u.is_active
        FROM users u
        JOIN user_sessions s ON u.id = s.user_id
        WHERE s.session_token = :token AND s.expires_at > NOW()
    ");
    $stmt->execute([':token' => fh_hash_session_token($token)]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        return false;
    }
    if ((int)$user['is_active'] === 0) {
        return false;
    }
    $user['id'] = (int)$user['id'];
    $user['is_active'] = (int)$user['is_active'];
    return $user;
}

function requireUser($pdo)
{
    $user = validateSession($pdo);
    if (!$user) {
        fh_api_error('auth_required');
    }
    fh_maybe_cleanup($pdo);
    return $user;
}

function requireAdmin($pdo)
{
    $user = requireUser($pdo);
    if ($user['role'] !== 'admin') {
        fh_api_error('admin_required');
    }
    return $user;
}

/**
 * Public user fields returned to the frontend.
 * preferred_language is null when the account never chose one (or before the migration).
 */
function fh_public_user(array $user): array
{
    return [
        'id' => (int)$user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'role' => $user['role'],
        'preferred_language' => fh_valid_language($user['preferred_language'] ?? null),
    ];
}
