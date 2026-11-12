<?php
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

require_once __DIR__ . "/../config/database.php";

try {
    // Authenticate and get current admin details
    $admin = requireAdmin($pdo);

    // Pagination
    $page = isset($_GET['page']) && is_string($_GET['page']) && preg_match('/^\d{1,9}$/', $_GET['page']) ? (int)$_GET['page'] : 1;
    if ($page < 1) $page = 1;
    $page = min($page, 1000000); // bounded offset, as in lib/listing.php

    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 10;
    if ($limit < 1) $limit = 10;
    if ($limit > 100) $limit = 100;

    $offset = ($page - 1) * $limit;

    // Filtering
    $action = isset($_GET['action']) ? trim($_GET['action']) : '';
    $admin_id = isset($_GET['admin_id']) ? (int)$_GET['admin_id'] : null;
    $target_user_id = isset($_GET['target_user_id']) ? (int)$_GET['target_user_id'] : null;

    $whereClauses = [];
    $params = [];

    if ($action !== '') {
        $whereClauses[] = "l.action = ?";
        $params[] = $action;
    }
    if ($admin_id !== null && $admin_id > 0) {
        $whereClauses[] = "l.admin_id = ?";
        $params[] = $admin_id;
    }
    if ($target_user_id !== null && $target_user_id > 0) {
        $whereClauses[] = "l.target_user_id = ?";
        $params[] = $target_user_id;
    }

    $whereSql = "";
    if (count($whereClauses) > 0) {
        $whereSql = "WHERE " . implode(" AND ", $whereClauses);
    }

    // Count total rows for pagination
    $countStmt = $pdo->prepare("SELECT COUNT(*) FROM admin_audit_logs l $whereSql");
    $countStmt->execute($params);
    $total = $countStmt->fetchColumn();
    $totalPages = ceil($total / $limit);

    // Fetch logs with JOINs
    $sql = "
        SELECT 
            l.id, 
            l.action, 
            l.details, 
            l.created_at,
            a.name AS admin_name,
            a.email AS admin_email,
            t.name AS target_user_name,
            t.email AS target_user_email
        FROM admin_audit_logs l
        LEFT JOIN users a ON l.admin_id = a.id
        LEFT JOIN users t ON l.target_user_id = t.id
        $whereSql
        ORDER BY l.created_at DESC
        LIMIT $limit OFFSET $offset
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $logs = $stmt->fetchAll();

    $response = [
        "success" => true,
        "logs" => $logs,
        "pagination" => [
            "page" => $page,
            "limit" => $limit,
            "total" => (int)$total,
            "total_pages" => (int)$totalPages
        ]
    ];

    echo json_encode($response);
} catch (PDOException $e) {
    error_log("Database error in admin_audit_logs.php: " . $e->getMessage());
    respondJson(false, "A database error occurred.", null, 500);
}
