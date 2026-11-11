<?php
/**
 * Storage and database housekeeping. Schedule every 15-60 minutes (cron / Task Scheduler):
 *
 *   php backend/bin/cleanup.php            apply the retention rules below
 *   php backend/bin/cleanup.php --dry-run  report only, change nothing
 *
 * Rules (all configurable, see lib/limits.php):
 *   - temporary and intermediate files older than TEMP_FILE_TTL_MINUTES (default 24 h),
 *     including partial outputs of failed or interrupted jobs (files not registered to a user)
 *   - output files whose expiry date has passed (FILE_RETENTION_DAYS, default 7 days;
 *     files a user chose to keep, and files created before Task 4, never expire)
 *   - jobs stuck in "processing" longer than STALE_JOB_MINUTES (default 15) are closed as failed
 *   - expired sessions, old reset codes, old rate-limit rows, rejections older than 30 days
 *
 * --fail-stale-jobs is still accepted (stale jobs are now always closed).
 * The legacy backend/uploads directory is never touched.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/bootstrap.php';

$dryRun = in_array('--dry-run', array_slice($argv, 1), true);
$pdo = fh_db();

$staleJobs = fh_close_stale_jobs($pdo, $dryRun);
$stats = fh_cleanup_storage($pdo, $dryRun);
$sessions = $pdo->query('SELECT COUNT(*) FROM user_sessions WHERE expires_at < NOW()')->fetchColumn();
$resets = $pdo->query('SELECT COUNT(*) FROM password_resets WHERE expires_at < (NOW() - INTERVAL 1 DAY)')->fetchColumn();
$limits = $pdo->query('SELECT COUNT(*) FROM rate_limits WHERE window_start < ' . (time() - 86400))->fetchColumn();
$rejections = fh_schema_has($pdo, 'processing_rejections')
    ? $pdo->query('SELECT COUNT(*) FROM processing_rejections WHERE created_at < (NOW() - INTERVAL 30 DAY)')->fetchColumn()
    : 0;

if (!$dryRun) {
    $pdo->exec('DELETE FROM user_sessions WHERE expires_at < NOW()');
    $pdo->exec('DELETE FROM password_resets WHERE expires_at < (NOW() - INTERVAL 1 DAY)');
    $pdo->exec('DELETE FROM rate_limits WHERE window_start < ' . (time() - 86400));
    if (fh_schema_has($pdo, 'processing_rejections')) {
        $pdo->exec('DELETE FROM processing_rejections WHERE created_at < (NOW() - INTERVAL 30 DAY)');
    }
}

// Same first line as before Task 4 (scripts may parse it).
printf("%sstale processing jobs closed as failed: %d\n", $dryRun ? '[dry-run] ' : '', $staleJobs);
printf(
    "%sstale jobs closed: %d, temp files: %d, intermediate/partial files: %d, expired outputs: %d, expired sessions: %d, old reset codes: %d, old rate-limit rows: %d, old rejections: %d\n",
    $dryRun ? '[dry-run] ' : '',
    $staleJobs,
    $stats['tmp'],
    $stats['intermediate'],
    $stats['expired_outputs'],
    $sessions,
    $resets,
    $limits,
    $rejections
);
if (!fh_schema_has($pdo, 'files', 'expires_at')) {
    echo "note: files.expires_at is missing - run bin/migrate.php; until then no output file expires.\n";
}
