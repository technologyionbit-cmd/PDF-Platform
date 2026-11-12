<?php
/**
 * HTTP helpers: CORS, CSRF enforcement, security headers, proxy trust, client IP,
 * safe error messages.
 */

/** Allowed browser origins (CORS_ALLOWED_ORIGINS, comma separated). */
function fh_allowed_origins(): array
{
    $raw = (string)fh_env('CORS_ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173');
    $origins = [];
    foreach (explode(',', $raw) as $origin) {
        $origin = rtrim(trim($origin), '/');
        if ($origin !== '') {
            $origins[] = $origin;
        }
    }
    return $origins;
}

function fh_request_is_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    if (fh_remote_is_trusted_proxy()) {
        // The edge proxy must overwrite (not append to) X-Forwarded-Proto.
        $proto = explode(',', (string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''))[0];
        return strtolower(trim($proto)) === 'https';
    }
    return false;
}

/**
 * Number of reverse proxies between the client and PHP whose X-Forwarded-*
 * headers are trusted (TRUSTED_PROXY_COUNT, default 0 = never trust them).
 * The legacy switch TRUST_PROXY_HEADERS=true means "exactly one proxy".
 */
function fh_trusted_proxy_count(): int
{
    $raw = fh_env('TRUSTED_PROXY_COUNT');
    if ($raw !== null && is_numeric($raw)) {
        return max(0, min(10, (int)$raw));
    }
    return fh_env_bool('TRUST_PROXY_HEADERS', false) ? 1 : 0;
}

/** True when $ip equals, or lies inside, one entry (address or CIDR range) of $list. */
function fh_ip_in_list(string $ip, array $list): bool
{
    $bin = @inet_pton($ip);
    if ($bin === false) {
        return false;
    }
    foreach ($list as $entry) {
        $entry = trim((string)$entry);
        if ($entry === '') {
            continue;
        }
        $bits = null;
        if (str_contains($entry, '/')) {
            [$entry, $bits] = explode('/', $entry, 2);
            if (!ctype_digit($bits)) {
                continue;
            }
            $bits = (int)$bits;
        }
        $net = @inet_pton($entry);
        if ($net === false || strlen($net) !== strlen($bin)) {
            continue;
        }
        if ($bits === null) {
            if ($net === $bin) {
                return true;
            }
            continue;
        }
        if ($bits > strlen($net) * 8) {
            continue;
        }
        $bytes = intdiv($bits, 8);
        $rest = $bits % 8;
        if (substr($net, 0, $bytes) !== substr($bin, 0, $bytes)) {
            continue;
        }
        if ($rest === 0) {
            return true;
        }
        $mask = (0xFF << (8 - $rest)) & 0xFF;
        if ((ord($net[$bytes]) & $mask) === (ord($bin[$bytes]) & $mask)) {
            return true;
        }
    }
    return false;
}

/**
 * Whether the directly connected peer (REMOTE_ADDR) is a proxy whose
 * X-Forwarded-* headers may be used. Requires TRUSTED_PROXY_COUNT > 0 and, when
 * TRUSTED_PROXY_IPS is set (addresses or CIDR ranges), a matching REMOTE_ADDR.
 */
function fh_remote_is_trusted_proxy(): bool
{
    if (fh_trusted_proxy_count() === 0) {
        return false;
    }
    $list = array_filter(array_map('trim', explode(',', (string)fh_env('TRUSTED_PROXY_IPS', ''))));
    if (!$list) {
        return true;
    }
    return fh_ip_in_list((string)($_SERVER['REMOTE_ADDR'] ?? ''), $list);
}

/** Origin of the API itself, derived from the request (used for same-origin checks). */
function fh_request_origin(): string
{
    $host = (string)($_SERVER['HTTP_HOST'] ?? '');
    if ($host === '') {
        return '';
    }
    return (fh_request_is_https() ? 'https' : 'http') . '://' . $host;
}

function fh_origin_is_trusted(string $origin): bool
{
    $origin = rtrim($origin, '/');
    if ($origin === '') {
        return false;
    }
    if (in_array($origin, fh_allowed_origins(), true)) {
        return true;
    }
    return strcasecmp($origin, fh_request_origin()) === 0;
}

const FH_PERMISSIONS_POLICY = 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()';

/**
 * Security headers for every API response (JSON, downloads, CSP reports).
 * API responses are data, never documents: the CSP forbids everything, so a
 * response that a browser is tricked into rendering can load or run nothing.
 */
