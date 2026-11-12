<?php
/**
 * Account self-service (Task 6, T5-04 / T5-08 / T5-19).
 *
 * E-mail change (admin initiated, T5-08)
 *   An administrator's new address is stored in users.pending_email. The current, verified
 *   address stays the sign-in address until the owner of the new address confirms it with a
 *   6-digit code (hashed, EMAIL_CHANGE_CODE_TTL_MINUTES, 5 attempts, resend cooldown). The
 *   account owner can also decline the change. Nothing about the current address changes
 *   while a change is pending.
 *
 * Account deletion (T5-19)
 *   Accounts are anonymised, never removed: audit records keep a valid admin_id /
 *   target_user_id (admin_audit_logs.admin_id is ON DELETE RESTRICT), while every piece of
 *   personal data of the account is deleted or overwritten: stored files (disk + rows),
 *   processing history, notifications, sessions, password-reset codes, rejection log rows,
 *   name, e-mail, password, Google link, language and pending e-mail. Audit rows themselves
 *   are preserved unchanged.
 */

const FH_EMAIL_CHANGE_MAX_ATTEMPTS = 5;

function fh_account_columns_ready(PDO $pdo): bool
{
    static $ready = null;
    if ($ready === null) {
        $ready = fh_schema_has($pdo, 'users', 'pending_email') && fh_schema_has($pdo, 'users', 'deleted_at');
    }
    return $ready;
}

function fh_require_account_columns(PDO $pdo): void
{
    if (!fh_account_columns_ready($pdo)) {
        fh_api_error('server_misconfigured', [], 503, 'Account settings are not set up on this server (run bin/migrate.php).');
    }
}

/** Pending e-mail change of a user: ['email' => ..., 'sent_at' => ...] or null. */
function fh_pending_email(PDO $pdo, int $userId): ?array
{
    if (!fh_account_columns_ready($pdo)) {
        return null;
    }
    $stmt = $pdo->prepare('SELECT pending_email, pending_email_sent_at FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row || $row['pending_email'] === null || $row['pending_email'] === '') {
        return null;
    }
    return ['email' => (string)$row['pending_email'], 'sent_at' => $row['pending_email_sent_at']];
}

/** True when $email is used by another account (as its address or a pending address). */
function fh_email_in_use(PDO $pdo, string $email, int $exceptUserId): bool
{
    $sql = fh_account_columns_ready($pdo)
        ? 'SELECT id FROM users WHERE (email = :e1 OR pending_email = :e2) AND id <> :id LIMIT 1'
        : 'SELECT id FROM users WHERE email = :e1 AND id <> :id LIMIT 1';
    $params = [':e1' => $email, ':id' => $exceptUserId];
    if (fh_account_columns_ready($pdo)) {
        $params[':e2'] = $email;
    }
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return (bool)$stmt->fetchColumn();
}

/**
 * Store $newEmail as the pending address of $userId with a fresh code and e-mail the code
 * to the NEW address. Returns true when the e-mail was handed to the mail transport.
 */
