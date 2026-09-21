<?php
// backend/config/mail.php

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception;

require_once __DIR__ . '/../vendor/autoload.php';

function sendVerificationEmail($toEmail, $toName, $verificationCode) {
    // -------------------------------------------------------------------------
    // SMTP CONFIGURATION
    // -------------------------------------------------------------------------
    // Set these via environment variables in Windows/XAMPP.
    // DO NOT hardcode your SMTP_PASS (API Token) here.
    // -------------------------------------------------------------------------
    $host       = getenv('SMTP_HOST') ?: 'live.smtp.mailtrap.io';
    $port       = getenv('SMTP_PORT') ?: 587;
    $username   = getenv('SMTP_USER') ?: 'api';
    $password   = getenv('SMTP_PASS'); 
    $fromEmail  = getenv('SMTP_FROM_EMAIL') ?: 'noreply@onlinepdfplatform.com';
    $fromName   = getenv('SMTP_FROM_NAME') ?: 'Online PDF Platform';

    $mail = new PHPMailer(true);

    try {
        // Server settings
        $mail->isSMTP();
        $mail->Host       = $host;
        $mail->SMTPAuth   = true;
        $mail->Username   = $username;
        $mail->Password   = $password;
        // Check if encryption is needed based on port
        if ($port == 465) {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        } elseif ($port == 587) {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        }
        $mail->Port       = $port;

        // Recipients
        $mail->setFrom($fromEmail, $fromName);
        $mail->addAddress($toEmail, $toName);

        // Content
        $mail->isHTML(true);
        $mail->Subject = 'Verify Your Email Address';
        $mail->Body    = "
            <h2>Welcome to Online PDF Platform!</h2>
            <p>Hi {$toName},</p>
            <p>Thank you for signing up. Please verify your email address by entering the following 6-digit code:</p>
            <h1 style='font-size: 32px; letter-spacing: 5px; color: #4F46E5; background: #F3F4F6; padding: 10px; display: inline-block; border-radius: 5px;'>
                {$verificationCode}
            </h1>
            <p>This code will expire in 10 minutes.</p>
            <p>If you did not sign up for this account, please ignore this email.</p>
            <br>
            <p>Thanks,<br>The Online PDF Platform Team</p>
        ";
        $mail->AltBody = "Hi {$toName},\n\nYour verification code is: {$verificationCode}\n\nThis code will expire in 10 minutes.\n\nThanks,\nOnline PDF Platform Team";

        $mail->send();
        return true;
    } catch (Exception $e) {
        error_log("Message could not be sent. Mailer Error: {$mail->ErrorInfo}");
        return false;
    }
}
