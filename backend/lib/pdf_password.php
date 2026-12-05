<?php
/**
 * Password check for PDFs protected with the standard security handler (ISO 32000-2, 7.6.4),
 * so Unlock PDF can refuse a wrong password before a job is created and tell it apart from
 * damaged files and processing failures. Input: FhPdfStructure::encryption().
 */

const FH_PDF_PASSWORD_OK = 'ok';
const FH_PDF_PASSWORD_WRONG = 'wrong';
/** Not the standard handler (e.g. certificate security) or an unknown revision. */
const FH_PDF_PASSWORD_UNSUPPORTED = 'unsupported';
/** The check needs the openssl extension (AES-256, revision 6), which is missing. */
const FH_PDF_PASSWORD_UNVERIFIED = 'unverified';

const FH_PDF_PASSWORD_PADDING = "\x28\xBF\x4E\x5E\x4E\x75\x8A\x41\x64\x00\x4E\x56\xFF\xFA\x01\x08"
    . "\x2E\x2E\x00\xB6\xD0\x68\x3E\x80\x2F\x0C\xA9\xFE\x64\x53\x69\x7A";

/** Whether $password opens the PDF as its user (open) or owner (permissions) password. */
function fh_pdf_password_check(array $encryption, string $password): string
{
    $revision = $encryption['r'];
    if ($encryption['filter'] !== 'Standard' || $revision < 2 || $revision > 6) {
        return FH_PDF_PASSWORD_UNSUPPORTED;
    }
    if ($revision === 6 && !function_exists('openssl_encrypt')) {
        return FH_PDF_PASSWORD_UNVERIFIED;
    }
    foreach (fh_pdf_password_candidates($password, $revision) as $candidate) {
        $matches = $revision >= 5
            ? fh_pdf_aes256_password_matches($encryption, $candidate)
            : fh_pdf_rc4_user_password_matches($encryption, $candidate)
                || fh_pdf_rc4_owner_password_matches($encryption, $candidate);
        if ($matches) {
            return FH_PDF_PASSWORD_OK;
        }
    }
    return FH_PDF_PASSWORD_WRONG;
}

/**
 * Byte forms of the typed (UTF-8) password. Revisions 2-4 use PDFDocEncoding, so a non-ASCII
 * password is also tried in Windows-1252; revisions 5-6 use UTF-8, at most 127 bytes.
 */
function fh_pdf_password_candidates(string $password, int $revision): array
{
    if ($revision >= 5) {
        return [substr($password, 0, 127)];
    }
    $candidates = [$password];
    if (preg_match('/[\x80-\xFF]/', $password) && function_exists('mb_convert_encoding')) {
        $legacy = mb_convert_encoding($password, 'Windows-1252', 'UTF-8');
        if (is_string($legacy) && $legacy !== $password) {
            $candidates[] = $legacy;
        }
    }
    return $candidates;
}

// ---------------------------------------------------------------- Revisions 2-4 (RC4 / AES-128)

function fh_pdf_rc4_key_length(array $encryption): int
{
    if ($encryption['r'] === 2) {
        return 5;
    }
    if ($encryption['v'] >= 4) {
        return 16;
    }
    return max(5, min(16, intdiv($encryption['length'], 8)));
}

/** Algorithm 2: the file key derived from a user password. */
function fh_pdf_rc4_file_key(array $encryption, string $password): string
{
    $keyLength = fh_pdf_rc4_key_length($encryption);
    $input = substr($password . FH_PDF_PASSWORD_PADDING, 0, 32)
        . substr($encryption['o'], 0, 32)
        . pack('V', $encryption['p'] & 0xFFFFFFFF)
        . $encryption['id'];
    if ($encryption['r'] >= 4 && !$encryption['encrypt_metadata']) {
        $input .= "\xFF\xFF\xFF\xFF";
    }
    $key = substr(md5($input, true), 0, $keyLength);
    if ($encryption['r'] >= 3) {
        for ($i = 0; $i < 50; $i++) {
            $key = substr(md5($key, true), 0, $keyLength);
        }
    }
    return $key;
}

