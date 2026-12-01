<?php
/**
 * Outgoing e-mail.
 *
 * MAIL_TRANSPORT:
 *   smtp      send via SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS (default when SMTP_HOST is set)
 *   log       development only: write the message to <storage>/logs/mail.log instead of sending
 *   disabled  do not send (registration still succeeds; users can request a new code later)
 *
 * SMTP calls use a short timeout (MAIL_TIMEOUT_SECONDS, default 10) so an
 * unreachable mail server can never hang registration.
 */

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception as MailException;

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/../vendor/autoload.php';

function fh_mail_transport(): string
{
    $transport = strtolower((string)fh_env('MAIL_TRANSPORT', ''));
    if ($transport === '') {
        $transport = fh_env('SMTP_HOST') ? 'smtp' : (fh_is_production() ? 'disabled' : 'log');
    }
    if ($transport === 'log' && fh_is_production()) {
        error_log('[fileaholic] MAIL_TRANSPORT=log is not allowed in production; mail disabled.');
        return 'disabled';
    }
    return in_array($transport, ['brevo', 'smtp', 'log', 'disabled'], true) ? $transport : 'disabled';
}

function fh_app_name(): string
{
    return (string)fh_env('APP_NAME', 'Fileaholic');
}

function fh_send_brevo_mail(
    string $toEmail,
    string $toName,
    string $subject,
    string $html,
    string $text
): bool {
    $apiKey = (string) fh_env('BREVO_API_KEY', '');

    if ($apiKey === '') {
        error_log('[fileaholic] BREVO_API_KEY is missing.');
        return false;
    }

    $payload = [
        'sender' => [
            'email' => (string) fh_env('SMTP_FROM_EMAIL', ''),
            'name' => (string) fh_env('SMTP_FROM_NAME', fh_app_name())
        ],
        'to' => [
            ['email' => $toEmail, 'name' => $toName]
        ],
        'subject' => $subject,
        'htmlContent' => $html,
        'textContent' => $text
    ];

    try {
        $curl = curl_init('https://api.brevo.com/v3/smtp/email');

        if ($curl === false) {
            return false;
        }

        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => [
                'api-key: ' . $apiKey,
                'Content-Type: application/json',
                'Accept: application/json'
            ],
            CURLOPT_POSTFIELDS => json_encode($payload, JSON_THROW_ON_ERROR),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 15
        ]);

        $response = curl_exec($curl);
        $status = curl_getinfo($curl, CURLINFO_HTTP_CODE);
        $error = curl_error($curl);
        curl_close($curl);

        if ($response !== false && $status === 201) {
            return true;
        }

        error_log('[fileaholic] Brevo API failed. HTTP ' . $status . ': ' . $error);
        return false;

    } catch (Throwable $e) {
        error_log('[fileaholic] Brevo API error: ' . $e->getMessage());
        return false;
    }
}

/** Send a message. Returns true when it was handed to the transport. Never throws. */
function fh_send_mail(string $toEmail, string $toName, string $subject, string $html, string $text, string $lang = FH_DEFAULT_LANGUAGE): bool
{
    $lang = fh_valid_language($lang) ?? FH_DEFAULT_LANGUAGE;
    $transport = fh_mail_transport();
     if ($transport === 'brevo') {
    return fh_send_brevo_mail(
        $toEmail,
        $toName,
        $subject,
        $html,
        $text
    );
}
    if ($transport === 'disabled') {
        error_log('[fileaholic] mail disabled; message to ' . $toEmail . ' not sent: ' . $subject);
        return false;
    }

    if ($transport === 'log') {
        try {
            $entry = sprintf("==== %s\nTo: %s <%s>\nSubject: %s\nLanguage: %s\n\n%s\n\n", date('c'), $toName, $toEmail, $subject, $lang, $text);
            return file_put_contents(fh_storage_dir('logs') . '/mail.log', $entry, FILE_APPEND | LOCK_EX) !== false;
        } catch (Throwable $e) {
            error_log('[fileaholic] mail log failed: ' . $e->getMessage());
            return false;
        }
    }

    $host = (string)fh_env('SMTP_HOST', '');
    $password = (string)fh_env('SMTP_PASS', '');
    if ($host === '') {
        error_log('[fileaholic] SMTP_HOST not configured; message not sent.');
        return false;
    }
    $port = fh_env_int('SMTP_PORT', 587);

    $mail = new PHPMailer(true);
    try {
        $mail->isSMTP();
        $mail->Host = $host;
        $mail->Port = $port;
        $mail->Timeout = max(2, fh_env_int('MAIL_TIMEOUT_SECONDS', 10));
        $mail->SMTPKeepAlive = false;
        $user = (string)fh_env('SMTP_USER', '');
        if ($user !== '') {
            $mail->SMTPAuth = true;
            $mail->Username = $user;
            $mail->Password = $password;
        }
        $secure = strtolower((string)fh_env('SMTP_SECURE', ''));
        if ($secure === 'ssl' || ($secure === '' && $port === 465)) {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        } elseif ($secure === 'tls' || ($secure === '' && $port === 587)) {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        }
        // UTF-8 throughout; fh_code_email() keeps HTML lines short so 8bit stays within RFC 5322 line limits.
        $mail->CharSet = PHPMailer::CHARSET_UTF8;
        $mail->addCustomHeader('Content-Language', $lang);
        $mail->setFrom((string)fh_env('SMTP_FROM_EMAIL', 'noreply@example.com'), (string)fh_env('SMTP_FROM_NAME', fh_app_name()));
        $mail->addAddress($toEmail, $toName);
        $mail->isHTML(true);
        $mail->Subject = $subject;
        $mail->Body = $html;
        $mail->AltBody = $text;
        $mail->send();
        return true;
    } catch (MailException $e) {
        error_log('[fileaholic] Mailer error: ' . $mail->ErrorInfo);
        return false;
    } catch (Throwable $e) {
        error_log('[fileaholic] Mailer error: ' . $e->getMessage());
        return false;
    }
}

