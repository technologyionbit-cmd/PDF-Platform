<?php
/**
 * Authentication / session helpers shared by all API endpoints.
 *
 * Sessions: a random 256-bit token is issued in an HttpOnly, SameSite cookie
 * (SESSION_COOKIE_NAME, default "fh_session"). Only its SHA-256 hash is stored
 * in user_sessions.session_token, so a database leak does not leak live
 * sessions. JavaScript never sees the token (no localStorage), which removes
 * token theft via XSS. CSRF is mitigated by SameSite=Lax plus
 * fh_enforce_request_origin() (lib/http.php): Origin / Sec-Fetch-Site / Referer
 * must name a trusted origin, and a cookie-authenticated request without any of
 * them needs the X-CSRF-Token header (value of the readable "<name>_csrf"
 * cookie, an HMAC of the session token).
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
    return preg_match('/^(__Host-|__Secure-)?[A-Za-z0-9_]+$/', $name) ? $name : 'fh_session';
}

/** Readable companion cookie carrying the CSRF token of the session (see lib/http.php). */
function fh_csrf_cookie_name(): string
{
    return fh_session_cookie_name() . '_csrf';
}

function fh_session_ttl_seconds(): int
{
    return max(1, fh_env_int('SESSION_TTL_HOURS', 168)) * 3600;
}

/**
 * Cookie attributes. Secure is: SESSION_COOKIE_SECURE when set; otherwise
 * always on in production (a production site reached without HTTPS gets a
 * logged warning instead of a session cookie that travels in clear text), and
 * automatic (on for HTTPS requests) in development.
 * A "__Host-" cookie name additionally forces Secure, Path=/ and no Domain,
 * as browsers require for that prefix.
 */
function fh_cookie_options(int $expires, bool $httpOnly = true): array
{
    $sameSite = ucfirst(strtolower((string)fh_env('SESSION_COOKIE_SAMESITE', 'Lax')));
    if (!in_array($sameSite, ['Lax', 'Strict', 'None'], true)) {
        $sameSite = 'Lax';
    }
    $name = fh_session_cookie_name();
    $https = fh_request_is_https();
    if (fh_env('SESSION_COOKIE_SECURE') !== null) {
        $secure = fh_env_bool('SESSION_COOKIE_SECURE');
    } elseif (fh_is_production()) {
        $secure = true;
        if (!$https) {
            error_log('[fileaholic] APP_ENV=production but the request is not HTTPS: the session cookie is Secure and will not be returned over HTTP. Serve the site over HTTPS (behind a TLS-terminating proxy, set TRUSTED_PROXY_COUNT).');
        }
    } else {
        $secure = $https;
    }
    if ($sameSite === 'None' || str_starts_with($name, '__Host-') || str_starts_with($name, '__Secure-')) {
        $secure = true; // required by browsers for SameSite=None and for both prefixes
    }
    $options = [
        'expires' => $expires,
        'path' => str_starts_with($name, '__Host-') ? '/' : (string)fh_env('SESSION_COOKIE_PATH', '/'),
        'secure' => $secure,
        'httponly' => $httpOnly,
        'samesite' => $sameSite,
    ];
    $domain = (string)fh_env('SESSION_COOKIE_DOMAIN', '');
    if ($domain !== '' && !str_starts_with($name, '__Host-')) {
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
    setcookie(fh_csrf_cookie_name(), fh_csrf_token_for($token), fh_cookie_options(time() + $ttl, false));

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
    setcookie(fh_csrf_cookie_name(), '', fh_cookie_options(time() - 3600, false));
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
    // Sessions created before the CSRF cookie existed (or whose copy was lost) get it back.
    $csrf = fh_csrf_token_for($token);
    if (!headers_sent() && !hash_equals($csrf, (string)($_COOKIE[fh_csrf_cookie_name()] ?? ''))) {
        setcookie(fh_csrf_cookie_name(), $csrf, fh_cookie_options(time() + fh_session_ttl_seconds(), false));
        $_COOKIE[fh_csrf_cookie_name()] = $csrf;
    }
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
