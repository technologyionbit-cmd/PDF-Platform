<?php
/**
 * Account preferences of the logged-in user (Task 4 Phase 2).
 *
 *   GET  user_preferences.php                         -> { preferences: { language: "fr" | null } }
 *   POST user_preferences.php  JSON { "language": "ar" } -> saves it, same response shape
 *
 * Only en, ar, fr and es are accepted (400 language_invalid otherwise). The
 * response reports what is stored in the database, never what was merely sent.
 * Same session, Origin (CSRF) and rate-limit protections as every other endpoint.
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

if ($method === 'GET') {
    respondJson(true, 'Preferences loaded.', ['preferences' => ['language' => fh_user_language($pdo, $userId)]], 200);
}

fh_rate_limit($pdo, 'prefs_user', (string)$userId, fh_env_int('PREFERENCES_MAX_PER_HOUR', 120), 3600);

$data = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($data) || !array_key_exists('language', $data)) {
    fh_api_error('invalid_request', [], 400, 'Invalid input. "language" is required.');
}
$language = fh_valid_language($data['language']);
if ($language === null) {
    fh_api_error('language_invalid');
}
if (!fh_language_column_exists($pdo)) {
    fh_api_error('server_misconfigured', [], 503, 'Language preferences are not set up on this server (run bin/migrate.php).');
}
if (!fh_set_user_language($pdo, $userId, $language) || fh_user_language($pdo, $userId) !== $language) {
    fh_api_error('preference_not_saved');
}

respondJson(true, 'Preferences saved.', ['preferences' => ['language' => $language]], 200);
