<?php
/**
 * Notifications of the logged-in user (Task 6, T5-03).
 *
 *   GET  notifications.php                         newest 50 (legacy shape) + unread_count, has_more
 *   GET  notifications.php?page=N[&per_page=M][&filter=unread|success|error|warning|info]
 *                                                  one page + page, per_page, total, total_pages,
 *                                                  has_more, unread_count
 *   POST notifications.php  JSON { "action": "read",   "id": 12 }   mark one read
 *                                { "action": "unread", "id": 12 }   mark one unread
 *                                { "action": "read_all" }           mark every notification read
 *                           -> { unread_count }
 *
 * unread_count is always counted over ALL of the user's notifications (not just the rows
 * returned). Rows are ordered newest first (created_at DESC, id DESC), so pages are stable.
 */
ini_set('display_errors', 0);
require_once __DIR__ . "/auth_middleware.php";
setCorsHeaders();
require_once __DIR__ . "/../config/database.php";

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'POST') {
    respondJson(false, "Only GET and POST requests are allowed.", null, 405);
}

const FH_NOTIFICATIONS_LEGACY_LIMIT = 50;

function fh_unread_count(PDO $pdo, int $userId): int
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
    $stmt->execute([$userId]);
    return (int)$stmt->fetchColumn();
}

try {
    $user = requireUser($pdo);
    $userId = (int)$user['id'];

    if ($method === 'POST') {
        $data = json_decode((string)file_get_contents('php://input'), true);
        $action = is_array($data) && is_string($data['action'] ?? null) ? $data['action'] : '';
        if ($action === 'read_all') {
            $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')->execute([$userId]);
        } elseif ($action === 'read' || $action === 'unread') {
            $id = $data['id'] ?? null;
            if (!is_int($id) && !(is_string($id) && ctype_digit($id))) {
                fh_api_error('invalid_request', [], 400, 'Invalid input. "id" must be a notification ID.');
            }
            $stmt = $pdo->prepare('UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?');
            $stmt->execute([$action === 'read' ? 1 : 0, (int)$id, $userId]);
            if ($stmt->rowCount() === 0) {
                // Unchanged rows also report 0: tell "already in that state" from "not yours".
                $own = $pdo->prepare('SELECT 1 FROM notifications WHERE id = ? AND user_id = ?');
                $own->execute([(int)$id, $userId]);
                if (!$own->fetchColumn()) {
                    respondJson(false, "Not found.", null, 404);
                }
            }
        } else {
            fh_api_error('invalid_request', [], 400, 'Invalid input. "action" must be read, unread or read_all.');
        }
        respondJson(true, "Notifications updated.", ["unread_count" => fh_unread_count($pdo, $userId)], 200);
    }

    $hasPage = (isset($_GET['page']) && $_GET['page'] !== '') || (isset($_GET['per_page']) && $_GET['per_page'] !== '');
    $filter = fh_list_choice('filter', ['all', 'unread', 'success', 'error', 'warning', 'info'], 'all');
    $where = 'user_id = :user_id';
    if ($filter === 'unread') {
        $where .= ' AND is_read = 0';
    } elseif ($filter !== 'all') {
        $where .= ' AND type = :type';
    }

    if ($hasPage) {
        $paging = fh_list_paging();
        $limit = $paging['limit'];
        $offset = $paging['offset'];
    } else {
        $paging = null;
        $limit = FH_NOTIFICATIONS_LEGACY_LIMIT + 1;
        $offset = 0;
    }

    $stmt = $pdo->prepare("
        SELECT id, title, message, type, is_read, created_at
        FROM notifications
        WHERE {$where}
        ORDER BY created_at DESC, id DESC
        LIMIT :limit OFFSET :offset
    ");
    $stmt->bindValue(':user_id', $userId, PDO::PARAM_INT);
    if (str_contains($where, ':type')) {
        $stmt->bindValue(':type', $filter, PDO::PARAM_STR);
    }
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $stmt->execute();
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $fetched = count($rows);
    $shown = $paging ? $paging['per_page'] : FH_NOTIFICATIONS_LEGACY_LIMIT;
    $rows = array_slice($rows, 0, $shown);
    foreach ($rows as &$row) {
        $row['id'] = (int)$row['id'];
        $row['is_read'] = (int)$row['is_read'];
    }
    unset($row);

    $unread = fh_unread_count($pdo, $userId);
    if ($paging) {
        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM notifications WHERE {$where}");
        $countStmt->execute([':user_id' => $userId] + (str_contains($where, ':type') ? [':type' => $filter] : []));
        $total = (int)$countStmt->fetchColumn();
        $meta = fh_list_meta($paging, $total, $fetched);
    } else {
        $meta = ['has_more' => $fetched > FH_NOTIFICATIONS_LEGACY_LIMIT, 'limit' => FH_NOTIFICATIONS_LEGACY_LIMIT];
    }

    respondJson(true, "Notifications retrieved.", ["notifications" => $rows, "unread_count" => $unread] + $meta, 200);
} catch (PDOException $e) {
    error_log("Notifications error: " . $e->getMessage());
    respondJson(false, "An error occurred retrieving notifications.", null, 500);
}
