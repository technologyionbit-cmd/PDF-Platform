<?php
/**
 * Firebase Authentication ID-token verification without the Admin SDK.
 *
 * Implements Google's documented procedure for third-party JWT verification
 * (https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library):
 *   header:  alg = RS256, kid = one of Google's current securetoken public keys
 *   payload: aud = FIREBASE_PROJECT_ID, iss = https://securetoken.google.com/<project>,
 *            exp in the future, iat and auth_time in the past, sub non-empty
 *   signature verified with the matching X.509 certificate.
 *
 * Only FIREBASE_PROJECT_ID is required (no service-account secret).
 * Certificates are cached in <storage>/cache honouring Cache-Control max-age.
 */

const FH_FIREBASE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

class FhFirebaseTokenException extends RuntimeException
{
}

function fh_b64url_decode(string $data): string
{
    $decoded = base64_decode(strtr($data, '-_', '+/') . str_repeat('=', (4 - strlen($data) % 4) % 4), true);
    if ($decoded === false) {
        throw new FhFirebaseTokenException('Malformed token encoding.');
    }
    return $decoded;
}

/** @return array<string,string> kid => PEM certificate */
function fh_firebase_public_certs(bool $forceRefresh = false): array
{
    $cacheFile = fh_storage_dir('cache') . '/firebase_certs.json';
    if (!$forceRefresh && is_file($cacheFile)) {
        $cached = json_decode((string)file_get_contents($cacheFile), true);
        if (is_array($cached) && ($cached['expires'] ?? 0) > time() && is_array($cached['certs'] ?? null)) {
            return $cached['certs'];
        }
    }
    if (!function_exists('curl_init')) {
        throw new FhFirebaseTokenException('The PHP curl extension is required for Google sign-in.');
    }
    $headers = [];
    $ch = curl_init(FH_FIREBASE_CERTS_URL);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_HEADERFUNCTION => function ($curl, $line) use (&$headers) {
            $parts = explode(':', $line, 2);
            if (count($parts) === 2) {
                $headers[strtolower(trim($parts[0]))] = trim($parts[1]);
            }
            return strlen($line);
        },
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    if (PHP_VERSION_ID < 80000) {
        curl_close($ch);
    }
    if ($body === false || $status !== 200) {
        throw new FhFirebaseTokenException('Unable to fetch Google public keys' . ($error ? ': ' . $error : '') . '.');
    }
    $certs = json_decode((string)$body, true);
    if (!is_array($certs) || !$certs) {
        throw new FhFirebaseTokenException('Invalid Google public key response.');
    }
    $maxAge = 3600;
    if (isset($headers['cache-control']) && preg_match('/max-age=(\d+)/', $headers['cache-control'], $m)) {
        $maxAge = (int)$m[1];
    }
    @file_put_contents($cacheFile, json_encode(['expires' => time() + $maxAge, 'certs' => $certs]), LOCK_EX);
    return $certs;
}

/**
 * Verify a Firebase ID token and return its claims.
 * $certs may be injected for testing; otherwise Google's keys are used.
 *
 * @throws FhFirebaseTokenException
 */
function fh_verify_firebase_id_token(string $idToken, string $projectId, ?array $certs = null, ?int $now = null): array
{
    $now ??= time();
    $leeway = 60;
    if ($projectId === '') {
        throw new FhFirebaseTokenException('FIREBASE_PROJECT_ID is not configured.');
    }
    $parts = explode('.', $idToken);
    if (count($parts) !== 3) {
        throw new FhFirebaseTokenException('Malformed token.');
    }
    [$h64, $p64, $s64] = $parts;
    $header = json_decode(fh_b64url_decode($h64), true);
    $payload = json_decode(fh_b64url_decode($p64), true);
    $signature = fh_b64url_decode($s64);
    if (!is_array($header) || !is_array($payload)) {
        throw new FhFirebaseTokenException('Malformed token.');
    }
    if (($header['alg'] ?? '') !== 'RS256') {
        throw new FhFirebaseTokenException('Unexpected token algorithm.');
    }
    $kid = (string)($header['kid'] ?? '');
    $usingGoogle = $certs === null;
    $certs ??= fh_firebase_public_certs();
    if (!isset($certs[$kid]) && $usingGoogle) {
        $certs = fh_firebase_public_certs(true); // keys rotate; refresh once
    }
    if ($kid === '' || !isset($certs[$kid])) {
        throw new FhFirebaseTokenException('Token signed with an unknown key.');
    }
    $publicKey = openssl_pkey_get_public($certs[$kid]);
    if ($publicKey === false) {
        throw new FhFirebaseTokenException('Invalid signing certificate.');
    }
    if (openssl_verify($h64 . '.' . $p64, $signature, $publicKey, OPENSSL_ALGO_SHA256) !== 1) {
        throw new FhFirebaseTokenException('Invalid token signature.');
    }
    if (($payload['aud'] ?? null) !== $projectId) {
        throw new FhFirebaseTokenException('Token audience mismatch.');
    }
    if (($payload['iss'] ?? null) !== 'https://securetoken.google.com/' . $projectId) {
        throw new FhFirebaseTokenException('Token issuer mismatch.');
    }
    if (!isset($payload['exp']) || (int)$payload['exp'] < $now - $leeway) {
        throw new FhFirebaseTokenException('Token has expired.');
    }
    if (!isset($payload['iat']) || (int)$payload['iat'] > $now + $leeway) {
        throw new FhFirebaseTokenException('Token issued in the future.');
    }
    if (isset($payload['auth_time']) && (int)$payload['auth_time'] > $now + $leeway) {
        throw new FhFirebaseTokenException('Invalid authentication time.');
    }
    if (!is_string($payload['sub'] ?? null) || $payload['sub'] === '' || strlen($payload['sub']) > 128) {
        throw new FhFirebaseTokenException('Invalid token subject.');
    }
    return $payload;
}
