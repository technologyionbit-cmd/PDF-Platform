<?php
/**
 * Central bootstrap for every backend entry point.
 *
 * - Loads configuration from real environment variables and, if present,
 *   backend/.env (real environment variables always win).
 * - Disables error display (errors are logged, never sent to clients).
 * - Loads the shared helper libraries.
 *
 * Every API script reaches this file through config/database.php or directly.
 */

if (defined('FH_BOOTSTRAPPED')) {
    return;
}
define('FH_BOOTSTRAPPED', true);
define('FH_BACKEND_DIR', dirname(__DIR__));

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

/**
 * Minimal .env loader (KEY=VALUE, optional quotes, # comments).
 * Values already present in the real environment are never overridden.
 */
function fh_load_env_file(string $path): void
{
    if (!is_file($path) || !is_readable($path)) {
        return;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#') {
            continue;
        }
        if (str_starts_with($line, 'export ')) {
            $line = substr($line, 7);
        }
        $eq = strpos($line, '=');
        if ($eq === false) {
            continue;
        }
        $key = trim(substr($line, 0, $eq));
        $value = trim(substr($line, $eq + 1));
        if (!preg_match('/^[A-Z][A-Z0-9_]*$/', $key)) {
            continue;
        }
        $len = strlen($value);
        if ($len >= 2 && ($value[0] === '"' || $value[0] === "'") && $value[$len - 1] === $value[0]) {
            $value = substr($value, 1, -1);
        } else {
            $hash = strpos($value, ' #');
            if ($hash !== false) {
                $value = rtrim(substr($value, 0, $hash));
            }
        }
        if (getenv($key) === false && !array_key_exists($key, $_ENV) && !array_key_exists($key, $_SERVER)) {
            putenv($key . '=' . $value);
            $_ENV[$key] = $value;
        }
    }
}

$fhEnvFile = getenv('FILEAHOLIC_ENV_FILE') ?: FH_BACKEND_DIR . '/.env';
fh_load_env_file($fhEnvFile);
unset($fhEnvFile);

/** Read a configuration value. */
function fh_env(string $key, $default = null)
{
    $value = getenv($key);
    if ($value === false) {
        $value = $_ENV[$key] ?? $_SERVER[$key] ?? null;
    }
    if ($value === null || $value === '') {
        return $default;
    }
    return $value;
}

function fh_env_bool(string $key, bool $default = false): bool
{
    $value = fh_env($key);
    if ($value === null) {
        return $default;
    }
    return in_array(strtolower((string)$value), ['1', 'true', 'yes', 'on'], true);
}

function fh_env_int(string $key, int $default): int
{
    $value = fh_env($key);
    return ($value === null || !is_numeric($value)) ? $default : (int)$value;
}

function fh_is_production(): bool
{
    return strtolower((string)fh_env('APP_ENV', 'development')) === 'production';
}

date_default_timezone_set((string)fh_env('APP_TIMEZONE', 'UTC'));

// api/auth_middleware.php and api/processing_helper.php are libraries, not endpoints:
// a direct HTTP request to them gets a 404 (they would otherwise answer 200 with an empty body).
if (PHP_SAPI !== 'cli' && in_array(basename(str_replace('\\', '/', (string)($_SERVER['SCRIPT_FILENAME'] ?? ''))), ['auth_middleware.php', 'processing_helper.php'], true)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Not found\n";
    exit;
}

require_once FH_BACKEND_DIR . '/lib/db.php';
require_once FH_BACKEND_DIR . '/lib/http.php';
require_once FH_BACKEND_DIR . '/lib/errors.php';
require_once FH_BACKEND_DIR . '/lib/storage.php';
require_once FH_BACKEND_DIR . '/lib/uploads.php';
require_once FH_BACKEND_DIR . '/lib/rate_limit.php';
require_once FH_BACKEND_DIR . '/lib/binaries.php';
require_once FH_BACKEND_DIR . '/lib/process.php';
require_once FH_BACKEND_DIR . '/lib/limits.php';
require_once FH_BACKEND_DIR . '/lib/i18n.php';
require_once FH_BACKEND_DIR . '/lib/listing.php';
require_once FH_BACKEND_DIR . '/lib/account.php';
require_once FH_BACKEND_DIR . '/lib/pdf_normalizer.php';
require_once FH_BACKEND_DIR . '/api/auth_middleware.php';
require_once FH_BACKEND_DIR . '/api/processing_helper.php';
