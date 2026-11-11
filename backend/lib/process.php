<?php
/**
 * Running external programs safely (Task 4).
 *
 *  - fh_run_process()      argv array (no shell), hard wall-clock timeout, the process
 *                          is killed on timeout, output captured to capped temp files.
 *  - fh_engine_slot_*()    global concurrency limit per engine using file locks
 *                          (released automatically if PHP dies).
 *  - fh_ghostscript_run()  Ghostscript with -dSAFER, a slot, the timeout, secret
 *                          arguments (passwords) passed through a private @argfile
 *                          instead of the command line, and removal of partial
 *                          outputs on failure.
 *
 * Configuration (backend/.env or real environment variables):
 *   GHOSTSCRIPT_TIMEOUT_SECONDS     per call (default 60)
 *   GHOSTSCRIPT_MAX_CONCURRENT      processes per server (default 2)
 *   GHOSTSCRIPT_QUEUE_WAIT_SECONDS  how long a request waits for a free slot (default 15)
 */

/**
 * Run a program. $argv[0] is the executable. Never uses a shell.
 * Returns ['exit' => ?int, 'stdout' => string, 'stderr' => string, 'timed_out' => bool, 'seconds' => float].
 * Throws RuntimeException if the program cannot be started.
 */
function fh_run_process(array $argv, int $timeoutSeconds, array $options = []): array
{
    $argv = array_values(array_map('strval', $argv));
    if ($argv === [] || $argv[0] === '') {
        throw new RuntimeException('No program to run.');
    }
    $timeoutSeconds = max(1, $timeoutSeconds);
    $maxOutput = (int)($options['max_output'] ?? 65536);
    $outFile = fh_temp_path('proc', 'out');
    $errFile = fh_temp_path('proc', 'err');
    $descriptors = [0 => ['pipe', 'r'], 1 => ['file', $outFile, 'w'], 2 => ['file', $errFile, 'w']];

    // PHP's own limit must outlast the child (on Windows max_execution_time is wall-clock time).
    @set_time_limit($timeoutSeconds + 30);
    $start = microtime(true);
    $process = @proc_open($argv, $descriptors, $pipes, $options['cwd'] ?? null, null, ['bypass_shell' => true]);
    if (!is_resource($process)) {
        @unlink($outFile);
        @unlink($errFile);
        throw new RuntimeException('The external program could not be started.');
    }
    fclose($pipes[0]);

    $exit = null;
    $timedOut = false;
    while (true) {
        $status = proc_get_status($process);
        if (!$status['running']) {
            $exit = (int)$status['exitcode'];
            break;
        }
        if (microtime(true) - $start >= $timeoutSeconds) {
            $timedOut = true;
            fh_kill_process($process, (int)$status['pid']);
            break;
        }
        usleep(20000);
    }
    $closeCode = proc_close($process);
    if ($exit === null || $exit === -1) {
        $exit = $timedOut ? null : $closeCode;
    }
    $read = static function (string $file) use ($maxOutput): string {
        $data = is_file($file) ? (string)@file_get_contents($file, false, null, 0, $maxOutput) : '';
        @unlink($file);
        return $data;
    };
    return [
        'exit' => $exit,
        'stdout' => $read($outFile),
        'stderr' => $read($errFile),
        'timed_out' => $timedOut,
        'seconds' => round(microtime(true) - $start, 3),
    ];
}

/** Terminate a child process and its children. */
function fh_kill_process($process, int $pid): void
{
    if (DIRECTORY_SEPARATOR === '\\') {
        // proc_terminate() only ends the direct child; taskkill /T also ends any children
        // (e.g. a .bat wrapper's program).
        if ($pid > 0) {
            @exec('taskkill /F /T /PID ' . $pid . ' 2>NUL', $ignored);
        }
        @proc_terminate($process);
        return;
    }
    @proc_terminate($process, 15);
    for ($i = 0; $i < 20; $i++) {
        usleep(50000);
        if (!proc_get_status($process)['running']) {
            return;
        }
    }
    @proc_terminate($process, 9);
}

/**
 * Acquire one of $max slots for $engine, waiting up to $waitSeconds.
 * Returns an opaque handle for fh_engine_slot_release(), or null when all slots stay busy.
 */
function fh_engine_slot_acquire(string $engine, int $max, int $waitSeconds)
{
    $engine = preg_replace('/[^a-z0-9_]/', '', strtolower($engine)) ?: 'engine';
    $max = max(1, $max);
    $dir = fh_storage_dir('locks');
    $deadline = microtime(true) + max(0, $waitSeconds);
    do {
        for ($slot = 1; $slot <= $max; $slot++) {
            $fh = @fopen("{$dir}/{$engine}_slot_{$slot}.lock", 'c');
            if ($fh === false) {
                continue;
            }
            if (flock($fh, LOCK_EX | LOCK_NB)) {
                return $fh;
            }
            fclose($fh);
        }
        usleep(200000);
    } while (microtime(true) < $deadline);
    return null;
}

