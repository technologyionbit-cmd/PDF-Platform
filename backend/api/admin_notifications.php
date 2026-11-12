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

    $page = isset($_GET['page']) ? max(1, (int)$_GET['page']) : 1;
    $page = min($page, 1000000); // bounded offset, as in lib/listing.php
    $limit = isset($_GET['limit']) ? max(1, min(100, (int)$_GET['limit'])) : 20;
    $offset = ($page - 1) * $limit;

    $type = isset($_GET['type']) ? trim($_GET['type']) : '';
    $filter_user_id = isset($_GET['user_id']) && $_GET['user_id'] !== '' ? (int)$_GET['user_id'] : null;

    $whereClauses = [];
    $params = [];

    if ($type !== '') {
        $whereClauses[] = "n.type = :type";
        $params[':type'] = $type;
    }

    if ($filter_user_id !== null) {
        $whereClauses[] = "n.user_id = :filter_user_id";
        $params[':filter_user_id'] = $filter_user_id;
    }

    $whereSql = "";
    if (count($whereClauses) > 0) {
        $whereSql = "WHERE " . implode(" AND ", $whereClauses);
    }

    // Get total count
    $countSql = "SELECT COUNT(*) FROM notifications n $whereSql";
    $countStmt = $pdo->prepare($countSql);
    $countStmt->execute($params);
    $total = $countStmt->fetchColumn();

    $total_pages = $total > 0 ? ceil($total / $limit) : 1;

    // Get records with user info
    $sql = "
        SELECT 
            n.id, 
            n.user_id, 
            u.name AS user_name, 
            u.email AS user_email, 
            n.title, 
            n.message, 
            n.type, 
            n.is_read, 
            n.created_at
        FROM notifications n
        LEFT JOIN users u ON n.user_id = u.id
        $whereSql
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT :limit OFFSET :offset
    ";

    $stmt = $pdo->prepare($sql);
    
    // Bind dynamic params
    foreach ($params as $key => $val) {
        $stmt->bindValue($key, $val);
    }
    
    // Bind pagination
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    
    $stmt->execute();
    $notifications = $stmt->fetchAll(PDO::FETCH_ASSOC);

    respondJson(true, "Admin notifications retrieved.", [
        "notifications" => $notifications,
        "pagination" => [
            "page" => $page,
            "limit" => $limit,
            "total" => $total,
            "total_pages" => $total_pages
        ]
    ], 200);

} catch (PDOException $e) {
    error_log("Admin notifications error: " . $e->getMessage());
    respondJson(false, "An error occurred retrieving notifications.", null, 500);
}
