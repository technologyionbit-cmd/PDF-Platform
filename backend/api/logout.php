<?php
require_once __DIR__ . "/../config/database.php";
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

try {
    fh_end_session($pdo);
    respondJson(true, "Logged out successfully.", null, 200);
} catch (PDOException $e) {
    error_log("Logout error: " . $e->getMessage());
    fh_clear_session_cookie();
    respondJson(false, "An error occurred during logout.", null, 500);
}
