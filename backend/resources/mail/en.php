<?php
/**
 * E-mail texts, English (reference language). See config/mail.php.
 * Placeholders: {name} {app} {minutes} {code}. Plural values: one / other
 * (Arabic also uses zero / two / few / many), chosen by fh_plural_form().
 * Every language file must define exactly the same keys and placeholders.
 */
return [
    'verify.subject' => 'Verify your e-mail address',
    'verify.heading' => 'Verify your e-mail address',
    'verify.intro' => 'Use this code to verify your e-mail address:',
    'reset.subject' => 'Reset your password',
    'reset.heading' => 'Reset your password',
    'reset.intro' => 'Use this code to reset your password:',
    'email_change.subject' => 'Confirm your new e-mail address',
    'email_change.heading' => 'Confirm your new e-mail address',
    'email_change.intro' => 'An administrator changed the e-mail address of your {app} account to this address. To confirm it, sign in with your current address and enter this code on your Account page. Until then, your current address stays active.',
    'greeting' => 'Hi {name},',
    'code_line' => 'Code: {code}',
    'expires' => [
        'one' => 'This code expires in {minutes} minute.',
        'other' => 'This code expires in {minutes} minutes.',
    ],
    'ignore' => 'If you did not request it, you can ignore this e-mail.',
    'never_share' => 'Never share this code with anyone. {app} will never ask you for it.',
    'signature' => 'The {app} team',
];