function fh_engine_slot_release($handle): void
{
    if (is_resource($handle)) {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
}

/** Whether Ghostscript is usable (binary configured or found). */
function fh_ghostscript_available(): bool
{
    $gs = fh_ghostscript_path();
    return $gs !== '' && is_file($gs);
}

/**
 * Run Ghostscript.
 *   $args     arguments after the executable (do not include -dSAFER; it is always added)
 *   $options  secret_args: arguments written to a private @argfile (e.g. -sPDFPassword=...)
 *             outputs:     paths or glob patterns removed if the call fails or times out
 *             deadline:    absolute microtime() deadline shared by several calls (search)
 * Returns the fh_run_process() result for exit code 0.
 * Throws FhApiError engine_unavailable | server_busy | processing_timeout,
 * or RuntimeException($failMessage) for a non-zero exit (callers keep their messages).
 */
function fh_ghostscript_run(array $args, string $failMessage, array $options = []): array
{
    $gs = fh_ghostscript_path();
    if ($gs === '' || !is_file($gs)) {
        throw new FhApiError('engine_unavailable', ['engine' => 'ghostscript']);
    }
    $timeout = max(1, fh_env_int('GHOSTSCRIPT_TIMEOUT_SECONDS', 60));
    if (isset($options['deadline'])) {
        $remaining = (int)floor($options['deadline'] - microtime(true));
        if ($remaining < 1) {
            fh_remove_outputs($options['outputs'] ?? []);
            throw new FhApiError('processing_timeout', ['seconds' => $timeout]);
        }
        $timeout = min($timeout, $remaining);
    }
    $slot = fh_engine_slot_acquire('ghostscript', fh_env_int('GHOSTSCRIPT_MAX_CONCURRENT', 2), fh_env_int('GHOSTSCRIPT_QUEUE_WAIT_SECONDS', 15));
    if ($slot === null) {
        throw new FhApiError('server_busy');
    }
    $argFile = null;
    try {
        $argv = [$gs, '-dSAFER'];
        if (!empty($options['secret_args'])) {
            $argFile = fh_write_private_argfile($options['secret_args']);
            $argv[] = '@' . $argFile;
        }
        $argv = array_merge($argv, array_values($args));
        $result = fh_run_process($argv, $timeout);
    } finally {
        if ($argFile !== null) {
            fh_secure_unlink($argFile);
        }
        fh_engine_slot_release($slot);
    }
    if ($result['timed_out']) {
        fh_remove_outputs($options['outputs'] ?? []);
        error_log('[fileaholic] Ghostscript timed out after ' . $timeout . ' s');
        throw new FhApiError('processing_timeout', ['seconds' => fh_env_int('GHOSTSCRIPT_TIMEOUT_SECONDS', 60)]);
    }
    if ($result['exit'] !== 0) {
        fh_remove_outputs($options['outputs'] ?? []);
        error_log('[fileaholic] Ghostscript exit ' . var_export($result['exit'], true) . ': ' . substr(fh_strip_paths($result['stderr'] . ' ' . $result['stdout']), 0, 300));
        throw new RuntimeException($failMessage);
    }
    return $result;
}

/**
 * Write arguments to a temp file readable only by the PHP user, one per line,
 * for Ghostscript's @file option, so secrets never appear in the process list.
 * Values are double-quoted (Ghostscript's argument-file quoting keeps spaces);
 * quotes, backslashes and line breaks are refused because their escaping inside
 * argument files differs between Ghostscript versions.
 */
function fh_write_private_argfile(array $args): string
{
    $lines = [];
    foreach ($args as $arg) {
        $arg = (string)$arg;
        if (preg_match('/["\\\\\r\n\x00]/', $arg)) {
            throw new FhApiError('password_invalid');
        }
        $eq = strpos($arg, '=');
        $lines[] = $eq === false ? '"' . $arg . '"' : substr($arg, 0, $eq + 1) . '"' . substr($arg, $eq + 1) . '"';
    }
    $path = fh_temp_path('gsargs', 'txt');
    $fh = @fopen($path, 'x');
    if ($fh === false) {
        throw new RuntimeException('Unable to prepare PDF output.');
    }
    @chmod($path, 0600);
    fwrite($fh, implode("\n", $lines) . "\n");
    fclose($fh);
    return $path;
}

/** Overwrite then delete a small secret file. */
function fh_secure_unlink(string $path): void
{
    if (is_file($path)) {
        $size = (int)@filesize($path);
        if ($size > 0 && $size < 1048576) {
            @file_put_contents($path, str_repeat("\0", $size));
        }
        @unlink($path);
    }
}

/** Remove partial outputs (paths or glob patterns), only inside storage. */
function fh_remove_outputs(array $paths): void
{
    $root = str_replace('\\', '/', fh_storage_root()) . '/';
    foreach ($paths as $pattern) {
        $pattern = str_replace('\\', '/', (string)$pattern);
        $matches = (strpbrk($pattern, '*?[') !== false) ? (glob($pattern) ?: []) : [$pattern];
        foreach ($matches as $file) {
            $file = str_replace('\\', '/', $file);
            if (strncasecmp($file, $root, strlen($root)) === 0 && is_file($file)) {
                @unlink($file);
            }
        }
    }
}
