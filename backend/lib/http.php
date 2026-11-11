<?php
/**
 * HTTP helpers: CORS, CSRF origin enforcement, client IP, safe error messages.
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
    if (fh_env_bool('TRUST_PROXY_HEADERS', false)) {
        return strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
    }
    return false;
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

/**
 * Emit JSON + CORS + baseline security headers, answer preflight requests and
 * reject state-changing requests coming from untrusted browser origins (CSRF
 * protection for the cookie-based session).
 */
function fh_send_api_headers(): void
{
    if (headers_sent()) {
        return;
    }
    // Adds error_code to failure responses that only carry an English message (lib/errors.php).
    ob_start('fh_api_output_filter');
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Frame-Options: DENY');
    header('Cache-Control: no-store');

    $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

    if ($origin !== '' && in_array(rtrim($origin, '/'), fh_allowed_origins(), true)) {
        header('Access-Control-Allow-Origin: ' . rtrim($origin, '/'));
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, X-Requested-With');
        header('Access-Control-Expose-Headers: Content-Disposition');
        header('Access-Control-Max-Age: 600');
    }
    header('Vary: Origin');

    if ($method === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    if (!in_array($method, ['GET', 'HEAD'], true) && $origin !== '' && !fh_origin_is_trusted($origin)) {
        fh_api_error('origin_not_allowed');
    }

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

/** Client IP. Proxy headers are only honoured when TRUST_PROXY_HEADERS=true. */
function fh_client_ip(): string
{
    if (fh_env_bool('TRUST_PROXY_HEADERS', false) && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $parts = explode(',', (string)$_SERVER['HTTP_X_FORWARDED_FOR']);
        $candidate = trim($parts[0]);
        if (filter_var($candidate, FILTER_VALIDATE_IP)) {
            return $candidate;
        }
    }
    return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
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