function fh_email_change_send_code(PDO $pdo, int $userId, string $newEmail, string $name): bool
{
    require_once __DIR__ . '/../config/mail.php';
    $code = sprintf('%06d', random_int(0, 999999));
    $minutes = fh_env_int('EMAIL_CHANGE_CODE_TTL_MINUTES', 30);
    $stmt = $pdo->prepare('UPDATE users SET pending_email = :email, pending_email_code = :code,
        pending_email_expires_at = UTC_TIMESTAMP() + INTERVAL :minutes MINUTE, pending_email_attempts = 0,
        pending_email_sent_at = NOW(3) WHERE id = :id');
    $stmt->execute([':email' => $newEmail, ':code' => password_hash($code, PASSWORD_DEFAULT), ':minutes' => $minutes, ':id' => $userId]);

    $lang = fh_mail_language(fh_user_language($pdo, $userId));
    [$subject, $html, $text] = fh_code_email($lang, 'email_change', $name, $code, $minutes);
    $sent = fh_send_mail($newEmail, $name, $subject, $html, $text, $lang);
    if (!$sent) {
        // Not delivered: no resend cooldown for a code nobody received.
        $pdo->prepare('UPDATE users SET pending_email_sent_at = NULL WHERE id = ?')->execute([$userId]);
    }
    return $sent;
}

function fh_email_change_clear(PDO $pdo, int $userId): void
{
    $pdo->prepare('UPDATE users SET pending_email = NULL, pending_email_code = NULL, pending_email_expires_at = NULL,
        pending_email_attempts = 0, pending_email_sent_at = NULL WHERE id = ?')->execute([$userId]);
}

/** Seconds until another code may be sent (0 = now). Measured on the database clock. */
function fh_email_change_wait(PDO $pdo, int $userId): int
{
    $stmt = $pdo->prepare('SELECT TIMESTAMPDIFF(MICROSECOND, pending_email_sent_at, NOW(3)) / 1000000 FROM users WHERE id = ?');
    $stmt->execute([$userId]);
    $elapsed = $stmt->fetchColumn();
    $cooldown = fh_env_int('RESEND_COOLDOWN_SECONDS', 60);
    if ($elapsed === null || $elapsed === false || (float)$elapsed >= $cooldown) {
        return 0;
    }
    return max(1, (int)ceil($cooldown - (float)$elapsed));
}

/** Number of other active admins (used to protect the last administrator). */
function fh_other_active_admins(PDO $pdo, int $userId): int
{
    $deleted = fh_account_columns_ready($pdo) ? ' AND deleted_at IS NULL' : '';
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?" . $deleted);
    $stmt->execute([$userId]);
    return (int)$stmt->fetchColumn();
}

/**
 * Anonymise an account (see header). Files are removed from disk after the database
 * transaction commits; a file that cannot be unlinked is logged and left to cleanup.
 * @return int number of stored files removed
 */
function fh_delete_account(PDO $pdo, int $userId): int
{
    $stmt = $pdo->prepare('SELECT stored_name FROM files WHERE user_id = ?');
    $stmt->execute([$userId]);
    $storedNames = $stmt->fetchAll(PDO::FETCH_COLUMN);

    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE pjf FROM processing_job_files pjf JOIN processing_jobs j ON j.id = pjf.job_id WHERE j.user_id = ?')->execute([$userId]);
        $pdo->prepare('DELETE pjf FROM processing_job_files pjf JOIN files f ON f.id = pjf.file_id WHERE f.user_id = ?')->execute([$userId]);
        $pdo->prepare('DELETE FROM processing_jobs WHERE user_id = ?')->execute([$userId]);
        $pdo->prepare('DELETE FROM files WHERE user_id = ?')->execute([$userId]);
        $pdo->prepare('DELETE FROM notifications WHERE user_id = ?')->execute([$userId]);
        $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ?')->execute([$userId]);
        if (fh_schema_has($pdo, 'password_resets', 'user_id')) {
            $pdo->prepare('DELETE FROM password_resets WHERE user_id = ?')->execute([$userId]);
        }
        if (fh_schema_has($pdo, 'processing_rejections', 'user_id')) {
            $pdo->prepare('DELETE FROM processing_rejections WHERE user_id = ?')->execute([$userId]);
        }
        // Unusable, unique address in a reserved TLD (RFC 2606): the row can never sign in
        // again and the original address is free for a new registration.
        $placeholder = 'deleted-' . $userId . '-' . bin2hex(random_bytes(4)) . '@deleted.invalid';
        $set = "name = 'Deleted user', email = :email, password = :password, role = 'user', firebase_uid = NULL,
            email_verified = 0, verification_code = NULL, verification_expires_at = NULL, verification_attempts = 0,
            verification_sent_at = NULL, is_active = 0, deleted_at = UTC_TIMESTAMP(),
            pending_email = NULL, pending_email_code = NULL, pending_email_expires_at = NULL,
            pending_email_attempts = 0, pending_email_sent_at = NULL";
        if (fh_language_column_exists($pdo)) {
            $set .= ', preferred_language = NULL';
        }
        $pdo->prepare("UPDATE users SET {$set} WHERE id = :id")->execute([
            ':email' => $placeholder,
            ':password' => password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT),
            ':id' => $userId,
        ]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    $removed = 0;
    foreach ($storedNames as $name) {
        $path = fh_resolve_stored_file((string)$name);
        if ($path !== null) {
            if (@unlink($path)) {
                $removed++;
            } else {
                error_log('[fileaholic] account deletion: could not remove a stored file of user ' . $userId);
            }
        }
    }
    return $removed;
}
