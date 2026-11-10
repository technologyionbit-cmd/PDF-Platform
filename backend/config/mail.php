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
    return in_array($transport, ['smtp', 'log', 'disabled'], true) ? $transport : 'disabled';
}

function fh_app_name(): string
{
    return (string)fh_env('APP_NAME', 'Online PDF Platform');
}

/** Send a message. Returns true when it was handed to the transport. Never throws. */
function fh_send_mail(string $toEmail, string $toName, string $subject, string $html, string $text): bool
{
    $transport = fh_mail_transport();

    if ($transport === 'disabled') {
        error_log('[fileaholic] mail disabled; message to ' . $toEmail . ' not sent: ' . $subject);
        return false;
    }

    if ($transport === 'log') {
        try {
            $entry = sprintf("==== %s\nTo: %s <%s>\nSubject: %s\n\n%s\n\n", date('c'), $toName, $toEmail, $subject, $text);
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
        $mail->CharSet = 'UTF-8';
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

function fh_code_email(string $toName, string $intro, string $code, int $minutes): array
{
    $app = htmlspecialchars(fh_app_name(), ENT_QUOTES, 'UTF-8');
    $safeName = htmlspecialchars($toName, ENT_QUOTES, 'UTF-8');
    $safeIntro = htmlspecialchars($intro, ENT_QUOTES, 'UTF-8');
    $html = "<p>Hi {$safeName},</p><p>{$safeIntro}</p>"
        . "<p style=\"font-size:28px;letter-spacing:5px;font-weight:bold\">{$code}</p>"
        . "<p>This code expires in {$minutes} minutes. If you did not request it, you can ignore this e-mail.</p>"
        . "<p>{$app}</p>";
    $text = "Hi {$toName},\n\n{$intro}\n\nCode: {$code}\n\nThis code expires in {$minutes} minutes. If you did not request it, ignore this e-mail.\n\n" . fh_app_name();
    return [$html, $text];
}

function sendVerificationEmail($toEmail, $toName, $verificationCode)
{
    $minutes = fh_env_int('VERIFICATION_CODE_TTL_MINUTES', 10);
    [$html, $text] = fh_code_email((string)$toName, 'Use this code to verify your e-mail address:', (string)$verificationCode, $minutes);
    return fh_send_mail((string)$toEmail, (string)$toName, 'Verify your e-mail address', $html, $text);
}

function sendPasswordResetEmail(string $toEmail, string $toName, string $code): bool
{
    $minutes = fh_env_int('PASSWORD_RESET_TTL_MINUTES', 15);
    [$html, $text] = fh_code_email($toName, 'Use this code to reset your password:', $code, $minutes);
    return fh_send_mail($toEmail, $toName, 'Reset your password', $html, $text);
}
