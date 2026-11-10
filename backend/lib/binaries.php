<?php
/**
 * Locating external binaries (Ghostscript, qpdf) from configuration.
 *
 *   GHOSTSCRIPT_PATH  absolute path to gswin64c.exe / gs   (optional; auto-detected)
 *   QPDF_PATH         absolute path to qpdf(.exe)          (optional; auto-detected)
 */

function fh_find_in_path(array $names): string
{
    $dirs = explode(PATH_SEPARATOR, (string)getenv('PATH'));
    foreach ($dirs as $dir) {
        $dir = trim($dir, " \"");
        if ($dir === '') {
            continue;
        }
        foreach ($names as $name) {
            $candidate = rtrim($dir, '\\/') . DIRECTORY_SEPARATOR . $name;
            if (is_file($candidate)) {
                return $candidate;
            }
        }
    }
    return '';
}

/**
 * Absolute path to the Ghostscript executable, or '' if it cannot be found.
 * Callers already check file_exists() and report "Ghostscript was not found".
 */
function fh_ghostscript_path(): string
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }
    $configured = (string)fh_env('GHOSTSCRIPT_PATH', '');
    if ($configured !== '') {
        return $cached = (is_file($configured) ? $configured : '');
    }
    if (DIRECTORY_SEPARATOR === '\\') {
        $found = fh_find_in_path(['gswin64c.exe', 'gswin32c.exe']);
        if ($found !== '') {
            return $cached = $found;
        }
        foreach (['C:/Program Files/gs', 'C:/Program Files (x86)/gs'] as $root) {
            $matches = glob($root . '/gs*/bin/gswin*c.exe') ?: [];
            if ($matches) {
                natsort($matches);
                return $cached = str_replace('/', '\\', (string)end($matches));
            }
        }
        return $cached = '';
    }
    return $cached = fh_find_in_path(['gs']);
}

function fh_qpdf_path(): string
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }
    $configured = (string)fh_env('QPDF_PATH', '');
    if ($configured !== '') {
        return $cached = (is_file($configured) ? $configured : '');
    }
    return $cached = fh_find_in_path(DIRECTORY_SEPARATOR === '\\' ? ['qpdf.exe'] : ['qpdf']);
}
