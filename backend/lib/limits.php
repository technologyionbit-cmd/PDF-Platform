<?php
/**
 * Processing limits, storage quotas, retention and public capabilities (Task 4).
 *
 * All values are configuration (backend/.env or real environment variables):
 *
 *   PROCESS_JOBS_PER_HOUR            jobs a user may start per rolling hour      (default 30, 0 = unlimited)
 *   PROCESS_MAX_CONCURRENT_PER_USER  jobs a user may have running at once        (default 2,  0 = unlimited)
 *   PROCESS_JOBS_PER_IP_HOUR         jobs per client IP per hour (all accounts)  (default 120, 0 = unlimited)
 *   STALE_JOB_MINUTES                "processing" jobs older than this are stale (default 15)
 *   USER_STORAGE_QUOTA_MB            stored output files per user                (default 1024, 0 = unlimited)
 *   FILE_RETENTION_DAYS              days a new output file is kept             (default 7, 0 = keep forever)
 *   TEMP_FILE_TTL_MINUTES            temporary / intermediate files             (default 1440 = 24 hours)
 *
 * Rejections are recorded in processing_rejections (no file names, IPs hashed).
 */

function fh_jobs_per_hour(): int { return max(0, fh_env_int('PROCESS_JOBS_PER_HOUR', 30)); }
function fh_max_concurrent_jobs(): int { return max(0, fh_env_int('PROCESS_MAX_CONCURRENT_PER_USER', 2)); }
function fh_jobs_per_ip_hour(): int { return max(0, fh_env_int('PROCESS_JOBS_PER_IP_HOUR', 120)); }
function fh_stale_job_minutes(): int { return max(2, fh_env_int('STALE_JOB_MINUTES', 15)); }
function fh_quota_bytes(): int { return max(0, fh_env_int('USER_STORAGE_QUOTA_MB', 1024)) * 1048576; }
function fh_output_retention_days(): int { return max(0, fh_env_int('FILE_RETENTION_DAYS', 7)); }
function fh_temp_ttl_minutes(): int { return max(5, fh_env_int('TEMP_FILE_TTL_MINUTES', 1440)); }

/** Whether a column exists (cached per request). Lets the code run before migrate.php. */
function fh_schema_has(PDO $pdo, string $table, string $column = ''): bool
{
    static $cache = [];
    $key = $table . '.' . $column;
    if (!array_key_exists($key, $cache)) {
        try {
            if ($column === '') {
                $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?');
                $stmt->execute([$table]);
            } else {
                $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
                $stmt->execute([$table, $column]);
            }
            $cache[$key] = (int)$stmt->fetchColumn() > 0;
        } catch (PDOException $e) {
            $cache[$key] = false;
        }
    }
    return $cache[$key];
}

/** Expiry timestamp (Y-m-d H:i:s) for a new output file, or null when outputs are kept forever. */
function fh_new_file_expiry(): ?string
{
    $days = fh_output_retention_days();
    return $days > 0 ? date('Y-m-d H:i:s', time() + $days * 86400) : null;
}

/** Bytes of stored (not yet expired) files of a user. */
function fh_user_storage_used(PDO $pdo, int $userId): int
{
    $sql = 'SELECT COALESCE(SUM(file_size), 0) FROM files WHERE user_id = ?';
    if (fh_schema_has($pdo, 'files', 'expires_at')) {
        $sql .= ' AND (expires_at IS NULL OR expires_at > NOW())';
    }
    $stmt = $pdo->prepare($sql);
    $stmt->execute([$userId]);
    return (int)$stmt->fetchColumn();
}

/** Total size of the files uploaded with this request. */
function fh_request_upload_bytes(): int
{
    $total = 0;
    foreach ($_FILES as $entry) {
        foreach ((array)($entry['size'] ?? []) as $size) {
            $total += (int)$size;
        }
    }
    return $total;
}

/** Record a rejected request (best effort; never blocks the response). */
function fh_record_rejection(PDO $pdo, ?int $userId, string $toolSlug, string $reason): void
{
    try {
        if (!fh_schema_has($pdo, 'processing_rejections')) {
            error_log("[fileaholic] processing rejected: {$reason} user=" . ($userId ?? '-') . " tool={$toolSlug}");
            return;
        }
        $stmt = $pdo->prepare('INSERT INTO processing_rejections (user_id, ip_hash, tool_slug, reason) VALUES (?, ?, ?, ?)');
        $stmt->execute([$userId, fh_rate_key(fh_client_ip()), substr($toolSlug, 0, 100), $reason]);
    } catch (Throwable $e) {
        error_log('[fileaholic] could not record rejection: ' . $e->getMessage());
    }
}

/** Reject the request with a stable error code (records it first). Exits. */
function fh_reject_processing(PDO $pdo, ?int $userId, string $toolSlug, string $code, array $params = [], array $data = []): void
{
    fh_record_rejection($pdo, $userId, $toolSlug, $code);
    if (isset($params['retry_after'])) {
        header('Retry-After: ' . (int)$params['retry_after']);
    }
    fh_api_error($code, $params, null, null, $data);
}

/**
 * Enforce per-IP and per-user processing limits and the storage quota before a
 * job is created. Called by createProcessingJob() (every tool endpoint).
 * Returns the name of a MySQL user lock that the caller must release after
 * inserting the job row (closes the check-then-insert race for concurrency).
 */
