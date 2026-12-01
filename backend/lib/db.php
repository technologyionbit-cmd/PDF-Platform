<?php
/**
 * Database connection built from environment configuration.
 */

function fh_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = (string)fh_env('DB_HOST', '127.0.0.1');
    $port = (string)fh_env('DB_PORT', '3306');
    $name = (string)fh_env('DB_NAME', 'online_pdf_platform');
    $user = (string)fh_env('DB_USER', 'root');
    $pass = (string)fh_env('DB_PASSWORD', '');

    $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";

  $options = [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => true,
];

if ($host === 'gateway01.ap-northeast-1.prod.aws.tidbcloud.com') {
    $options[PDO::MYSQL_ATTR_SSL_CA] = '/etc/ssl/certs/ca-certificates.crt';
    $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = true;
}

$pdo = new PDO($dsn, $user, $pass, $options);
    // Keep SQL NOW() consistent with PHP-generated timestamps.
    $offset = (new DateTime('now'))->format('P');
    $pdo->exec("SET time_zone = " . $pdo->quote($offset));

    return $pdo;
}
