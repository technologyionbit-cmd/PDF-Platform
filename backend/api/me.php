<?php
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

try {
    $user = requireUser($pdo);
    $user['preferred_language'] = fh_user_language($pdo, (int)$user['id']);
    respondJson(true, "User authenticated.", ["user" => fh_public_user($user)], 200);
} catch (PDOException $e) {
    error_log("Session validation error: " . $e->getMessage());
    respondJson(false, "An error occurred during session validation.", null, 500);
}
