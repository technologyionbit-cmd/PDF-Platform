<?php
/**
 * Public server capabilities (Task 4):
 *
 *   GET capabilities.php
 *
 * Tells the frontend which external engines are usable and which limits apply,
 * so tools that need configuration are marked before anyone uploads a file.
 * Contains only booleans and numbers: never paths, versions, hostnames or keys.
 */
require_once __DIR__ . '/../config/bootstrap.php';
setCorsHeaders();

if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true)) {
    respondJson(false, 'Only GET requests are allowed.', null, 405);
}

header_remove('Cache-Control');
header('Cache-Control: no-cache');
respondJson(true, 'Capabilities retrieved.', ['capabilities' => fh_capabilities()], 200);
