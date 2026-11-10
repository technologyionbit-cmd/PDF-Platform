<?php
/**
 * Storage and database housekeeping. Schedule every 15-60 minutes (cron / Task Scheduler):
 *
 *   php backend/bin/cleanup.php            delete stale temp files, expired sessions/codes
 *   php backend/bin/cleanup.php --dry-run  report only
 *
 * Registered user files are kept unless FILE_RETENTION_DAYS > 0.
 * The legacy backend/uploads directory is never touched.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/bootstrap.php';

$dryRun = in_array('--dry-run', array_slice($argv, 1), true);
$pdo = fh_db();

$stats = fh_cleanup_storage($pdo, $dryRun);
$sessions = $pdo->query('SELECT COUNT(*) FROM user_sessions WHERE expires_at < NOW()')->fetchColumn();
$resets = $pdo->query('SELECT COUNT(*) FROM password_resets WHERE expires_at < (NOW() - INTERVAL 1 DAY)')->fetchColumn();
$limits = $pdo->query('SELECT COUNT(*) FROM rate_limits WHERE window_start < ' . (time() - 86400))->fetchColumn();

if (!$dryRun) {
    $pdo->exec('DELETE FROM user_sessions WHERE expires_at < NOW()');
    $pdo->exec('DELETE FROM password_resets WHERE expires_at < (NOW() - INTERVAL 1 DAY)');
    $pdo->exec('DELETE FROM rate_limits WHERE window_start < ' . (time() - 86400));
}

printf(
    "%stemp files: %d, intermediate files: %d, expired outputs: %d, expired sessions: %d, old reset codes: %d, old rate-limit rows: %d\n",
    $dryRun ? '[dry-run] ' : '',
    $stats['tmp'],
    $stats['intermediate'],
    $stats['expired_outputs'],
    $sessions,
    $resets,
    $limits
);
