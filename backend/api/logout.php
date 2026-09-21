<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    respondJson(false, "Only POST requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

$token = getBearerToken();
if (!$token) {
    respondJson(false, "No session token provided.", null, 400);
}

try {
    $stmt = $pdo->prepare("DELETE FROM user_sessions WHERE session_token = :token");
    $stmt->execute([':token' => $token]);
    
    respondJson(true, "Logged out successfully.", null, 200);
} catch (PDOException $e) {
    error_log("Logout error: " . $e->getMessage());
    respondJson(false, "An error occurred during logout.", null, 500);
}