function fh_send_security_headers(): void
{
    header_remove('X-Powered-By');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Frame-Options: DENY');
    header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    header('Cross-Origin-Resource-Policy: same-origin');
    header('Permissions-Policy: ' . FH_PERMISSIONS_POLICY);
    header('Cache-Control: no-store');
    // HSTS belongs to whatever terminates TLS; it is repeated here so it is not
    // lost when the web server config omits it. Browsers ignore it over HTTP.
    $hsts = fh_env_int('HSTS_MAX_AGE', 31536000);
    if ($hsts > 0 && fh_request_is_https()) {
        header('Strict-Transport-Security: max-age=' . $hsts);
    }
}

/** CSRF token bound to a session: only someone who holds the session cookie can derive it. */
function fh_csrf_token_for(string $sessionToken): string
{
    return hash_hmac('sha256', 'fh-csrf-v1', $sessionToken);
}

/** scheme://host[:port] of a URL, '' when it is not an http(s) URL. */
function fh_url_origin(string $url): string
{
    $p = parse_url($url);
    if (!is_array($p) || empty($p['host']) || !in_array(strtolower((string)($p['scheme'] ?? '')), ['http', 'https'], true)) {
        return '';
    }
    return strtolower($p['scheme']) . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
}

/**
 * CSRF defence for state-changing requests (everything except GET/HEAD/OPTIONS).
 *
 * 1. Origin present          -> must be an allowed origin ("null" is refused).
 * 2. else Sec-Fetch-Site     -> must be "same-origin".
 * 3. else Referer            -> its origin must be an allowed origin.
 * 4. none of the three       -> the browser gave no evidence of where the
 *    request came from. If it carries the session cookie it must also carry
 *    X-CSRF-Token (the value of the "<session cookie>_csrf" cookie); otherwise
 *    403 csrf_required. Requests without a session cookie are not
 *    cookie-authenticated and pass (login, registration, non-browser clients
 *    before they log in).
 *
 * A request is never accepted merely because all three headers are missing.
 */
function fh_enforce_request_origin(string $method): void
{
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin !== '') {
        if (!fh_origin_is_trusted($origin)) {
            fh_api_error('origin_not_allowed');
        }
        return;
    }
    $site = strtolower(trim((string)($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '')));
    if ($site !== '') {
        if ($site !== 'same-origin') {
            fh_api_error('origin_not_allowed');
        }
        return;
    }
    $referer = trim((string)($_SERVER['HTTP_REFERER'] ?? ''));
    if ($referer !== '') {
        if (!fh_origin_is_trusted(fh_url_origin($referer))) {
            fh_api_error('origin_not_allowed');
        }
        return;
    }
    if (!array_key_exists(fh_session_cookie_name(), $_COOKIE)) {
        return;
    }
    $token = getSessionToken();
    $sent = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if ($token === null || $sent === '' || !hash_equals(fh_csrf_token_for($token), $sent)) {
        fh_api_error('csrf_required');
    }
}

/**
 * Emit JSON + CORS + baseline security headers, answer preflight requests and
 * reject state-changing requests that cannot be tied to a trusted origin (CSRF
 * protection for the cookie-based session, see fh_enforce_request_origin).
 */
