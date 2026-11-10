<?php
/**
 * Storage and database housekeeping. Schedule every 15-60 minutes (cron / Task Scheduler):
 *
 *   php backend/bin/cleanup.php            delete stale temp files, expired sessions/codes
 *   php backend/bin/cleanup.php --dry-run  report only
 *   php backend/bin/cleanup.php --fail-stale-jobs   also close jobs stuck in "processing" > 1 h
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
// Opt-in: jobs left in "processing" by older versions (before the shutdown guard in
// processing_helper.php) are closed as failed when older than 1 hour.
$failStaleJobs = in_array('--fail-stale-jobs', array_slice($argv, 1), true);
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

if ($failStaleJobs) {
    $stale = $pdo->query("SELECT COUNT(*) FROM processing_jobs WHERE status IN ('pending','processing') AND created_at < (NOW() - INTERVAL 1 HOUR)")->fetchColumn();
    if (!$dryRun) {
        $pdo->exec("UPDATE processing_jobs SET status = 'failed', error_message = 'Processing did not complete.', completed_at = NOW()
            WHERE status IN ('pending','processing') AND created_at < (NOW() - INTERVAL 1 HOUR)");
    }
    printf("%sstale processing jobs closed as failed: %d\n", $dryRun ? '[dry-run] ' : '', $stale);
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
