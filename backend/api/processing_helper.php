<?php
require_once dirname(__DIR__) . '/config/bootstrap.php';

function getToolIdBySlug($pdo, $slug) {
    $stmt = $pdo->prepare("SELECT id FROM tools WHERE slug = :slug AND is_active = 1");
    $stmt->execute(['slug' => $slug]);
    $tool = $stmt->fetch(PDO::FETCH_ASSOC);
    return $tool ? $tool['id'] : null;
}

function createProcessingJob($pdo, $userId, $toolSlug, $operationType) {
    $toolId = getToolIdBySlug($pdo, $toolSlug);
    if (!$toolId) {
        throw new Exception("Tool not found or inactive.");
    }

    // Rate limits, concurrency and storage quota (lib/limits.php). Rejections exit with
    // a 429/507 error code before any job row exists.
    $lock = fh_processing_guard($pdo, (int)$userId, (string)$toolSlug);
    $operationType = fh_job_label($operationType);
    try {
        $stmt = $pdo->prepare("
            INSERT INTO processing_jobs (user_id, tool_id, status, operation_type, started_at)
            VALUES (:user_id, :tool_id, 'processing', :operation_type, NOW())
        ");
        $stmt->execute([
            'user_id' => $userId,
            'tool_id' => $toolId,
            'operation_type' => $operationType
        ]);
        $jobId = $pdo->lastInsertId();
    } finally {
        fh_release_user_lock($pdo, $lock);
    }
    fh_track_open_job($pdo, (int)$jobId);
    return $jobId;
}

/**
 * Jobs that are still "processing" when the request ends (early validation
 * exits, fatal errors, timeouts) are marked failed instead of staying stuck.
 */
function fh_track_open_job(PDO $pdo, int $jobId): void
{
    static $registered = false;
    $GLOBALS['fh_open_jobs'][$jobId] = true;
    if ($registered) {
        return;
    }
    $registered = true;
    register_shutdown_function(static function () use ($pdo) {
        // The response is still in the output buffer here (shutdown functions run before
        // buffers are flushed): an early validation exit records its real reason.
        $reason = null;
        $buffer = ob_get_level() > 0 ? (string)ob_get_contents() : '';
        if ($buffer !== '' && $buffer[0] === '{') {
            $data = json_decode($buffer, true);
            if (is_array($data) && ($data['success'] ?? null) === false && is_string($data['message'] ?? null) && trim($data['message']) !== '') {
                $reason = trim($data['message']);
            }
        }
        foreach (array_keys($GLOBALS['fh_open_jobs'] ?? []) as $openJobId) {
            try {
                $error = error_get_last();
                $fatal = $error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true);
                updateJobStatus($pdo, $openJobId, 'failed', $fatal ? 'The server stopped while processing the file.' : ($reason ?? 'Processing did not complete.'));
            } catch (Throwable $e) {
                error_log('[fileaholic] could not close job ' . $openJobId . ': ' . $e->getMessage());
            }
        }
    });
}

/**
 * processing_jobs.operation_type is a display label (usually the input file name):
 * valid UTF-8, no control characters, at most 255 characters (the column size).
 */
function fh_job_label($label): ?string
{
    if ($label === null) {
        return null;
    }
    $label = mb_scrub((string)$label, 'UTF-8');
    $label = trim((string)preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $label));
    return $label === '' ? null : mb_substr($label, 0, 255, 'UTF-8');
}

