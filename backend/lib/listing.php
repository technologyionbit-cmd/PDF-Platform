<?php
/**
 * Paged lists for history.php and my_files.php (Task 4 Phase 3).
 *
 * Paged mode (the SPA): ?page=N[&per_page=M] -> rows of that page plus page, per_page,
 * total, total_pages and has_more. per_page defaults to 20, maximum 100.
 *
 * Legacy mode (no "page" and no "per_page"): the response keeps its earlier shape, limited
 * to the newest FH_LEGACY_LIST_LIMIT rows, plus has_more=true when rows were left out.
 * No request is ever unbounded.
 *
 * Ordering is always stable: created_at DESC, id DESC (ties broken by id), so pages never
 * repeat or skip a row while the data is unchanged.
 */

const FH_LEGACY_LIST_LIMIT = 500;
const FH_LIST_DEFAULT_PER_PAGE = 20;
const FH_LIST_MAX_PER_PAGE = 100;

/**
 * @return array{paged:bool,page:int,per_page:int,offset:int,limit:int}
 * limit = rows to fetch (one more than shown, to detect has_more).
 */
function fh_list_paging(): array
{
    $hasPage = isset($_GET['page']) && $_GET['page'] !== '';
    $hasPer = isset($_GET['per_page']) && $_GET['per_page'] !== '';
    if (!$hasPage && !$hasPer) {
        return ['paged' => false, 'page' => 1, 'per_page' => FH_LEGACY_LIST_LIMIT, 'offset' => 0, 'limit' => FH_LEGACY_LIST_LIMIT + 1];
    }
    $page = $hasPage ? fh_list_int($_GET['page'], 'page') : 1;
    $per = $hasPer ? fh_list_int($_GET['per_page'], 'per_page') : FH_LIST_DEFAULT_PER_PAGE;
    $per = min(FH_LIST_MAX_PER_PAGE, $per);
    // Bound the offset so a huge page number cannot make the database scan without limit.
    $page = min($page, 1000000);
    return ['paged' => true, 'page' => $page, 'per_page' => $per, 'offset' => ($page - 1) * $per, 'limit' => $per + 1];
}

/** Positive integer query parameter, or 400 invalid_request. */
function fh_list_int($value, string $name): int
{
    if (!is_string($value) || !preg_match('/^[1-9][0-9]{0,8}$/', $value)) {
        fh_api_error('invalid_request', [], 400, 'Invalid input. "' . $name . '" must be a positive integer.');
    }
    return (int)$value;
}

/** Trimmed search text (max 100 characters) or ''. */
function fh_list_query(string $name = 'q'): string
{
    $q = isset($_GET[$name]) && is_string($_GET[$name]) ? trim($_GET[$name]) : '';
    return mb_substr($q, 0, 100);
}

/** Value from an allow-list, the default when absent, 400 invalid_request when not allowed. */
function fh_list_choice(string $name, array $allowed, string $default): string
{
    $v = isset($_GET[$name]) && is_string($_GET[$name]) && $_GET[$name] !== '' ? $_GET[$name] : $default;
    if (!in_array($v, $allowed, true)) {
        fh_api_error('invalid_request', [], 400, 'Invalid input. "' . $name . '" is not supported.');
    }
    return $v;
}

/** LIKE pattern matching $q anywhere, with %, _ and \ escaped. */
function fh_like_contains(string $q): string
{
    return '%' . addcslashes($q, '\\%_') . '%';
}

/**
 * SQL expression giving the file type label, identical to fileTypeLabel() in
 * frontend/src/utils/format.js (MIME type first, then the file extension, else FILE).
 */
function fh_file_type_sql(string $mime = 'mime_type', string $name = 'original_name'): string
{
    $map = [
        'application/pdf' => 'PDF', 'application/zip' => 'ZIP', 'application/x-zip-compressed' => 'ZIP',
        'text/plain' => 'TXT', 'image/jpeg' => 'JPG', 'image/png' => 'PNG',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'DOCX',
        'application/msword' => 'DOC',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'XLSX',
        'application/vnd.ms-excel' => 'XLS',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'PPTX',
    ];
    $base = "LOWER(TRIM(SUBSTRING_INDEX(COALESCE({$mime}, ''), ';', 1)))";
    $when = '';
    foreach ($map as $m => $label) {
        $when .= " WHEN '{$m}' THEN '{$label}'";
    }
    $ext = "LOWER(SUBSTRING_INDEX({$name}, '.', -1))";
    return "(CASE {$base}{$when} ELSE (CASE WHEN {$name} REGEXP '\\\\.[A-Za-z0-9]+$' THEN (CASE WHEN {$ext} = 'jpeg' THEN 'JPG' ELSE UPPER({$ext}) END) ELSE 'FILE' END) END)";
}

/** Paging fields for a response. */
function fh_list_meta(array $paging, int $total, int $fetched): array
{
    $hasMore = $fetched > ($paging['paged'] ? $paging['per_page'] : FH_LEGACY_LIST_LIMIT);
    if (!$paging['paged']) {
        return ['has_more' => $hasMore, 'limit' => FH_LEGACY_LIST_LIMIT];
    }
    return [
        'page' => $paging['page'],
        'per_page' => $paging['per_page'],
        'total' => $total,
        'total_pages' => max(1, (int)ceil($total / $paging['per_page'])),
        'has_more' => $hasMore,
    ];
}
