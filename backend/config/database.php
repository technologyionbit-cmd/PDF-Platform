<?php
/**
 * Database entry point used by every API script (`require_once .../config/database.php`).
 *
 * Credentials are NOT stored here. Configure DB_HOST, DB_PORT, DB_NAME, DB_USER
 * and DB_PASSWORD in backend/.env (see backend/.env.example) or the real
 * environment. This file only exposes the shared $pdo connection.
 */

require_once __DIR__ . '/bootstrap.php';

try {
    $pdo = fh_db();
} catch (PDOException $e) {
    error_log('Database connection failed: ' . $e->getMessage());
    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, "Database connection failed: " . $e->getMessage() . "\n");
        exit(1);
    }
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
    }
    http_response_code(503);
    echo json_encode(['success' => false, 'message' => 'Service temporarily unavailable.']);
    exit;
}
