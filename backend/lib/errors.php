<?php
/**
 * Stable, machine-readable API error codes (Task 4).
 *
 * Every failed JSON response carries:
 *   message       English text (unchanged, kept for backward compatibility)
 *   error_code    stable identifier, e.g. "upload_too_large" (frontend translates by code)
 *   error_params  optional values for the translation, e.g. {"mb": 50}
 *
 * New code paths call fh_api_error() with an explicit code. Existing endpoints keep
 * their English messages; fh_api_output_filter() (installed by fh_send_api_headers)
 * derives the code from the message through FH_ERROR_PATTERNS, so every endpoint
 * returns a code without rewriting each throw site. Codes are part of the public API:
 * never rename one, only add new ones.
 */

/** code => [HTTP status for explicit use, canonical English template] */
const FH_ERROR_CODES = [
    // Request / generic
    'method_not_allowed' => [405, 'This request method is not allowed.'],
    'origin_not_allowed' => [403, 'Request origin is not allowed.'],
    'csrf_required' => [403, 'This request could not be verified. Reload the page and try again.'],
    'invalid_request' => [400, 'The request is invalid.'],
    'endpoint_disabled' => [410, 'This feature is no longer available.'],
    'not_found' => [404, 'File not found or permission denied.'],
    'server_error' => [500, 'An error occurred. Please try again later.'],
    'server_misconfigured' => [500, 'The server is not configured correctly for this feature.'],
    'storage_failed' => [500, 'The file could not be stored on the server.'],
    'processing_failed' => [500, 'The file could not be processed.'],
    'unknown_error' => [500, 'The request could not be processed.'],
    // Authentication / account
    'auth_required' => [401, 'Unauthorized: Invalid or expired session.'],
    'admin_required' => [403, 'Forbidden: Admin access required.'],
    'invalid_credentials' => [401, 'Invalid email or password.'],
    'email_not_verified' => [403, 'Please verify your email address before logging in.'],
    'account_disabled' => [403, 'Your account has been disabled.'],
    'fields_required' => [400, 'Please fill in all required fields.'],
    'email_taken' => [409, 'Email is already registered.'],
    'email_invalid' => [400, 'Invalid email address.'],
    'password_policy' => [400, 'Password must be between 8 and 72 characters.'],
    'name_invalid' => [400, 'Name is required.'],
    'passwords_mismatch' => [400, 'Passwords do not match.'],
    'code_invalid' => [400, 'Invalid verification code. {attempts} attempt(s) left.'],
    'code_invalid_or_expired' => [400, 'Invalid or expired verification code.'],
    'code_attempts_exceeded' => [429, 'Too many incorrect attempts. Please request a new code.'],
    'already_verified' => [400, 'This email address is already verified. You can log in.'],
    'resend_cooldown' => [429, 'Please wait {seconds} seconds before requesting a new code.'],
    'mail_failed' => [503, 'The verification email could not be sent right now. Please try again later.'],
    'google_not_configured' => [503, 'Google sign-in is not configured on this server.'],
    'google_failed' => [401, 'Google sign-in could not be verified. Please try again.'],
    'google_account_conflict' => [409, 'This email is linked to a different Google account.'],
    'self_action_forbidden' => [400, 'You cannot change your own account this way.'],
    'target_user_disabled' => [400, 'Cannot send notification to a disabled user.'],
    'language_invalid' => [400, 'This language is not supported.'],
    'preference_not_saved' => [503, 'Your preference could not be saved right now. Please try again later.'],
    // Account self-service (Task 6)
    'current_password_wrong' => [400, 'Your current password is incorrect.'],
    'confirmation_mismatch' => [400, 'The confirmation does not match your e-mail address.'],
    'last_admin' => [409, 'You are the only administrator. Make another user an administrator before deleting your account.'],
    'email_change_none' => [409, 'There is no pending e-mail change.'],
    'account_deleted' => [400, 'This account has been deleted.'],
    // Rate limiting / quotas
    'rate_limited' => [429, 'Too many attempts. Please try again later.'],
    'job_limit_hourly' => [429, 'You have reached the limit of {limit} processing jobs per hour. Please try again in {minutes} minute(s).'],
    'job_limit_concurrent' => [429, 'You already have {limit} file(s) processing. Please wait for them to finish.'],
    'ip_rate_limited' => [429, 'Too many processing requests from your network. Please try again in {minutes} minute(s).'],
    'quota_exceeded' => [507, 'Your storage is full ({used_mb} MB of {quota_mb} MB used). Delete files in My Files to free up space.'],
    'server_busy' => [503, 'The server is busy processing other files. Please try again in a moment.'],
    'processing_timeout' => [504, 'Processing took too long and was stopped (limit {seconds} seconds). Try a smaller file.'],
    // Uploads
    'upload_missing' => [400, 'No file was uploaded.'],
    'upload_count' => [400, 'Please select the required number of files for this tool.'],
    'upload_too_large' => [413, 'The file exceeds the {mb} MB limit.'],
    'upload_too_large_server' => [413, 'The upload is larger than the server allows.'],
    'upload_partial' => [400, 'The file was only partially uploaded. Please try again.'],
    'upload_failed' => [400, 'The file could not be uploaded.'],
    'file_empty' => [400, 'The uploaded file is empty.'],
    'too_many_files' => [400, 'Too many files (maximum {max}).'],
    'file_type_unsupported' => [400, 'Unsupported file type.'],
    'pdf_invalid' => [400, 'The file is not a valid PDF document.'],
    'pdf_damaged' => [400, 'The PDF appears to be damaged and cannot be processed.'],
    'pdf_no_pages' => [400, 'The PDF does not contain any pages.'],
    'pdf_encrypted' => [400, 'This PDF is password-protected. Please unlock it first.'],
    'pdf_page_limit' => [400, 'The PDF must not contain more than {max} pages.'],
    'image_invalid' => [400, 'The file is not a valid image.'],
    'image_too_large' => [400, 'The image dimensions are too large.'],
    'office_invalid' => [400, 'The document is not a valid Office file.'],
    // Tool options / validation
    'page_selection_invalid' => [400, 'The page selection is not valid for this PDF.'],
    'page_not_found' => [400, 'Page {page} does not exist.'],
    'option_invalid' => [400, 'One of the settings is not valid.'],
    'text_unsupported_chars' => [400, 'The text contains characters that cannot be displayed in the PDF: {chars}. Remove them and try again.'],
    'search_term_invalid' => [400, 'Please enter a valid word or phrase to search for.'],
    'password_required' => [400, 'Please enter a password.'],
    'password_invalid' => [400, 'This password cannot be used.'],
    'password_wrong' => [400, 'Unable to unlock the PDF with the supplied password.'],
    'pdf_not_encrypted' => [400, 'This PDF is not password-protected, so there is nothing to unlock.'],
    'pdf_encryption_unsupported' => [400, 'This PDF uses a type of protection that cannot be removed with a password.'],
    'unlock_failed' => [400, 'The PDF could not be unlocked. It may be damaged or use unsupported features.'],
    'all_pages_blank' => [400, 'Every page was detected as blank. No empty PDF was created.'],
    'no_blank_pages' => [400, 'No visually blank pages were found. No replacement PDF was created.'],
    'no_matches' => [400, 'No matches were found in the extracted PDF text.'],
    // External engines (Ghostscript, ConvertAPI)
    'engine_unavailable' => [503, 'Ghostscript was not found.'],
    'engine_not_configured' => [503, 'Conversion service is not configured.'],
    'engine_unreachable' => [502, 'Unable to contact the conversion service.'],
    'engine_failed' => [502, 'The processing engine could not convert this file.'],
];

