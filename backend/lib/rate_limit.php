<?php
/**
 * Fixed-window rate limiting stored in the `rate_limits` table, so limits hold
 * across PHP processes and servers sharing the database.
 */

function fh_rate_key(string $value): string
{
    return hash('sha256', strtolower(trim($value)));
}

/** Current hit count for (bucket, key) within the active window. */
function fh_rate_count(PDO $pdo, string $bucket, string $key, int $windowSeconds): int
{
    $stmt = $pdo->prepare('SELECT hits, window_start FROM rate_limits WHERE bucket = ? AND key_hash = ?');
    $stmt->execute([$bucket, fh_rate_key($key)]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row || (int)$row['window_start'] <= time() - $windowSeconds) {
        return 0;
    }
    return (int)$row['hits'];
}

/** Record one hit and return the new count within the active window. */
function fh_rate_hit(PDO $pdo, string $bucket, string $key, int $windowSeconds): int
{
    $now = time();
    $expired = $now - $windowSeconds;
    $stmt = $pdo->prepare(
        'INSERT INTO rate_limits (bucket, key_hash, hits, window_start) VALUES (:b, :k, 1, :now)
         ON DUPLICATE KEY UPDATE
            hits = IF(window_start <= :expired1, 1, hits + 1),
            window_start = IF(window_start <= :expired2, :now2, window_start)'
    );
    $stmt->execute([':b' => $bucket, ':k' => fh_rate_key($key), ':now' => $now, ':expired1' => $expired, ':expired2' => $expired, ':now2' => $now]);
    return fh_rate_count($pdo, $bucket, $key, $windowSeconds);
}

function fh_rate_reset(PDO $pdo, string $bucket, string $key): void
{
    $pdo->prepare('DELETE FROM rate_limits WHERE bucket = ? AND key_hash = ?')->execute([$bucket, fh_rate_key($key)]);
}

function fh_rate_retry_after(PDO $pdo, string $bucket, string $key, int $windowSeconds): int
{
    $stmt = $pdo->prepare('SELECT window_start FROM rate_limits WHERE bucket = ? AND key_hash = ?');
    $stmt->execute([$bucket, fh_rate_key($key)]);
    $start = (int)$stmt->fetchColumn();
    return max(1, $start + $windowSeconds - time());
}

function fh_rate_limited_exit(int $retryAfter, string $message = 'Too many attempts. Please try again later.'): void
{
    header('Retry-After: ' . $retryAfter);
    fh_json_exit(false, $message, ['retry_after' => $retryAfter, 'error_code' => 'rate_limited', 'error_params' => ['retry_after' => $retryAfter]], 429);
}

/**
 * Count this request against (bucket, key); respond 429 if the limit is exceeded.
 * Fails open (allows the request) only if the rate_limits table is unavailable,
 * and logs the problem.
 */
function fh_rate_limit(PDO $pdo, string $bucket, string $key, int $max, int $windowSeconds): void
{
    try {
        $hits = fh_rate_hit($pdo, $bucket, $key, $windowSeconds);
    } catch (PDOException $e) {
        error_log('[fileaholic] rate limiter unavailable: ' . $e->getMessage());
        return;
    }
    if ($hits > $max) {
        fh_rate_limited_exit(fh_rate_retry_after($pdo, $bucket, $key, $windowSeconds));
    }
}

/** Respond 429 if (bucket, key) already reached $max in the window (does not count a hit). */
function fh_rate_guard(PDO $pdo, string $bucket, string $key, int $max, int $windowSeconds): void
{
    try {
        $hits = fh_rate_count($pdo, $bucket, $key, $windowSeconds);
    } catch (PDOException $e) {
        error_log('[fileaholic] rate limiter unavailable: ' . $e->getMessage());
        return;
    }
    if ($hits >= $max) {
        fh_rate_limited_exit(fh_rate_retry_after($pdo, $bucket, $key, $windowSeconds));
    }
}
