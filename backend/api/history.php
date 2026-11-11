<?php
/**
 * Processing history of the logged-in user.
 *
 * Paged (the SPA, Task 4 Phase 3):
 *   GET history.php?page=1&per_page=20[&status=completed|failed|processing][&q=text][&tools=slug,slug][&sort=newest|oldest]
 *   -> { jobs, page, per_page, total, total_pages, has_more, counts: {all, completed, failed, processing} }
 *   q matches the file name / operation label and the English tool name or slug; tools adds
 *   jobs of those tools (the SPA sends the tools whose TRANSLATED name matches the search).
 *   total = rows matching every filter; counts = per status for the same search (status ignored).
 *
 * Legacy (no page / per_page): { jobs, has_more }, newest 500 jobs (see lib/listing.php).
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    respondJson(false, 'Only GET requests are allowed.', null, 405);
}

$user = requireUser($pdo);
$paging = fh_list_paging();
$status = fh_list_choice('status', ['all', 'completed', 'failed', 'processing', 'pending'], 'all');
$sort = fh_list_choice('sort', ['newest', 'oldest'], 'newest');
$q = fh_list_query();
$tools = [];
if (isset($_GET['tools']) && is_string($_GET['tools']) && $_GET['tools'] !== '') {
    foreach (array_slice(explode(',', $_GET['tools']), 0, 60) as $slug) {
        $slug = trim($slug);
        if ($slug !== '' && preg_match('/^[a-z0-9_-]{1,64}$/', $slug)) {
            $tools[] = $slug;
        }
    }
}

try {
    // Search condition (shared by the rows, the total and the per-status counts).
    $where = 'pj.user_id = ?';
    $args = [(int)$user['id']];
    if ($q !== '' || $tools) {
        $or = [];
        if ($q !== '') {
            $like = fh_like_contains($q);
            $or[] = "pj.operation_type LIKE ? OR t.name LIKE ? OR t.slug LIKE ?";
            array_push($args, $like, $like, $like);
        }
        if ($tools) {
            $or[] = 't.slug IN (' . implode(',', array_fill(0, count($tools), '?')) . ')';
            array_push($args, ...$tools);
        }
        $where .= ' AND (' . implode(' OR ', $or) . ')';
    }
    $from = 'FROM processing_jobs pj JOIN tools t ON pj.tool_id = t.id';

    $rowsWhere = $where;
    $rowsArgs = $args;
    if ($status !== 'all') {
        $rowsWhere .= ' AND pj.status = ?';
        $rowsArgs[] = $status;
    }
    $dir = $sort === 'oldest' ? 'ASC' : 'DESC';
    $stmt = $pdo->prepare("
        SELECT pj.id AS job_id, pj.status, pj.operation_type, pj.error_message, pj.started_at,
               pj.completed_at, pj.created_at, t.name AS tool_name, t.slug AS tool_slug
        {$from}
        WHERE {$rowsWhere}
        ORDER BY pj.created_at {$dir}, pj.id {$dir}
        LIMIT {$paging['limit']} OFFSET {$paging['offset']}
    ");
    $stmt->execute($rowsArgs);
    $jobs = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $fetched = count($jobs);
    $jobs = array_slice($jobs, 0, $paging['paged'] ? $paging['per_page'] : FH_LEGACY_LIST_LIMIT);

    if (!$paging['paged']) {
        respondJson(true, 'History retrieved successfully.', ['jobs' => $jobs] + fh_list_meta($paging, 0, $fetched), 200);
    }

    // Per-status counts for the same search (all statuses; the status filter is not applied).
    $counts = ['all' => 0, 'completed' => 0, 'failed' => 0, 'processing' => 0];
    $cs = $pdo->prepare("SELECT pj.status, COUNT(*) AS n {$from} WHERE {$where} GROUP BY pj.status");
    $cs->execute($args);
    foreach ($cs->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $counts['all'] += (int)$row['n'];
        $counts[(string)$row['status']] = ($counts[(string)$row['status']] ?? 0) + (int)$row['n'];
    }
    $total = $status === 'all' ? $counts['all'] : (int)($counts[$status] ?? 0);

    respondJson(true, 'History retrieved successfully.', ['jobs' => $jobs, 'counts' => $counts] + fh_list_meta($paging, $total, $fetched), 200);
} catch (PDOException $e) {
    error_log('Database error in history.php: ' . $e->getMessage());
    respondJson(false, 'An error occurred while fetching history.', null, 500);
}
