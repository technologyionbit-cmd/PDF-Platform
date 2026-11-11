<?php
/**
 * Stored results of the logged-in user ("My Files").
 *
 * Paged (the SPA, Task 4 Phase 3):
 *   GET my_files.php?page=1&per_page=20[&q=name][&type=PDF][&sort=newest|oldest|name|size]
 *   -> { files, storage, page, per_page, total, total_pages, has_more,
 *        total_all, types: ["DOCX","PDF",...], expiring_soon }
 *   total = files matching q/type; total_all = every listed file; types and expiring_soon cover
 *   every listed file (not only this page). Type labels match fileTypeLabel() in the frontend.
 *
 * Legacy (no page / per_page): { files, storage, has_more }, newest 500 files (lib/listing.php).
 * Expired results are never listed.
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/auth_middleware.php';
setCorsHeaders();

if ($_SERVER["REQUEST_METHOD"] !== "GET") {
    respondJson(false, "Only GET requests are allowed.", null, 405);
}

$user = requireUser($pdo);
$paging = fh_list_paging();
$sort = fh_list_choice('sort', ['newest', 'oldest', 'name', 'size'], 'newest');
$q = fh_list_query();
$type = isset($_GET['type']) && is_string($_GET['type']) && $_GET['type'] !== '' && $_GET['type'] !== 'all' ? strtoupper(substr($_GET['type'], 0, 16)) : '';
if ($type !== '' && !preg_match('/^[A-Z0-9]{1,16}$/', $type)) {
    fh_api_error('invalid_request', [], 400, 'Invalid input. "type" is not supported.');
}

try {
    $hasExpiry = fh_schema_has($pdo, 'files', 'expires_at');
    $typeSql = fh_file_type_sql('mime_type', 'original_name');
    // Every listed (= not expired) file of the user.
    $base = 'user_id = ?' . ($hasExpiry ? ' AND (expires_at IS NULL OR expires_at > NOW())' : '');
    $baseArgs = [(int)$user['id']];

    $where = $base;
    $args = $baseArgs;
    if ($q !== '') {
        $where .= ' AND original_name LIKE ?';
        $args[] = fh_like_contains($q);
    }
    if ($type !== '') {
        $where .= " AND {$typeSql} = ?";
        $args[] = $type;
    }
    $order = [
        'newest' => 'created_at DESC, id DESC',
        'oldest' => 'created_at ASC, id ASC',
        'name' => 'original_name ASC, id ASC',
        'size' => 'file_size DESC, id DESC',
    ][$sort];
    $expires = $hasExpiry ? 'expires_at' : 'NULL AS expires_at';
    $stmt = $pdo->prepare("SELECT id, original_name, stored_name, mime_type, file_size, created_at, {$expires}
        FROM files WHERE {$where} ORDER BY {$order} LIMIT {$paging['limit']} OFFSET {$paging['offset']}");
    $stmt->execute($args);
    $files = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $fetched = count($files);
    $files = array_slice($files, 0, $paging['paged'] ? $paging['per_page'] : FH_LEGACY_LIST_LIMIT);

    foreach ($files as &$file) {
        $file['download_url'] = fh_download_url((string)$file['stored_name']);
        $file['kept'] = $file['expires_at'] === null;
    }
    unset($file);

    $storage = [
        'used_bytes' => fh_user_storage_used($pdo, (int)$user['id']),
        'quota_bytes' => fh_quota_bytes(),
        'output_retention_days' => fh_output_retention_days(),
        'expiry_supported' => $hasExpiry,
    ];
    if (!$paging['paged']) {
        respondJson(true, "Files retrieved successfully.", ["files" => $files, "storage" => $storage] + fh_list_meta($paging, 0, $fetched), 200);
    }

    $count = $pdo->prepare("SELECT COUNT(*) FROM files WHERE {$where}");
    $count->execute($args);
    $total = (int)$count->fetchColumn();
    $summary = $pdo->prepare("SELECT COUNT(*) AS n, "
        . ($hasExpiry ? "SUM(expires_at IS NOT NULL AND expires_at < NOW() + INTERVAL 1 DAY)" : '0')
        . " AS soon FROM files WHERE {$base}");
    $summary->execute($baseArgs);
    $sum = $summary->fetch(PDO::FETCH_ASSOC) ?: ['n' => 0, 'soon' => 0];
    $types = $pdo->prepare("SELECT DISTINCT {$typeSql} AS label FROM files WHERE {$base} ORDER BY label");
    $types->execute($baseArgs);

    respondJson(true, "Files retrieved successfully.", [
        "files" => $files,
        "storage" => $storage,
        "total_all" => (int)$sum['n'],
        "types" => array_map('strval', $types->fetchAll(PDO::FETCH_COLUMN)),
        "expiring_soon" => (int)$sum['soon'],
    ] + fh_list_meta($paging, $total, $fetched), 200);
} catch (PDOException $e) {
    error_log("Database error in my_files.php: " . $e->getMessage());
    respondJson(false, "An error occurred while retrieving files.", null, 500);
}
