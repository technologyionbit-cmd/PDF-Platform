<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    $user = requireUser($pdo);
    
    respondJson(true, "User authenticated.", ["user" => $user], 200);
} catch (PDOException $e) {
    error_log("Session validation error: " . $e->getMessage());
    respondJson(false, "An error occurred during session validation.", null, 500);
}