function createNotification($pdo, $user_id, $title, $message, $type) {
    try {
        // Only within a short window: the same event processed twice. An identical notice for a
        // later, separate event (e.g. a second password change) must still be delivered.
        $checkStmt = $pdo->prepare("SELECT id FROM notifications WHERE user_id = :user_id AND title = :title AND message = :message AND created_at > NOW() - INTERVAL 1 MINUTE LIMIT 1");
        $checkStmt->execute([
            'user_id' => $user_id,
            'title' => $title,
            'message' => $message
        ]);
        
        if ($checkStmt->fetch()) {
            // Notification already exists, do not insert a duplicate
            return;
        }

        $stmt = $pdo->prepare("
            INSERT INTO notifications (user_id, title, message, type)
            VALUES (:user_id, :title, :message, :type)
        ");
        $stmt->execute([
            'user_id' => $user_id,
            'title' => $title,
            'message' => $message,
            'type' => $type
        ]);
    } catch (Exception $e) {
        error_log("Failed to create notification: " . $e->getMessage());
    }
}

function updateJobStatus($pdo, $jobId, $status, $errorMessage = null) {
    $params = [
        'status' => $status,
        'job_id' => $jobId
    ];
    
    $query = "UPDATE processing_jobs SET status = :status";

    // Some legacy callers pass the download URL as 3rd argument on success; only
    // failures carry an error message, and it is stripped of server paths.
    if ($status !== 'failed') {
        $errorMessage = null;
    } elseif ($errorMessage !== null) {
        $errorMessage = substr(fh_strip_paths((string)$errorMessage), 0, 500);
    }

    if ($errorMessage !== null) {
        $query .= ", error_message = :error_message";
        $params['error_message'] = $errorMessage;
    }
    
    if ($status === 'completed' || $status === 'failed') {
        $query .= ", completed_at = NOW()";
    }
    
    if ($status === 'completed' || $status === 'failed') {
        unset($GLOBALS['fh_open_jobs'][(int)$jobId]);
    }

    $query .= " WHERE id = :job_id";
    
    $stmt = $pdo->prepare($query);
    $stmt->execute($params);

    // Notification Logic
    if ($status === 'completed' || $status === 'failed') {
        try {
            $stmtJob = $pdo->prepare("
                SELECT pj.user_id, t.name AS tool_name 
                FROM processing_jobs pj
                LEFT JOIN tools t ON pj.tool_id = t.id
                WHERE pj.id = :job_id
            ");
            $stmtJob->execute(['job_id' => $jobId]);
            $jobInfo = $stmtJob->fetch(PDO::FETCH_ASSOC);
            
            if ($jobInfo && $jobInfo['user_id']) {
                $toolName = $jobInfo['tool_name'] ? $jobInfo['tool_name'] : 'Unknown Tool';
                if ($status === 'completed') {
                    $title = 'Processing Completed';
                    $message = "Your file was successfully processed by {$toolName}. [Job #{$jobId}]";
                    $type = 'success';
                } else {
                    $title = 'Processing Failed';
                    $errorDetails = $errorMessage ? ": {$errorMessage}" : "";
                    $message = "Processing failed for {$toolName}{$errorDetails} [Job #{$jobId}]";
                    $type = 'error';
                }
                createNotification($pdo, $jobInfo['user_id'], $title, $message, $type);
            }
        } catch (Exception $e) {
            error_log("Failed to handle notification for job {$jobId}: " . $e->getMessage());
        }
    }
}

function associateJobFile($pdo, $jobId, $fileId, $fileRole) {
    $stmt = $pdo->prepare("
        INSERT INTO processing_job_files (job_id, file_id, file_role)
        VALUES (:job_id, :file_id, :file_role)
    ");
    $stmt->execute([
        'job_id' => $jobId,
        'file_id' => $fileId,
        'file_role' => $fileRole
    ]);
}

function registerProcessedFile($pdo, $userId, $originalName, $storedName, $filePath, $mimeType) {
    try {
        $fileSize = file_exists($filePath) ? filesize($filePath) : 0;
        $originalName = fh_sanitize_filename((string)$originalName, (string)$storedName);
        // Never persist absolute server paths; downloads resolve files by stored_name.
        $filePath = 'files/' . basename((string)$storedName);
        $params = [
            'user_id' => $userId,
            'original_name' => $originalName,
            'stored_name' => $storedName,
            'file_path' => $filePath,
            'mime_type' => $mimeType,
            'file_size' => $fileSize
        ];
        if (fh_schema_has($pdo, 'files', 'expires_at')) {
            // New outputs expire after FILE_RETENTION_DAYS unless the user keeps them (My Files).
            $stmt = $pdo->prepare("
                INSERT INTO files (user_id, original_name, stored_name, file_path, mime_type, file_size, expires_at)
                VALUES (:user_id, :original_name, :stored_name, :file_path, :mime_type, :file_size, :expires_at)
            ");
            $params['expires_at'] = fh_new_file_expiry();
        } else {
            $stmt = $pdo->prepare("
                INSERT INTO files (user_id, original_name, stored_name, file_path, mime_type, file_size)
                VALUES (:user_id, :original_name, :stored_name, :file_path, :mime_type, :file_size)
            ");
        }
        $stmt->execute($params);
        return $pdo->lastInsertId();
    } catch (Exception $e) {
        error_log("Failed to register processed file: " . $e->getMessage());
        return null;
    }
}