/**
 * Ordered message patterns => code (first match wins, case-insensitive, anchored).
 * Named groups become error_params. Keep specific patterns before generic ones.
 */
const FH_ERROR_PATTERNS = [
    // Request / auth
    ['^Request origin is not allowed', 'origin_not_allowed'],
    ['^(Only (GET|POST) requests are allowed|Method not allowed)', 'method_not_allowed'],
    ['^This feature is no longer available', 'endpoint_disabled'],
    ['^Unauthorized', 'auth_required'],
    ['^Forbidden: Admin access required', 'admin_required'],
    ['^Invalid email or password', 'invalid_credentials'],
    ['^Please verify your email address', 'email_not_verified'],
    ['^Your account has been disabled', 'account_disabled'],
    ['^(Email and password are required|Name, email,? and password are required|Email and verification code are required|Email, code and new password are required|Email is required|idToken is required)', 'fields_required'],
    ['^Email (is already registered|already exists)', 'email_taken'],
    ['^(Invalid email (format|address)|A valid email address is required)', 'email_invalid'],
    ['^Password must be', 'password_policy'],
    ['^Name is (too long|required)', 'name_invalid'],
    ['^Passwords do not match', 'passwords_mismatch'],
    ['^Invalid verification code\. (?P<attempts>\d+) attempt', 'code_invalid'],
    ['^(Invalid or expired (verification|reset) code|Verification code has expired)', 'code_invalid_or_expired'],
    ['^Too many incorrect attempts', 'code_attempts_exceeded'],
    ['^This email address is already verified', 'already_verified'],
    ['^Please wait (?P<seconds>\d+) seconds?', 'resend_cooldown'],
    ['^The verification email could not be sent', 'mail_failed'],
    ['^Google sign-in is not configured', 'google_not_configured'],
    ['^This email is linked to a different Google account', 'google_account_conflict'],
    ['^(Google sign-in (could not be verified|failed)|Your Google (account has no email|email address is not verified))', 'google_failed'],
    ['^You cannot (disable your own account|change your own role|remove your own admin role)', 'self_action_forbidden'],
    ['^Cannot send notification to a disabled user', 'target_user_disabled'],
    ['^This language is not supported', 'language_invalid'],
    ['^Your preference could not be saved', 'preference_not_saved'],
    ['^(File not found|User not found|Not found)', 'not_found'],
    // Rate limits / quotas / capacity (explicit codes normally; patterns keep them stable)
    ['^Too many (attempts|requests)', 'rate_limited'],
    ['^You have reached the limit of (?P<limit>\d+) processing jobs per hour\. Please try again in (?P<minutes>\d+)', 'job_limit_hourly'],
    ['^You already have (?P<limit>\d+) file\(s\) processing', 'job_limit_concurrent'],
    ['^Too many processing requests from your network\. Please try again in (?P<minutes>\d+)', 'ip_rate_limited'],
    ['^Your storage is full \((?P<used_mb>[\d.]+) MB of (?P<quota_mb>[\d.]+) MB', 'quota_exceeded'],
    ['^The server is busy', 'server_busy'],
    ['^Processing took too long and was stopped \(limit (?P<seconds>\d+) seconds\)', 'processing_timeout'],
    // External engines
    ['^(Ghostscript was not found|PDF (conversion|processing) is not available|PowerPoint conversion is not available|Server conversion support is unavailable|Service temporarily unavailable)', 'engine_unavailable'],
    ['^(Conversion service is not configured|API key is missing|Configuration file missing)', 'engine_not_configured'],
    ['^Unable to contact the (fallback )?conversion service', 'engine_unreachable'],
    ['^(Ghostscript (failed|could not|did not|produced)|The conversion service returned|ConvertAPI Error|API conversion failed|Conversion (fallback )?failed|The .+ could not be converted|Unable to convert the|Server error while converting|The processing engine could not)', 'engine_failed'],
    // Uploads
    ['^The upload is larger than the server allows|^The uploaded file is larger than the server allows', 'upload_too_large_server'],
    ['(?P<mb>\d+) MB limit', 'upload_too_large'],
    ['must not exceed (?P<mb>\d+) MB', 'upload_too_large'],
    ['must be (?P<mb>\d+) MB or smaller', 'upload_too_large'],
    ['^The file was only partially uploaded', 'upload_partial'],
    ['^The uploaded file is empty', 'file_empty'],
    ['^Too many files \(maximum (?P<max>\d+)\)', 'too_many_files'],
    ['^(No (PDF |Excel document |image )?files? (was |were )?uploaded|No (PDF file|Excel document|image files) (was|were) uploaded|No file was uploaded)', 'upload_missing'],
    ['^(Please (upload|select) (exactly|at least|one|a |1 )|Please select at least one image)', 'upload_count'],
    ['^(The file could not be uploaded|Invalid upload|Invalid uploaded file|File upload failed|One of the (PDF )?uploads failed|Failed to upload|The uploaded file could not be read|One of the uploaded files could not be processed|Uploaded file does not exist|The PDF upload failed)', 'upload_failed'],
    ['^This PDF is password-protected', 'pdf_encrypted'],
    ['^The PDF must not contain more than (?P<max>\d+) pages', 'pdf_page_limit'],
    ['^The PDF does not contain any (renderable )?pages', 'pdf_no_pages'],
    ['^The PDF (appears|could not be read)', 'pdf_damaged'],
    ['^(The (file|uploaded file|uploaded PDF) is not (a )?valid (PDF|PDF document)|Only valid PDF files|One of the uploaded files is not a valid PDF|The uploaded PDF is not valid)', 'pdf_invalid'],
    ['^(The (file|uploaded file|signature file) is not a valid image|One of the uploaded files is not a valid image|The image content does not match|The (PNG|JPEG) (image|signature) could not be decoded)', 'image_invalid'],
    ['^(The (signature )?image (dimensions are too large|contains too many pixels)|The signature image contains too many pixels|The (signature )?image dimensions are not supported)', 'image_too_large'],
    ['^(The document is (damaged|not a valid)|The uploaded file is not a valid PowerPoint|The CSV file must be plain text)', 'office_invalid'],
    ['^(Unsupported (file type|image format|document type)|Only .+ (are|is) supported|The first file must be a PDF)', 'file_type_unsupported'],
    // Tool options
    ['^Page (?P<page>\d+) does not exist', 'page_not_found'],
    ['^(Please enter a (valid )?word or phrase|The search term)', 'search_term_invalid'],
    ['^Please enter (a|the PDF) password', 'password_required'],
    ['^(The password|Passwords containing|Please use letters)', 'password_invalid'],
    ['^Unable to unlock the PDF with the supplied password', 'password_wrong'],
    ['^This PDF is not password-protected', 'pdf_not_encrypted'],
    ['^This PDF uses a type of protection that cannot be removed', 'pdf_encryption_unsupported'],
    ['^The PDF could not be unlocked', 'unlock_failed'],
    ['^Every page was detected as blank', 'all_pages_blank'],
    ['^No visually blank pages', 'no_blank_pages'],
    ['^No matches were found', 'no_matches'],
    ['^(Page (number|numbers|order|range|value)|Please (enter|specify) (a valid page|the page|at least one valid page|a new page order|a page order)|Invalid page (value|range)|Start page|End page|You cannot delete all pages|The page range is too large|The requested page range|Blank page count|Starting number|Please choose Before)', 'page_selection_invalid'],
    ['^(Invalid (rotation angle|signature position|page number position|resize mode)|Crop margins|Signature (width|size)|Watermark text|Please enter watermark text|Please provide at least one metadata field|Metadata (values|fields)|Please enter a valid page number and signature)', 'option_invalid'],
    // Generic request problems
    ['^(Invalid (JSON|input|user[ _]?id|user ID|file ID|file request|role|status|notification type)|\'?(user_id|is_active)\'? must|user_id, title|Title cannot|Message cannot)', 'invalid_request'],
    // Server faults
    ['(Composer autoload|FPDI is not installed|No program to run|The external program could not be started|extension is required|support is required|Storage directory is not writable|Font cache directory|Unknown (storage area|upload kind)|Tool not found or inactive)', 'server_misconfigured'],
    ['^(Unable to (store|save|create the upload)|Failed to save|Server error: unable to save|The (file|ZIP file) could not be stored|File registration failed)', 'storage_failed'],
    ['(could not be (created|stored|verified|prepared|inspected|processed|read)|^Unable to (prepare|process|create the ZIP|finalize|add page)|^Failed to (create PDF|build)|^Text (extracted|from page)|was not created|^A rendered PDF page|^The image dimensions are not supported|^The file could not be processed)', 'processing_failed'],
    ['^(An? .*error occurred|Failed to (create processing job|update)|Server Exception|The request could not be processed|Request failed|Something went wrong)', 'server_error'],
];

