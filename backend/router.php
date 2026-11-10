<?php
/**
 * Router for PHP's built-in development server, mirroring backend/.htaccess:
 *
 *   php -S 127.0.0.1:8000 -t backend backend/router.php
 *
 * Only /api/<name>.php is executed; every other path returns 404, so config,
 * storage, uploads, vendor and .env are never exposed. Development use only.
 */
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
if (preg_match('#^/api/([A-Za-z0-9_]+)\.php$#', $path, $m) && is_file(__DIR__ . '/api/' . $m[1] . '.php')) {
    $_SERVER['SCRIPT_NAME'] = $path;
    $_SERVER['SCRIPT_FILENAME'] = __DIR__ . '/api/' . $m[1] . '.php';
    chdir(__DIR__ . '/api');
    require __DIR__ . '/api/' . $m[1] . '.php';
    return true;
}
http_response_code(404);
header('Content-Type: text/plain');
echo "Not found\n";
return true;
