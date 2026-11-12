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
    $user = requireAdmin($pdo);
    
    $page = isset($_GET['page']) ? (int)$_GET['page'] : 1;
    if ($page < 1) $page = 1;
    $page = min($page, 1000000); // bounded offset, as in lib/listing.php
    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 10;
    if ($limit < 1) $limit = 10;
    if ($limit > 100) $limit = 100;
    $offset = ($page - 1) * $limit;
    
    $search = isset($_GET['search']) ? trim($_GET['search']) : '';
    
    $whereClause = "";
    $countParams = [];
    
    if ($search !== '') {
        $whereClause = "WHERE name LIKE :search OR email LIKE :search";
        $countParams[':search'] = "%$search%";
    }
    
    $countStmt = $pdo->prepare("SELECT COUNT(*) FROM users $whereClause");
    $countStmt->execute($countParams);
    $total = (int)$countStmt->fetchColumn();
    $total_pages = ceil($total / $limit);
    if ($total_pages == 0) $total_pages = 1;
    
    $extra = fh_account_columns_ready($pdo) ? ", pending_email, deleted_at" : ", NULL AS pending_email, NULL AS deleted_at";
    $sql = "SELECT id, name, email, role, created_at, is_active{$extra} FROM users $whereClause ORDER BY created_at DESC LIMIT :limit OFFSET :offset";
    $stmt = $pdo->prepare($sql);
    
    if ($search !== '') {
        $stmt->bindValue(':search', "%$search%", PDO::PARAM_STR);
    }
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    
    $stmt->execute();
    $users = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    $pagination = [
        "page" => $page,
        "limit" => $limit,
        "total" => $total,
        "total_pages" => $total_pages
    ];
    
    respondJson(true, "Users retrieved successfully.", ["users" => $users, "pagination" => $pagination], 200);
} catch (PDOException $e) {
    error_log("Database error in admin_users.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving users.", null, 500);
}