/** [code, params] for an English message; unknown_error when nothing matches. */
function fh_error_code_for_message(string $message): array
{
    $msg = trim($message);
    foreach (FH_ERROR_PATTERNS as [$pattern, $code]) {
        if (preg_match('~' . $pattern . '~i', $msg, $m)) {
            $params = [];
            foreach ($m as $k => $v) {
                if (is_string($k) && $v !== '') {
                    $params[$k] = is_numeric($v) ? $v + 0 : $v;
                }
            }
            return [$code, $params];
        }
    }
    return ['unknown_error', []];
}

/** English text for a code (placeholders filled from $params). */
function fh_error_message(string $code, array $params = []): string
{
    $template = FH_ERROR_CODES[$code][1] ?? FH_ERROR_CODES['unknown_error'][1];
    return preg_replace_callback('/\{(\w+)\}/', static fn($m) => array_key_exists($m[1], $params) ? (string)$params[$m[1]] : $m[0], $template);
}

/** An error with a stable code. Its message is the English template (safe to show). */
class FhApiError extends FhUserError
{
    public string $errorCode;
    public array $params;
    public int $status;

    public function __construct(string $code, array $params = [], ?int $status = null, ?string $message = null)
    {
        $this->errorCode = isset(FH_ERROR_CODES[$code]) ? $code : 'unknown_error';
        $this->params = $params;
        $this->status = $status ?? FH_ERROR_CODES[$this->errorCode][0];
        parent::__construct($message ?? fh_error_message($this->errorCode, $params));
        // Legacy endpoints catch Throwable and print only the message; the output filter
        // uses this to restore the exact code, params and HTTP status.
        $GLOBALS['fh_last_api_error'] = $this;
    }
}

