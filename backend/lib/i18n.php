<?php
/**
 * Interface languages on the server (Task 4 Phase 2).
 *
 * The frontend ships English, Arabic, French and Spanish. Each account may store
 * one of them in users.preferred_language (NULL = never chosen). The server uses
 * it for e-mails; the frontend restores it at login (account first, see
 * docs/FRONTEND_ARCHITECTURE.md "Language preference").
 *
 * Language for an e-mail, first match wins:
 *   1. the account's saved language
 *   2. the language the page sent with the request ("language" field)
 *   3. the browser's Accept-Language header
 *   4. English
 */

const FH_LANGUAGES = ['en', 'ar', 'fr', 'es'];
const FH_DEFAULT_LANGUAGE = 'en';
const FH_RTL_LANGUAGES = ['ar'];

/** The code if it is a supported language, otherwise null. Exact, lower-case codes only. */
function fh_valid_language($value): ?string
{
    return is_string($value) && in_array($value, FH_LANGUAGES, true) ? $value : null;
}

function fh_language_dir(string $lang): string
{
    return in_array($lang, FH_RTL_LANGUAGES, true) ? 'rtl' : 'ltr';
}

/**
 * The optional "language" request field (form field or JSON key).
 * Missing or empty: null. Present but unsupported: 400 language_invalid.
 */
function fh_request_language(?array $json = null, string $key = 'language'): ?string
{
    $raw = $json !== null ? ($json[$key] ?? null) : ($_POST[$key] ?? null);
    if ($raw === null || $raw === '') {
        return null;
    }
    $lang = fh_valid_language($raw);
    if ($lang === null) {
        fh_api_error('language_invalid');
    }
    return $lang;
}

/** Best supported language from an Accept-Language header (q-values honoured), or null. */
function fh_accept_language(?string $header = null): ?string
{
    $header = $header ?? (string)($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '');
    if ($header === '' || strlen($header) > 1000) {
        return null;
    }
    $best = null;
    $bestQ = 0.0;
    foreach (explode(',', $header) as $i => $part) {
        $pieces = explode(';', trim($part));
        $tag = strtolower(trim($pieces[0]));
        $q = 1.0;
        foreach (array_slice($pieces, 1) as $param) {
            if (preg_match('/^\s*q\s*=\s*([01](?:\.\d{1,3})?)\s*$/i', $param, $m)) {
                $q = (float)$m[1];
            }
        }
        $lang = fh_valid_language(substr($tag, 0, 2));
        if ($lang === null || $q <= 0) {
            continue;
        }
        // Higher q wins; ties keep the earlier entry (header order is the browser's order).
        if ($q > $bestQ) {
            $best = $lang;
            $bestQ = $q;
        }
    }
    return $best;
}

/** Language for an e-mail to a user (see the order at the top of this file). */
function fh_mail_language(?string $accountLanguage, ?string $requestLanguage = null): string
{
    return fh_valid_language($accountLanguage)
        ?? fh_valid_language($requestLanguage)
        ?? fh_accept_language()
        ?? FH_DEFAULT_LANGUAGE;
}

/** True once bin/migrate.php has added users.preferred_language. */
function fh_language_column_exists(PDO $pdo): bool
{
    return fh_schema_has($pdo, 'users', 'preferred_language');
}

/** The account's saved language, or null (none saved, unknown user, or column not migrated yet). */
function fh_user_language(PDO $pdo, int $userId): ?string
{
    if (!fh_language_column_exists($pdo)) {
        return null;
    }
    try {
        $stmt = $pdo->prepare('SELECT preferred_language FROM users WHERE id = ?');
        $stmt->execute([$userId]);
        return fh_valid_language($stmt->fetchColumn());
    } catch (PDOException $e) {
        error_log('[fileaholic] reading preferred_language failed: ' . $e->getMessage());
        return null;
    }
}

/** Save (or clear, with null) the account's language. Returns false when it could not be stored. */
function fh_set_user_language(PDO $pdo, int $userId, ?string $lang): bool
{
    if (($lang !== null && fh_valid_language($lang) === null) || !fh_language_column_exists($pdo)) {
        return false;
    }
    try {
        $stmt = $pdo->prepare('UPDATE users SET preferred_language = ? WHERE id = ?');
        $stmt->execute([$lang, $userId]);
        return true;
    } catch (PDOException $e) {
        error_log('[fileaholic] saving preferred_language failed: ' . $e->getMessage());
        return false;
    }
}
