<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    // This will return 401 if not logged in, or 403 if not admin
    $admin = requireAdmin($pdo);
    
    // 1. Get user stats
    $stmtUsers = $pdo->query("SELECT 
        COUNT(*) as total_users,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) as admin_count,
        SUM(CASE WHEN role = 'user' THEN 1 ELSE 0 END) as regular_users_count
    FROM users");
    $userStats = $stmtUsers->fetch(PDO::FETCH_ASSOC);
    
    $usersCount = (int)$userStats['total_users'];
    $adminCount = (int)$userStats['admin_count'];
    $regularUsersCount = (int)$userStats['regular_users_count'];
    
    // 2. Get files stats
    $stmtFiles = $pdo->query("SELECT COUNT(*) as files_count FROM files");
    $filesCount = (int)$stmtFiles->fetchColumn();
    
    // 3. Get processing jobs stats
    $stmtJobs = $pdo->query("SELECT COUNT(*) as jobs_count FROM processing_jobs");
    $jobsCount = (int)$stmtJobs->fetchColumn();
    
    $stats = [
        "users_count" => $usersCount,
        "admin_count" => $adminCount,
        "regular_users_count" => $regularUsersCount,
        "files_count" => $filesCount,
        "processing_jobs_count" => $jobsCount
    ];
    
    respondJson(true, "Stats retrieved successfully.", ["stats" => $stats], 200);
} catch (PDOException $e) {
    error_log("Database error in admin_stats.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving stats.", null, 500);
}