function fh_processing_guard(PDO $pdo, int $userId, string $toolSlug): ?string
{
    // 1. Per client IP (all accounts behind one address), fixed hourly window.
    $ipMax = fh_jobs_per_ip_hour();
    if ($ipMax > 0) {
        try {
            $hits = fh_rate_hit($pdo, 'process_ip', fh_client_ip(), 3600);
            if ($hits > $ipMax) {
                $retry = fh_rate_retry_after($pdo, 'process_ip', fh_client_ip(), 3600);
                fh_reject_processing($pdo, $userId, $toolSlug, 'ip_rate_limited', ['minutes' => (int)ceil($retry / 60), 'retry_after' => $retry]);
            }
        } catch (PDOException $e) {
            error_log('[fileaholic] IP limiter unavailable: ' . $e->getMessage());
        }
    }

    // Serialise this user's check-and-insert so two parallel uploads cannot both pass.
    $lock = 'fh_jobs_' . $userId;
    $locked = false;
    try {
        $stmt = $pdo->prepare('SELECT GET_LOCK(?, 5)');
        $stmt->execute([$lock]);
        $locked = (int)$stmt->fetchColumn() === 1;
    } catch (PDOException $e) {
        error_log('[fileaholic] GET_LOCK failed: ' . $e->getMessage());
    }
    $release = static function () use ($pdo, $lock, &$locked) {
        if ($locked) {
            try { $pdo->prepare('SELECT RELEASE_LOCK(?)')->execute([$lock]); } catch (PDOException $e) {}
            $locked = false;
        }
    };

    try {
        // 2. Jobs per rolling hour.
        $perHour = fh_jobs_per_hour();
        if ($perHour > 0) {
            $stmt = $pdo->prepare('SELECT COUNT(*), MIN(created_at) FROM processing_jobs WHERE user_id = ? AND created_at > (NOW() - INTERVAL 1 HOUR)');
            $stmt->execute([$userId]);
            [$count, $oldest] = $stmt->fetch(PDO::FETCH_NUM);
            if ((int)$count >= $perHour) {
                $retry = max(60, strtotime((string)$oldest) + 3600 - time());
                $release();
                fh_reject_processing($pdo, $userId, $toolSlug, 'job_limit_hourly', ['limit' => $perHour, 'minutes' => (int)ceil($retry / 60), 'retry_after' => $retry]);
            }
        }
        // 3. Jobs running at the same time (stale jobs do not count).
        $concurrent = fh_max_concurrent_jobs();
        if ($concurrent > 0) {
            $stmt = $pdo->prepare("SELECT COUNT(*) FROM processing_jobs WHERE user_id = ? AND status IN ('pending','processing') AND created_at > (NOW() - INTERVAL " . fh_stale_job_minutes() . " MINUTE)");
            $stmt->execute([$userId]);
            if ((int)$stmt->fetchColumn() >= $concurrent) {
                $release();
                fh_reject_processing($pdo, $userId, $toolSlug, 'job_limit_concurrent', ['limit' => $concurrent, 'retry_after' => 30]);
            }
        }
        // 4. Storage quota (outputs are usually about as large as the inputs).
        $quota = fh_quota_bytes();
        if ($quota > 0) {
            $used = fh_user_storage_used($pdo, $userId);
            if ($used >= $quota || $used + fh_request_upload_bytes() > $quota) {
                $release();
                fh_reject_processing($pdo, $userId, $toolSlug, 'quota_exceeded', [
                    'used_mb' => round($used / 1048576, 1), 'quota_mb' => round($quota / 1048576), 'used_bytes' => $used, 'quota_bytes' => $quota,
                ]);
            }
        }
    } catch (PDOException $e) {
        // Fail open on database problems (logged), like the login rate limiter.
        error_log('[fileaholic] processing guard unavailable: ' . $e->getMessage());
    }
    return $locked ? $lock : null;
}

function fh_release_user_lock(PDO $pdo, ?string $lock): void
{
    if ($lock !== null) {
        try { $pdo->prepare('SELECT RELEASE_LOCK(?)')->execute([$lock]); } catch (PDOException $e) {}
    }
}

/** Effective per-file upload limit in bytes for an upload kind (config and php.ini). */
function fh_upload_limit_bytes(string $kind): int
{
    $rule = FH_UPLOAD_KINDS[$kind] ?? FH_UPLOAD_KINDS['pdf'];
    $configured = max(1, fh_env_int($rule['max_env'], $rule['max_default'])) * 1048576;
    $ini = array_filter([fh_ini_bytes('upload_max_filesize'), fh_ini_bytes('post_max_size')]);
    return $ini ? min($configured, ...$ini) : $configured;
}

function fh_ini_bytes(string $key): int
{
    $v = trim((string)ini_get($key));
    if ($v === '' || $v === '0' || $v === '-1') {
        return 0;
    }
    $n = (float)$v;
    switch (strtolower(substr($v, -1))) {
        case 'g': $n *= 1024;
        // no break
        case 'm': $n *= 1024;
        // no break
        case 'k': $n *= 1024;
    }
    return (int)$n;
}

/**
 * Public, secret-free description of what this server can do. Never contains
 * paths, versions, hostnames or keys: only booleans and numbers.
 */
function fh_capabilities(): array
{
    $kinds = [];
    foreach (array_keys(FH_UPLOAD_KINDS) as $kind) {
        $kinds[$kind] = fh_upload_limit_bytes($kind);
    }
    return [
        'engines' => [
            'ghostscript' => ['available' => fh_ghostscript_available()],
            'convertapi' => ['configured' => fh_convertapi_configured()],
        ],
        'uploads' => [
            'max_bytes' => $kinds,
            'max_files' => fh_env_int('MAX_FILES_PER_REQUEST', 20),
        ],
        'limits' => [
            'jobs_per_hour' => fh_jobs_per_hour(),
            'concurrent_jobs' => fh_max_concurrent_jobs(),
        ],
        'storage' => [
            'quota_bytes' => fh_quota_bytes(),
            'output_retention_days' => fh_output_retention_days(),
            'temp_retention_hours' => (int)round(fh_temp_ttl_minutes() / 60),
        ],
    ];
}