/**
 * E-mail texts for one language (resources/mail/<lang>.php), English for missing keys.
 * @return array<string, string|array<string,string>>
 */
function fh_mail_strings(string $lang): array
{
    static $cache = [];
    $lang = fh_valid_language($lang) ?? FH_DEFAULT_LANGUAGE;
    if (!isset($cache[$lang])) {
        $dir = FH_BACKEND_DIR . '/resources/mail/';
        $en = require $dir . 'en.php';
        $own = $lang === 'en' ? [] : (is_file($dir . $lang . '.php') ? require $dir . $lang . '.php' : []);
        $cache[$lang] = array_merge($en, is_array($own) ? $own : []);
    }
    return $cache[$lang];
}

/** CLDR plural category for an integer (the forms the four interface languages use). */
function fh_plural_form(string $lang, int $n): string
{
    $n = abs($n);
    switch ($lang) {
        case 'ar':
            $mod = $n % 100;
            if ($n === 0) return 'zero';
            if ($n === 1) return 'one';
            if ($n === 2) return 'two';
            if ($mod >= 3 && $mod <= 10) return 'few';
            if ($mod >= 11) return 'many';
            return 'other';
        case 'fr':
            return $n <= 1 ? 'one' : 'other';
        default: // en, es
            return $n === 1 ? 'one' : 'other';
    }
}

/** One e-mail text with {placeholders} filled in (values are NOT escaped here). */
function fh_mail_text(string $lang, string $key, array $vars = []): string
{
    $strings = fh_mail_strings($lang);
    $value = $strings[$key] ?? $key;
    if (is_array($value)) {
        $value = $value[fh_plural_form($lang, (int)($vars['minutes'] ?? 0))] ?? $value['other'] ?? '';
    }
    return preg_replace_callback('/\{(\w+)\}/', static fn($m) => array_key_exists($m[1], $vars) ? (string)$vars[$m[1]] : $m[0], (string)$value);
}

/**
 * HTML + plain-text body for a one-time-code e-mail.
 * $kind: 'verify' | 'reset' | 'email_change'. Arabic is laid out right-to-left; the code is always
 * an isolated left-to-right block so its digits never reorder.
 *
 * @return array{0:string,1:string,2:string} [subject, html, text]
 */
