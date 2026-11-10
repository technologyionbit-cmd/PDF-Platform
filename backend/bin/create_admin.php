<?php
/**
 * Create the first administrator, or promote an existing user.
 *
 *   php backend/bin/create_admin.php --email=admin@example.com --name="Site Admin"
 *
 * The password is read from the ADMIN_PASSWORD environment variable or prompted
 * for interactively; it is never accepted as a command-line argument (it would
 * end up in shell history). For an existing user the password is left unchanged
 * unless ADMIN_PASSWORD is set.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/../config/bootstrap.php';

$opts = getopt('', ['email:', 'name::']);
$email = strtolower(trim((string)($opts['email'] ?? '')));
$name = trim((string)($opts['name'] ?? 'Administrator'));
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Usage: php backend/bin/create_admin.php --email=you@example.com [--name=\"Your Name\"]\n");
    exit(1);
}

$pdo = fh_db();
$stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
$stmt->execute([$email]);
$existingId = $stmt->fetchColumn();

$password = (string)getenv('ADMIN_PASSWORD');
if ($password === '' && !$existingId) {
    fwrite(STDOUT, 'Password for ' . $email . ': ');
    if (DIRECTORY_SEPARATOR === '/') {
        system('stty -echo');
    }
    $password = trim((string)fgets(STDIN));
    if (DIRECTORY_SEPARATOR === '/') {
        system('stty echo');
    }
    fwrite(STDOUT, PHP_EOL);
}
if (!$existingId && (strlen($password) < 8 || strlen($password) > 72)) {
    fwrite(STDERR, "Password must be 8-72 characters.\n");
    exit(1);
}

if ($existingId) {
    $sql = 'UPDATE users SET role = \'admin\', is_active = 1, email_verified = 1' . ($password !== '' ? ', password = ?' : '') . ' WHERE id = ?';
    $params = $password !== '' ? [password_hash($password, PASSWORD_DEFAULT), $existingId] : [$existingId];
    $pdo->prepare($sql)->execute($params);
    fwrite(STDOUT, "Promoted existing user #{$existingId} ({$email}) to admin.\n");
} else {
    $pdo->prepare('INSERT INTO users (name, email, password, role, email_verified, is_active) VALUES (?, ?, ?, \'admin\', 1, 1)')
        ->execute([$name, $email, password_hash($password, PASSWORD_DEFAULT)]);
    fwrite(STDOUT, 'Created admin user #' . $pdo->lastInsertId() . " ({$email}).\n");
}
