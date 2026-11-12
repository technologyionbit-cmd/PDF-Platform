<?php
/**
 * Content-Security-Policy violation reports (Task 4 Phase 4):
 *
 *   POST csp_report.php      body: application/csp-report (report-uri)
 *                            or application/reports+json (Reporting API)
 *
 * Public by necessity: browsers send reports without credentials the server
 * could check, so the endpoint trusts nothing in them. It never reads the
 * session, never echoes input, accepts at most 16 KB, is rate-limited per IP
 * and stores only a few short, sanitised fields (no query strings, no script
 * samples, no cookies) in <storage>/logs/csp.log. Always answers 204.
 */
require_once __DIR__ . '/../config/bootstrap.php';

const FH_CSP_REPORT_MAX_BYTES = 16384;
const FH_CSP_LOG_MAX_BYTES = 1048576;

fh_send_security_headers();
header('Content-Type: text/plain; charset=utf-8');

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($method !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit;
}
if (fh_endpoint_is_disabled('csp_report')) {
    http_response_code(204);
    exit;
}

/** Keep the origin and path of a URL; keywords such as "inline" or "eval" pass through. */
function fh_csp_clean_url($value): string
{
    $value = is_string($value) ? trim($value) : '';
    if ($value === '') {
        return '';
    }
    if (preg_match('/^[a-z][a-z0-9-]{0,30}$/i', $value)) {
        return strtolower($value);
    }
    $p = parse_url($value);
    if (!is_array($p) || empty($p['scheme'])) {
        return '(unparsable)';
    }
    $scheme = strtolower((string)$p['scheme']);
    if (!in_array($scheme, ['http', 'https', 'ws', 'wss'], true)) {
        return $scheme . ':';
    }
    $out = $scheme . '://' . ($p['host'] ?? '') . (isset($p['port']) ? ':' . $p['port'] : '') . ($p['path'] ?? '');
    // URL-safe characters only: nothing that could break out of a log line or an HTML report.
    return substr(preg_replace('~[^A-Za-z0-9._:/@%+=,;&()\[\]-]~', '', $out), 0, 200);
}

function fh_csp_clean_token($value, int $max = 120): string
{
    $value = is_scalar($value) ? (string)$value : '';
    return substr(preg_replace('/[^A-Za-z0-9_-]/', '', $value), 0, $max);
}

$length = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($length > FH_CSP_REPORT_MAX_BYTES) {
    http_response_code(204);
    exit;
}
$raw = (string)file_get_contents('php://input', false, null, 0, FH_CSP_REPORT_MAX_BYTES + 1);
if ($raw === '' || strlen($raw) > FH_CSP_REPORT_MAX_BYTES) {
    http_response_code(204);
    exit;
}

// Per-IP limit (fixed window). No database, or a database error: the report is dropped.
try {
    if (fh_rate_hit(fh_db(), 'csp_report_ip', fh_client_ip(), 60) > max(1, fh_env_int('CSP_REPORTS_PER_MINUTE', 60))) {
        http_response_code(204);
        exit;
    }
} catch (Throwable $e) {
    http_response_code(204);
    exit;
}

$decoded = json_decode($raw, true);
$reports = [];
if (is_array($decoded)) {
    if (isset($decoded['csp-report']) && is_array($decoded['csp-report'])) {
        $reports[] = $decoded['csp-report'];
    } elseif (array_is_list($decoded)) {
        foreach (array_slice($decoded, 0, 10) as $item) {
            if (is_array($item) && ($item['type'] ?? '') === 'csp-violation' && is_array($item['body'] ?? null)) {
                $reports[] = $item['body'];
            }
        }
    }
}

$lines = '';
foreach ($reports as $r) {
    $entry = [
        'time' => gmdate('Y-m-d\TH:i:s\Z'),
        'disposition' => fh_csp_clean_token($r['disposition'] ?? '', 10),
        'directive' => fh_csp_clean_token($r['effective-directive'] ?? $r['effectiveDirective'] ?? $r['violated-directive'] ?? '', 60),
        'blocked' => fh_csp_clean_url($r['blocked-uri'] ?? $r['blockedURL'] ?? ''),
        'document' => fh_csp_clean_url($r['document-uri'] ?? $r['documentURL'] ?? ''),
        'source' => fh_csp_clean_url($r['source-file'] ?? $r['sourceFile'] ?? ''),
        'line' => (int)($r['line-number'] ?? $r['lineNumber'] ?? 0),
        'column' => (int)($r['column-number'] ?? $r['columnNumber'] ?? 0),
    ];
    if ($entry['directive'] === '') {
        continue;
    }
    $lines .= json_encode($entry, JSON_UNESCAPED_SLASHES) . "\n";
}

if ($lines !== '') {
    try {
        $log = fh_storage_dir('logs') . '/csp.log';
        if (is_file($log) && filesize($log) > FH_CSP_LOG_MAX_BYTES) {
            @rename($log, $log . '.1'); // keep one previous file
        }
        file_put_contents($log, $lines, FILE_APPEND | LOCK_EX);
    } catch (Throwable $e) {
        error_log('[fileaholic] csp report not stored: ' . $e->getMessage());
    }
}

http_response_code(204);
