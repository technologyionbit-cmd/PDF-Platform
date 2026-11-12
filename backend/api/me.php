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
    // T5-08: an e-mail change set by an administrator that still awaits confirmation.
    $public = fh_public_user($user) + ["pending_email" => fh_pending_email($pdo, (int)$user["id"])["email"] ?? null];
    respondJson(true, "User authenticated.", ["user" => $public], 200);
} catch (PDOException $e) {
    error_log("Session validation error: " . $e->getMessage());
    respondJson(false, "An error occurred during session validation.", null, 500);
}
