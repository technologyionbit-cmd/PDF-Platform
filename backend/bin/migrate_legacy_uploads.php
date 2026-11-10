<?php
/**
 * Copy files produced before Task 0.5 from the old public backend/uploads
 * directory into private storage (STORAGE_PATH/files).
 *
 *   php backend/bin/migrate_legacy_uploads.php            dry run (default)
 *   php backend/bin/migrate_legacy_uploads.php --copy     copy registered files (originals kept)
 *
 * Only files referenced in the `files` table are copied, each copy is verified
 * by SHA-256. Originals are NEVER deleted by this script; once you have
 * verified the copies you may remove backend/uploads yourself.
 * (download.php also falls back to backend/uploads, so this step is optional.)
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/bootstrap.php';

$copy = in_array('--copy', array_slice($argv, 1), true);
$pdo = fh_db();
$legacy = fh_legacy_upload_dir();
$target = fh_storage_dir('files');

$rows = $pdo->query('SELECT stored_name FROM files')->fetchAll(PDO::FETCH_COLUMN);
$stats = ['copied' => 0, 'already' => 0, 'missing' => 0, 'failed' => 0];
foreach ($rows as $name) {
    if (!fh_is_safe_stored_name((string)$name)) {
        continue;
    }
    $src = $legacy . '/' . $name;
    $dst = $target . '/' . $name;
    if (is_file($dst)) {
        $stats['already']++;
        continue;
    }
    if (!is_file($src)) {
        $stats['missing']++;
        continue;
    }
    if (!$copy) {
        $stats['copied']++;
        continue;
    }
    if (@copy($src, $dst) && hash_file('sha256', $src) === hash_file('sha256', $dst)) {
        $stats['copied']++;
    } else {
        @unlink($dst);
        $stats['failed']++;
    }
}
printf("%s%d to copy/copied, %d already in storage, %d not found in legacy dir, %d failed\n",
    $copy ? '' : '[dry-run] ', $stats['copied'], $stats['already'], $stats['missing'], $stats['failed']);