function fh_code_email(string $lang, string $kind, string $toName, string $code, int $minutes): array
{
    $lang = fh_valid_language($lang) ?? FH_DEFAULT_LANGUAGE;
    $dir = fh_language_dir($lang);
    $align = $dir === 'rtl' ? 'right' : 'left';
    $appName = fh_app_name();
    $code = preg_replace('/\D/', '', $code); // codes are digits only; nothing else may reach the HTML
    $vars = ['app' => $appName, 'minutes' => $minutes];

    $subject = fh_mail_text($lang, "{$kind}.subject", $vars);
    $greetingText = fh_mail_text($lang, 'greeting', ['name' => $toName] + $vars);
    $lines = [
        'heading' => fh_mail_text($lang, "{$kind}.heading", $vars),
        'intro' => fh_mail_text($lang, "{$kind}.intro", $vars),
        'expires' => fh_mail_text($lang, 'expires', $vars),
        'ignore' => fh_mail_text($lang, 'ignore', $vars),
        'never_share' => fh_mail_text($lang, 'never_share', $vars),
        'signature' => fh_mail_text($lang, 'signature', $vars),
    ];

    $e = static fn(string $s): string => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    // The name is user input: escape it on its own, then place it in the escaped template.
    $greetingHtml = str_replace(
        $e('{name}'),
        '<bdi>' . $e($toName) . '</bdi>',
        $e(fh_mail_text($lang, 'greeting', ['name' => '{name}'] + $vars))
    );
    $font = $lang === 'ar'
        // Same sans-serif Arabic style as the website; mail clients rarely load web fonts,
        // so Segoe UI / Tahoma (both with Arabic glyphs) are the practical fallbacks.
        ? "'IBM Plex Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif"
        : "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
    $p = "margin:0 0 16px;font-size:16px;line-height:1.6;color:#1f2433;text-align:{$align}";
    $small = "margin:0 0 12px;font-size:14px;line-height:1.6;color:#5b6275;text-align:{$align}";

    $html = '<!DOCTYPE html>'
        . "\n" . '<html lang="' . $lang . '" dir="' . $dir . '">'
        . "\n" . '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . "\n" . '<title>' . $e($subject) . '</title></head>'
        . "\n" . '<body dir="' . $dir . '" style="margin:0;padding:0;background:#f4f5fb">'
        . "\n" . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fb">'
        . "\n" . '<tr><td align="center" style="padding:24px 12px">'
        . "\n" . '<table role="presentation" dir="' . $dir . '" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;font-family:' . $font . ';direction:' . $dir . '">'
        . "\n" . '<tr><td style="padding:28px 28px 8px;text-align:' . $align . '">'
        . "\n" . '<p style="margin:0 0 20px;font-size:20px;font-weight:bold;color:#4a3aff;text-align:' . $align . '" dir="ltr">' . $e($appName) . '</p>'
        . "\n" . '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.35;color:#1f2433;text-align:' . $align . '">' . $e($lines['heading']) . '</h1>'
        . "\n" . '<p style="' . $p . '">' . $greetingHtml . '</p>'
        . "\n" . '<p style="' . $p . '">' . $e($lines['intro']) . '</p>'
        . "\n" . '</td></tr>'
        . "\n" . '<tr><td align="center" style="padding:0 28px 8px">'
        . "\n" . '<p dir="ltr" lang="en" class="fh-code" style="direction:ltr;unicode-bidi:isolate;text-align:center;margin:0 0 20px;padding:14px 8px;border-radius:10px;background:#efedff;color:#1f2433;font-family:Consolas,Menlo,monospace;font-size:30px;font-weight:bold;letter-spacing:6px">'
        . $code . '</p>'
        . "\n" . '</td></tr>'
        . "\n" . '<tr><td style="padding:0 28px 24px;text-align:' . $align . '">'
        . "\n" . '<p style="' . $p . '">' . $e($lines['expires']) . '</p>'
        . "\n" . '<p style="' . $small . '">' . $e($lines['ignore']) . ' ' . $e($lines['never_share']) . '</p>'
        . "\n" . '<p style="' . $small . '">' . $e($lines['signature']) . '</p>'
        . "\n" . '</td></tr></table>'
        . "\n" . '</td></tr></table></body></html>';

    $text = $greetingText . "\n\n"
        . $lines['intro'] . "\n\n"
        . fh_mail_text($lang, 'code_line', ['code' => $code] + $vars) . "\n\n"
        . $lines['expires'] . "\n"
        . $lines['ignore'] . ' ' . $lines['never_share'] . "\n\n"
        . $lines['signature'];

    return [$subject, $html, $text];
}

/** $lang: from fh_mail_language() (account, then request, then Accept-Language, then English). */
function sendVerificationEmail($toEmail, $toName, $verificationCode, string $lang = FH_DEFAULT_LANGUAGE)
{
    $minutes = fh_env_int('VERIFICATION_CODE_TTL_MINUTES', 10);
    [$subject, $html, $text] = fh_code_email($lang, 'verify', (string)$toName, (string)$verificationCode, $minutes);
    return fh_send_mail((string)$toEmail, (string)$toName, $subject, $html, $text, $lang);
}

function sendPasswordResetEmail(string $toEmail, string $toName, string $code, string $lang = FH_DEFAULT_LANGUAGE): bool
{
    $minutes = fh_env_int('PASSWORD_RESET_TTL_MINUTES', 15);
    [$subject, $html, $text] = fh_code_email($lang, 'reset', $toName, $code, $minutes);
    return fh_send_mail($toEmail, $toName, $subject, $html, $text, $lang);
}