/** Algorithms 4 and 5 (via 6): does $password produce the stored /U value? */
function fh_pdf_rc4_user_password_matches(array $encryption, string $password): bool
{
    $key = fh_pdf_rc4_file_key($encryption, $password);
    if ($encryption['r'] === 2) {
        return hash_equals(substr($encryption['u'], 0, 32), fh_pdf_rc4($key, FH_PDF_PASSWORD_PADDING));
    }
    $value = fh_pdf_rc4($key, md5(FH_PDF_PASSWORD_PADDING . $encryption['id'], true));
    for ($i = 1; $i <= 19; $i++) {
        $value = fh_pdf_rc4(fh_pdf_xor_key($key, $i), $value);
    }
    return hash_equals(substr($encryption['u'], 0, 16), $value);
}

/** Algorithm 7: decrypt /O with the owner password, then check the user password it yields. */
function fh_pdf_rc4_owner_password_matches(array $encryption, string $password): bool
{
    $keyLength = fh_pdf_rc4_key_length($encryption);
    $key = substr(md5(substr($password . FH_PDF_PASSWORD_PADDING, 0, 32), true), 0, $keyLength);
    $userPassword = substr($encryption['o'], 0, 32);
    if ($encryption['r'] === 2) {
        return fh_pdf_rc4_user_password_matches($encryption, fh_pdf_rc4($key, $userPassword));
    }
    for ($i = 0; $i < 50; $i++) {
        $key = substr(md5($key, true), 0, $keyLength);
    }
    for ($i = 19; $i >= 0; $i--) {
        $userPassword = fh_pdf_rc4(fh_pdf_xor_key($key, $i), $userPassword);
    }
    return fh_pdf_rc4_user_password_matches($encryption, $userPassword);
}

function fh_pdf_xor_key(string $key, int $value): string
{
    $out = '';
    for ($i = 0, $length = strlen($key); $i < $length; $i++) {
        $out .= chr(ord($key[$i]) ^ $value);
    }
    return $out;
}

/** RC4 (not offered by OpenSSL 3 without its legacy provider). */
function fh_pdf_rc4(string $key, string $data): string
{
    $state = range(0, 255);
    $keyLength = strlen($key);
    for ($i = 0, $j = 0; $i < 256; $i++) {
        $j = ($j + $state[$i] + ord($key[$i % $keyLength])) & 0xFF;
        [$state[$i], $state[$j]] = [$state[$j], $state[$i]];
    }
    $out = '';
    for ($k = 0, $i = 0, $j = 0, $length = strlen($data); $k < $length; $k++) {
        $i = ($i + 1) & 0xFF;
        $j = ($j + $state[$i]) & 0xFF;
        [$state[$i], $state[$j]] = [$state[$j], $state[$i]];
        $out .= chr(ord($data[$k]) ^ $state[($state[$i] + $state[$j]) & 0xFF]);
    }
    return $out;
}

// ---------------------------------------------------------------- Revisions 5-6 (AES-256)

/** Algorithms 11 and 12: user password against /U, owner password against /O. */
function fh_pdf_aes256_password_matches(array $encryption, string $password): bool
{
    $user = $encryption['u'];
    $owner = $encryption['o'];
    if (strlen($user) < 48 || strlen($owner) < 48) {
        return false;
    }
    $revision = $encryption['r'];
    if (hash_equals(substr($user, 0, 32), fh_pdf_aes256_hash($revision, $password, substr($user, 32, 8), ''))) {
        return true;
    }
    return hash_equals(substr($owner, 0, 32), fh_pdf_aes256_hash($revision, $password, substr($owner, 32, 8), substr($user, 0, 48)));
}

/** Algorithm 2.B (revision 6) or plain SHA-256 (revision 5). */
function fh_pdf_aes256_hash(int $revision, string $password, string $salt, string $userKey): string
{
    $hash = hash('sha256', $password . $salt . $userKey, true);
    if ($revision === 5) {
        return $hash;
    }
    $round = 0;
    do {
        $block = str_repeat($password . $hash . $userKey, 64);
        $encrypted = (string)openssl_encrypt($block, 'aes-128-cbc', substr($hash, 0, 16), OPENSSL_RAW_DATA | OPENSSL_ZERO_PADDING, substr($hash, 16, 16));
        $sum = 0;
        for ($i = 0; $i < 16; $i++) {
            $sum += ord($encrypted[$i]);
        }
        $hash = hash(['sha256', 'sha384', 'sha512'][$sum % 3], $encrypted, true);
        $round++;
    } while ($round < 64 || ord($encrypted[strlen($encrypted) - 1]) > $round - 32);
    return substr($hash, 0, 32);
}