function fh_send_api_headers(): void
{
    if (headers_sent()) {
        return;
    }
    // Adds error_code to failure responses that only carry an English message (lib/errors.php).
    ob_start('fh_api_output_filter');
    header('Content-Type: application/json; charset=utf-8');
    fh_send_security_headers();

    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

    if ($origin !== '' && in_array(rtrim($origin, '/'), fh_allowed_origins(), true)) {
        header('Access-Control-Allow-Origin: ' . rtrim($origin, '/'));
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, X-Requested-With, X-CSRF-Token');
        header('Access-Control-Expose-Headers: Content-Disposition');
        header('Access-Control-Max-Age: 600');
    }
    header('Vary: Origin');

    if ($method === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    fh_enforce_request_origin($method);

    if (fh_endpoint_is_disabled(fh_current_endpoint())) {
        fh_api_error('endpoint_disabled');
    }
}

/** Name of the requested api/<name>.php script ('' when unknown, e.g. CLI). */
function fh_current_endpoint(): string
{
    $script = (string)($_SERVER['SCRIPT_FILENAME'] ?? $_SERVER['SCRIPT_NAME'] ?? '');
    return $script === '' ? '' : basename(str_replace('\\', '/', $script), '.php');
}

/**
 * Endpoints switched off by configuration (DISABLED_ENDPOINTS, comma separated
 * names without ".php"). Default: crop and upload_file, which no frontend
 * workflow uses (Task 4 audit). Set DISABLED_ENDPOINTS= (empty) to re-enable them.
 */
function fh_endpoint_is_disabled(string $endpoint): bool
{
    if ($endpoint === '') {
        return false;
    }
    $raw = getenv('DISABLED_ENDPOINTS');
    if ($raw === false) {
        $raw = $_ENV['DISABLED_ENDPOINTS'] ?? $_SERVER['DISABLED_ENDPOINTS'] ?? 'crop,upload_file';
    }
    $list = array_filter(array_map(static fn($s) => strtolower(trim(str_replace('.php', '', $s))), explode(',', (string)$raw)));
    return in_array(strtolower($endpoint), $list, true);
}

function fh_json_exit(bool $success, string $message, ?array $data = null, int $status = 200): void
{
    http_response_code($status);
    $response = ['success' => $success, 'message' => $message];
    if ($data !== null) {
        foreach ($data as $key => $value) {
            $response[$key] = $value;
        }
    }
    echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Client IP used for rate limiting.
 *
 * Default: REMOTE_ADDR; X-Forwarded-For is ignored because any client can send
 * it. With TRUSTED_PROXY_COUNT = N (and REMOTE_ADDR accepted by
 * fh_remote_is_trusted_proxy), the address is taken N entries from the RIGHT
 * of X-Forwarded-For: that entry was appended by the outermost trusted proxy,
 * everything to its left is client-supplied and never used. A header shorter
 * than N entries (the request did not pass through the whole chain) falls back
 * to REMOTE_ADDR.
 */
function fh_client_ip(): string
{
    $remote = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    $count = fh_trusted_proxy_count();
    if ($count === 0 || empty($_SERVER['HTTP_X_FORWARDED_FOR']) || !fh_remote_is_trusted_proxy()) {
        return $remote;
    }
    $parts = array_map('trim', explode(',', (string)$_SERVER['HTTP_X_FORWARDED_FOR']));
    $index = count($parts) - $count;
    if ($index < 0) {
        return $remote;
    }
    $candidate = $parts[$index];
    return filter_var($candidate, FILTER_VALIDATE_IP) ? $candidate : $remote;
}

/**
 * Turn any exception/error text into a message that is safe to show users:
 * absolute server paths and temp-file names are removed.
 */
function fh_public_error($error, string $fallback = 'The request could not be processed.'): string
{
    $message = $error instanceof Throwable ? $error->getMessage() : (string)$error;
    if ($error instanceof Throwable && !($error instanceof FhUserError)) {
        error_log('[fileaholic] ' . get_class($error) . ': ' . $error->getMessage() . ' @ ' . $error->getFile() . ':' . $error->getLine());
    }
    if ($error instanceof PDOException) {
        return $fallback;
    }
    if ($error instanceof \setasign\Fpdi\PdfParser\PdfParserException) {
        return 'The PDF could not be read. It may be damaged, encrypted or use unsupported features.';
    }
    $message = fh_strip_paths($message);
    $message = trim($message);
    if ($message === '') {
        return $fallback;
    }
    if (strlen($message) > 300) {
        $message = substr($message, 0, 300) . '...';
    }
    return $message;
}

function fh_strip_paths(string $message): string
{
    $known = [FH_BACKEND_DIR, str_replace('\\', '/', FH_BACKEND_DIR), sys_get_temp_dir(), str_replace('\\', '/', sys_get_temp_dir())];
    if (function_exists('fh_storage_root')) {
        $known[] = fh_storage_root();
        $known[] = str_replace('\\', '/', fh_storage_root());
    }
    foreach ($known as $dir) {
        if ($dir !== '') {
            $message = str_ireplace($dir, '[server]', $message);
        }
    }
    // Windows absolute paths (C:\..., C:/...) and UNIX-style absolute paths with 2+ segments.
    $message = preg_replace('~[A-Za-z]:[\\\\/][^\s"\'<>|]*~', '[path]', $message);
    $message = preg_replace('~(?<![\w.:/])/(?:[\w.\-]+/)+[\w.\-]*~', '[path]', $message);
    return $message;
}

/** An error whose message is intended for the end user. */
class FhUserError extends RuntimeException
{
}
