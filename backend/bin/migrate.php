<?php
/**
 * Database initialiser / migration runner (safe to run repeatedly).
 *
 *   php backend/bin/migrate.php                 create missing tables + columns, seed tools
 *   php backend/bin/migrate.php --create-db     also CREATE DATABASE IF NOT EXISTS (needs privilege)
 *   php backend/bin/migrate.php --dry-run       show what would change, change nothing
 *
 * Guarantees: never drops, truncates, renames or rewrites existing data.
 * Works on fresh databases and on databases created by earlier versions of
 * the project (adds the columns those versions lack).
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/bootstrap.php';

$args = array_slice($argv, 1);
$dryRun = in_array('--dry-run', $args, true);
$createDb = in_array('--create-db', $args, true);

function out(string $line): void
{
    fwrite(STDOUT, $line . PHP_EOL);
}

$dbName = (string)fh_env('DB_NAME', 'online_pdf_platform');
if (!preg_match('/^[A-Za-z0-9_]+$/', $dbName)) {
    fwrite(STDERR, "DB_NAME may only contain letters, digits and underscores.\n");
    exit(1);
}

if ($createDb) {
    $dsn = sprintf('mysql:host=%s;port=%s;charset=utf8mb4', fh_env('DB_HOST', '127.0.0.1'), fh_env('DB_PORT', '3306'));
    $server = new PDO($dsn, (string)fh_env('DB_USER', 'root'), (string)fh_env('DB_PASSWORD', ''), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    out(($dryRun ? '[dry-run] ' : '') . "CREATE DATABASE IF NOT EXISTS `{$dbName}`");
    if (!$dryRun) {
        $server->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }
}

try {
    $pdo = fh_db();
} catch (PDOException $e) {
    fwrite(STDERR, "Cannot connect to database `{$dbName}`: " . $e->getMessage() . "\n"
        . "Check DB_* settings in backend/.env (or run with --create-db).\n");
    exit(1);
}

function split_sql(string $sql): array
{
    $sql = preg_replace('/^\s*--.*$/m', '', $sql);
    return array_values(array_filter(array_map('trim', explode(';', $sql)), fn($s) => $s !== ''));
}

function table_exists(PDO $pdo, string $table): bool
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?');
    $stmt->execute([$table]);
    return (int)$stmt->fetchColumn() > 0;
}

function column_exists(PDO $pdo, string $table, string $column): bool
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $stmt->execute([$table, $column]);
    return (int)$stmt->fetchColumn() > 0;
}

function index_exists(PDO $pdo, string $table, string $index): bool
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?');
    $stmt->execute([$table, $index]);
    return (int)$stmt->fetchColumn() > 0;
}

$changes = 0;
$run = function (string $sql, string $label) use ($pdo, $dryRun, &$changes) {
    $changes++;
    out(($dryRun ? '[dry-run] ' : '') . $label);
    if (!$dryRun) {
        $pdo->exec($sql);
    }
};

// 1. Tables
foreach (split_sql((string)file_get_contents(__DIR__ . '/../database/schema.sql')) as $statement) {
    if (preg_match('/CREATE TABLE IF NOT EXISTS\s+`?(\w+)`?/i', $statement, $m) && !table_exists($pdo, $m[1])) {
        $run($statement, "create table {$m[1]}");
    }
}

// 2. Columns that earlier versions of the project did not have
$columns = [
    'users' => [
        'firebase_uid' => 'VARCHAR(128) NULL',
        'email_verified' => 'TINYINT(1) NOT NULL DEFAULT 0',
        'verification_code' => 'VARCHAR(255) NULL',
        'verification_expires_at' => 'DATETIME NULL',
        'verification_attempts' => 'INT UNSIGNED NOT NULL DEFAULT 0',
        'verification_sent_at' => 'DATETIME(3) NULL',
        'is_active' => 'TINYINT(1) NOT NULL DEFAULT 1',
        'created_at' => 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
        // Task 4 Phase 2: NULL for every existing account (no language was ever chosen),
        // so existing users keep their device/browser language until they pick one.
        // Adding a language later: extend this ENUM with ALTER TABLE ... MODIFY COLUMN.
        'preferred_language' => "ENUM('en','ar','fr','es') NULL DEFAULT NULL",
        // Task 6 (T5-08): admin-initiated e-mail change awaiting confirmation.
        'pending_email' => 'VARCHAR(190) NULL',
        'pending_email_code' => 'VARCHAR(255) NULL',
        'pending_email_expires_at' => 'DATETIME NULL',
        'pending_email_attempts' => 'INT UNSIGNED NOT NULL DEFAULT 0',
        'pending_email_sent_at' => 'DATETIME(3) NULL',
        // Task 6 (T5-19): deleted accounts are anonymised, not removed (audit integrity).
        'deleted_at' => 'DATETIME NULL',
    ],
    'tools' => [
        'category' => 'VARCHAR(50) NULL',
        'is_active' => 'TINYINT(1) NOT NULL DEFAULT 1',
    ],
    'files' => [
        'file_path' => 'VARCHAR(500) NULL',
        'mime_type' => 'VARCHAR(150) NULL',
        'file_size' => 'BIGINT UNSIGNED NOT NULL DEFAULT 0',
        'created_at' => 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
        // Task 4: NULL for every existing file, so files saved before retention existed
        // are kept until the user deletes them (never silently expired).
        'expires_at' => 'DATETIME NULL',
    ],
    'processing_jobs' => [
        'operation_type' => 'VARCHAR(255) NULL',
        'error_message' => 'TEXT NULL',
        'started_at' => 'DATETIME NULL',
        'completed_at' => 'DATETIME NULL',
        'created_at' => 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
    ],
    'notifications' => [
        'type' => "VARCHAR(20) NOT NULL DEFAULT 'info'",
        'is_read' => 'TINYINT(1) NOT NULL DEFAULT 0',
        'created_at' => 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
    ],
];
foreach ($columns as $table => $defs) {
    if (!$dryRun && !table_exists($pdo, $table)) {
        continue;
    }
    foreach ($defs as $column => $definition) {
        if (table_exists($pdo, $table) && !column_exists($pdo, $table, $column)) {
            $run("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}", "add column {$table}.{$column}");
            if ($table === 'users' && $column === 'email_verified') {
                // Accounts that existed before e-mail verification was introduced must keep working.
                $run("UPDATE `users` SET `email_verified` = 1", "mark pre-existing users as verified");
            }
        }
    }
}

// 2b. Precision widenings (lossless: existing values keep their exact value)
$widen = [
    // Task 6 (T5-18): an exact resend cooldown needs sub-second timestamps.
    ['users', 'verification_sent_at', 3, 'DATETIME(3) NULL'],
];
foreach ($widen as [$table, $column, $precision, $definition]) {
    if (!table_exists($pdo, $table) || !column_exists($pdo, $table, $column)) {
        continue;
    }
    $stmt = $pdo->prepare('SELECT DATETIME_PRECISION FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $stmt->execute([$table, $column]);
    if ((int)$stmt->fetchColumn() < $precision) {
        $run("ALTER TABLE `{$table}` MODIFY COLUMN `{$column}` {$definition}", "widen {$table}.{$column} to {$definition}");
    }
}

// 3. Helpful indexes (added only if absent)
$indexes = [
    ['user_sessions', 'idx_user_sessions_expires', '(expires_at)'],
    ['files', 'idx_files_user_created', '(user_id, created_at)'],
    ['processing_jobs', 'idx_jobs_user_created', '(user_id, created_at)'],
    ['files', 'idx_files_expires', '(expires_at)'],
];
foreach ($indexes as [$table, $name, $cols]) {
    if (table_exists($pdo, $table) && !index_exists($pdo, $table, $name)) {
        $run("CREATE INDEX `{$name}` ON `{$table}` {$cols}", "add index {$table}.{$name}");
    }
}

// 4. Tool seed data (INSERT IGNORE: never modifies existing rows)
if (!$dryRun || table_exists($pdo, 'tools')) {
    $before = table_exists($pdo, 'tools') ? (int)$pdo->query('SELECT COUNT(*) FROM tools')->fetchColumn() : 0;
    if (!$dryRun) {
        foreach (split_sql((string)file_get_contents(__DIR__ . '/../database/seed_tools.sql')) as $statement) {
            $pdo->exec($statement);
        }
        $after = (int)$pdo->query('SELECT COUNT(*) FROM tools')->fetchColumn();
        out('tools: ' . ($after - $before) . ' added, ' . $after . ' total');
    }
}

if (!$dryRun && table_exists($pdo, 'schema_migrations')) {
    $pdo->prepare('INSERT IGNORE INTO schema_migrations (version) VALUES (?)')->execute(['2026_11_10_task_0_5']);
    $pdo->prepare('INSERT IGNORE INTO schema_migrations (version) VALUES (?)')->execute(['2026_11_11_task_4_phase_1']);
    $pdo->prepare('INSERT IGNORE INTO schema_migrations (version) VALUES (?)')->execute(['2026_11_11_task_4_phase_2']);
    $pdo->prepare('INSERT IGNORE INTO schema_migrations (version) VALUES (?)')->execute(['2026_11_12_task_6']);
}

out($changes === 0 ? 'Schema is up to date.' : ($dryRun ? "{$changes} change(s) pending." : "{$changes} change(s) applied."));
