<?php
/**
 * Locating external binaries (Ghostscript, qpdf) from configuration.
 *
 *   GHOSTSCRIPT_PATH  absolute path to gswin64c.exe / gs   (optional; auto-detected)
 *   QPDF_PATH         absolute path to qpdf(.exe)          (optional; auto-detected)
 */

function fh_find_in_path(array $names): string
{
    $dirs = explode(PATH_SEPARATOR, (string)getenv('PATH'));
    foreach ($dirs as $dir) {
        $dir = trim($dir, " \"");
        if ($dir === '') {
            continue;
        }
        foreach ($names as $name) {
            $candidate = rtrim($dir, '\\/') . DIRECTORY_SEPARATOR . $name;
            if (is_file($candidate)) {
                return $candidate;
            }
        }
    }
    return '';
}

/**
 * Absolute path to the Ghostscript executable, or '' if it cannot be found.
 * Callers already check file_exists() and report "Ghostscript was not found".
 */
function fh_ghostscript_path(): string
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }
    $configured = (string)fh_env('GHOSTSCRIPT_PATH', '');
    if ($configured !== '') {
        return $cached = (is_file($configured) ? $configured : '');
    }
    if (DIRECTORY_SEPARATOR === '\\') {
        $found = fh_find_in_path(['gswin64c.exe', 'gswin32c.exe']);
        if ($found !== '') {
            return $cached = $found;
        }
        foreach (['C:/Program Files/gs', 'C:/Program Files (x86)/gs'] as $root) {
            $matches = glob($root . '/gs*/bin/gswin*c.exe') ?: [];
            if ($matches) {
                natsort($matches);
                return $cached = str_replace('/', '\\', (string)end($matches));
            }
        }
        return $cached = '';
    }
    return $cached = fh_find_in_path(['gs']);
}

function fh_qpdf_path(): string
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }
    $configured = (string)fh_env('QPDF_PATH', '');
    if ($configured !== '') {
        return $cached = (is_file($configured) ? $configured : '');
    }
    return $cached = fh_find_in_path(DIRECTORY_SEPARATOR === '\\' ? ['qpdf.exe'] : ['qpdf']);
}

/**
 * Validate a PDF password before it is passed to Ghostscript on the command line.
 *
 * On Windows, escapeshellarg() silently replaces ", % and ! with spaces, so a
 * password containing them would encrypt/decrypt with a DIFFERENT password than
 * the user typed. Such passwords are refused with a clear message instead.
 * New passwords (protect) are limited to printable ASCII, which every PDF
 * reader handles identically for Ghostscript's standard security handler.
 *
 * Returns null when valid, otherwise a user-facing error message.
 */
function fh_pdf_password_error(string $password, bool $isNewPassword): ?string
{
    if ($password === '' || trim($password) === '') {
        return $isNewPassword ? 'Please enter a password.' : 'Please enter the PDF password.';
    }
    if (strlen($password) > 128) {
        return 'The password must be 128 characters or fewer.';
    }
    if (preg_match('/[\x00-\x1F\x7F]/', $password)) {
        return 'The password contains invalid control characters.';
    }
    if (DIRECTORY_SEPARATOR === '\\' && preg_match('/["%!]/', $password)) {
        return 'Passwords containing ", % or ! are not supported on this server.';
    }
    // Passwords reach Ghostscript through a private argument file (lib/process.php),
    // where quotes and backslashes have no portable escaping.
    if (preg_match('/["\\\\]/', $password)) {
        return 'Passwords containing " or \\ are not supported on this server.';
    }
    if ($isNewPassword && !preg_match('/^[\x20-\x7E]+$/', $password)) {
        return 'Please use letters, digits, spaces and common symbols (ASCII) for the password.';
    }
    if ($isNewPassword && strlen($password) < 4) {
        return 'The password must be at least 4 characters.';
    }
    return null;
}

/**
 * ConvertAPI endpoint URL. CONVERT_API_BASE_URL defaults to the real service;
 * it exists so the request/response handling can be tested against a local
 * mock. In production only https:// base URLs are accepted.
 */
function fh_convertapi_url(string $path): string
{
    $default = 'https://v2.convertapi.com';
    $base = rtrim((string)fh_env('CONVERT_API_BASE_URL', $default), '/');
    if (!preg_match('~^https?://~i', $base) || (fh_is_production() && stripos($base, 'https://') !== 0)) {
        $base = $default;
    }
    return $base . '/' . ltrim($path, '/');
}

/** ConvertAPI secret from configuration ('' when not set). Never log or return it. */
function fh_convertapi_secret(): string
{
    return trim((string)fh_env('CONVERT_API_SECRET', ''));
}

/** Whether the ConvertAPI tools can run (secret configured and cURL available). */
function fh_convertapi_configured(): bool
{
    return fh_convertapi_secret() !== '' && function_exists('curl_init');
}

/** Total time limit for one ConvertAPI request (CONVERT_API_TIMEOUT_SECONDS, default 60). */
function fh_convertapi_timeout(): int
{
    return max(5, fh_env_int('CONVERT_API_TIMEOUT_SECONDS', 60));
}