/** Respond with an explicit error code and exit. Extra $data keys are merged into the JSON. */
function fh_api_error(string $code, array $params = [], ?int $status = null, ?string $message = null, array $data = []): void
{
    $e = new FhApiError($code, $params, $status, $message);
    fh_json_exit(false, $e->getMessage(), array_merge($data, ['error_code' => $e->errorCode] + ($params ? ['error_params' => $params] : [])), $e->status);
}

/**
 * Output-buffer callback for JSON API responses: a failure without error_code
 * gets one derived from its English message. Never throws, never alters
 * successful responses or non-JSON bodies.
 */
function fh_api_output_filter(string $buffer, int $phase): string
{
    if (!($phase & PHP_OUTPUT_HANDLER_FINAL) && !($phase & PHP_OUTPUT_HANDLER_END)) {
        return $buffer;
    }
    try {
        if ($buffer === '' || $buffer[0] !== '{') {
            return $buffer;
        }
        $isJson = false;
        foreach (headers_list() as $h) {
            if (stripos($h, 'Content-Type:') === 0) {
                $isJson = stripos($h, 'application/json') !== false;
            }
        }
        if (!$isJson) {
            return $buffer;
        }
        $data = json_decode($buffer, true);
        if (!is_array($data) || ($data['success'] ?? null) !== false || isset($data['error_code'])) {
            return $buffer;
        }
        $last = $GLOBALS['fh_last_api_error'] ?? null;
        if ($last instanceof FhApiError && trim((string)($data['message'] ?? '')) === trim($last->getMessage())) {
            [$code, $params] = [$last->errorCode, $last->params];
            if (!headers_sent()) {
                http_response_code($last->status);
                if ($last->status === 429 && isset($last->params['retry_after'])) {
                    header('Retry-After: ' . (int)$last->params['retry_after']);
                }
            }
        } else {
            [$code, $params] = fh_error_code_for_message((string)($data['message'] ?? ''));
            // Legacy endpoints answer every caught exception with 500, including problems
            // with the user's input (e.g. merge + an encrypted PDF). When the derived code
            // is a client error, use its canonical 4xx status; real server faults stay 500.
            $canonical = FH_ERROR_CODES[$code][0] ?? 500;
            if (!headers_sent() && http_response_code() === 500 && $canonical >= 400 && $canonical < 500) {
                http_response_code($canonical);
            }
        }
        $data['error_code'] = $code;
        if ($params) {
            $data['error_params'] = $params;
        }
        $encoded = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        return $encoded === false ? $buffer : $encoded;
    } catch (Throwable $e) {
        return $buffer;
    }
}
