# API Error Codes (Task 4)

Every failed JSON response from `backend/api/*.php` has this shape:

```json
{ "success": false, "message": "The file exceeds the 50 MB limit.", "error_code": "upload_too_large", "error_params": { "mb": 50 } }
```

- `message`: English text, unchanged from earlier versions (backward compatible).
- `error_code`: stable identifier. **Never renamed or removed**; new codes may be added.
- `error_params`: optional values used in the text (numbers or short strings).

The frontend translates by code (`errc.<code>` keys in `frontend/src/i18n/locales/*.js`).
English pages show the server's own `message` (most specific); other languages
use an exact catalogued translation of the message when one exists, otherwise
the translation of the code. Codes and parameters are checked against all four
locales by the `phase1` test suite.

New code paths call `fh_api_error($code, $params)` or throw
`new FhApiError($code, $params)`. Older endpoints keep their English messages;
`fh_api_output_filter()` (installed by `fh_send_api_headers()`) derives the
code from the message through `FH_ERROR_PATTERNS` in `backend/lib/errors.php`.
Every known backend failure message maps to a specific code (tested).

The HTTP status is the endpoint's own for legacy paths; the column below is the
status used by code paths that raise the error explicitly.

## Request / generic

| Code | HTTP | English text |
|---|---|---|
| `method_not_allowed` | 405 | This request method is not allowed. |
| `origin_not_allowed` | 403 | Request origin is not allowed. (`Origin`, `Sec-Fetch-Site` or `Referer` names an origin that is not trusted) |
| `csrf_required` | 403 | This request could not be verified. Reload the page and try again. (Phase 4: a POST with the session cookie but without `Origin`, `Sec-Fetch-Site`, `Referer` and without a valid `X-CSRF-Token`; see `docs/SECURITY_HEADERS.md` §7) |
| `invalid_request` | 400 | The request is invalid. |
| `endpoint_disabled` | 410 | This feature is no longer available. |
| `not_found` | 404 | File not found or permission denied. |
| `server_error` | 500 | An error occurred. Please try again later. |
| `server_misconfigured` | 500 | The server is not configured correctly for this feature. |
| `storage_failed` | 500 | The file could not be stored on the server. |
| `processing_failed` | 500 | The file could not be processed. |
| `unknown_error` | 500 | The request could not be processed. |

## Authentication / account

| Code | HTTP | English text |
|---|---|---|
| `auth_required` | 401 | Unauthorized: Invalid or expired session. |
| `admin_required` | 403 | Forbidden: Admin access required. |
| `invalid_credentials` | 401 | Invalid email or password. |
| `email_not_verified` | 403 | Please verify your email address before logging in. |
| `account_disabled` | 403 | Your account has been disabled. |
| `fields_required` | 400 | Please fill in all required fields. |
| `email_taken` | 409 | Email is already registered. |
| `email_invalid` | 400 | Invalid email address. |
| `password_policy` | 400 | Password must be between 8 and 72 characters. |
| `name_invalid` | 400 | Name is required. |
| `passwords_mismatch` | 400 | Passwords do not match. |
| `code_invalid` | 400 | Invalid verification code. {attempts} attempt(s) left. |
| `code_invalid_or_expired` | 400 | Invalid or expired verification code. |
| `code_attempts_exceeded` | 429 | Too many incorrect attempts. Please request a new code. |
| `already_verified` | 400 | This email address is already verified. You can log in. |
| `resend_cooldown` | 429 | Please wait {seconds} seconds before requesting a new code. |
| `mail_failed` | 503 | The verification email could not be sent right now. Please try again later. |
| `google_not_configured` | 503 | Google sign-in is not configured on this server. |
| `google_failed` | 401 | Google sign-in could not be verified. Please try again. |
| `google_account_conflict` | 409 | This email is linked to a different Google account. |
| `self_action_forbidden` | 400 | You cannot change your own account this way. |
| `target_user_disabled` | 400 | Cannot send notification to a disabled user. |
| `language_invalid` | 400 | This language is not supported. (Phase 2: `language` outside `en`, `ar`, `fr`, `es`; exact lower-case codes only) |
| `preference_not_saved` | 503 | Your preference could not be saved right now. Please try again later. (Phase 2) |

### `user_preferences.php` (Task 4 Phase 2)

| Request | Response |
|---|---|
| `GET` (session required) | `{ "preferences": { "language": "fr" \| null } }` |
| `POST` JSON `{ "language": "ar" }` | 200 with the value read back from the database; 400 `language_invalid` / `invalid_request`; 401 `auth_required`; 403 `origin_not_allowed` (untrusted Origin); 429 `rate_limited` (`PREFERENCES_MAX_PER_HOUR`, default 120); 503 `server_misconfigured` before the migration; 503 `preference_not_saved` |

### `csp_report.php` (Task 4 Phase 4)

`POST` only (405 otherwise), public, no session. Accepts browser
Content-Security-Policy reports (`application/csp-report` or
`application/reports+json`, at most 16 KB) and always answers **204 with an
empty body**, whether or not the report was stored. It is not a JSON endpoint
and has no error codes.

### Methods (Task 4 Phase 4)

Every endpoint answers **405 `method_not_allowed`** to a method it does not
support. Four tool endpoints (`edit_pdf_text`, `excel_to_pdf`, `jpg_to_pdf`,
`png_to_pdf`) used to send that error body with status 200; they now send 405
like the others.

### Paged lists: `history.php` and `my_files.php` (Task 4 Phase 3)

Both are `GET` only (405 otherwise) and require a session.

| Mode | When | Response |
|---|---|---|
| **Paged** (the SPA) | `page` and/or `per_page` given | rows of that page + `page`, `per_page` (default 20, max 100), `total` (rows matching every filter), `total_pages`, `has_more` |
| **Legacy** (backward compatible) | neither given | the earlier shape (`jobs` / `files` + `storage`), **at most the newest 500 rows**, plus `has_more` (true when rows were left out) and `limit: 500`. No request is ever unbounded. |

- Order is always stable: `created_at DESC, id DESC` (ties broken by id), so pages never repeat or skip a row while the data is unchanged.
- `history.php`: `status` = `all|completed|failed|processing|pending`, `q` (file name / operation label / English tool name or slug), `tools` = comma-separated tool slugs (OR-combined with `q`), `sort` = `newest|oldest`. Paged responses add `counts: {all, completed, failed, processing}` for the same search (status filter not applied).
- `my_files.php`: `q` (file name), `type` (label such as `PDF`, `DOCX`; same rules as the frontend's `fileTypeLabel()`), `sort` = `newest|oldest|name|size`. Paged responses add `total_all` (every listed file), `types` (labels present in all files) and `expiring_soon` (files expiring within 24 h).
- Invalid `page`, `per_page`, `status`, `sort` or `type` → 400 `invalid_request`. A page past the end returns no rows with the real `total`. `%` and `_` in `q` are matched literally.

`login.php`, `login_firebase.php` and `me.php` include `user.preferred_language` (`null`
when none is saved). `register.php`, `resend_verification.php`,
`password_reset_request.php` and `login_firebase.php` accept an optional `language`.

## Rate limiting / quotas

| Code | HTTP | English text |
|---|---|---|
| `rate_limited` | 429 | Too many attempts. Please try again later. |
| `job_limit_hourly` | 429 | You have reached the limit of {limit} processing jobs per hour. Please try again in {minutes} minute(s). |
| `job_limit_concurrent` | 429 | You already have {limit} file(s) processing. Please wait for them to finish. |
| `ip_rate_limited` | 429 | Too many processing requests from your network. Please try again in {minutes} minute(s). |
| `quota_exceeded` | 507 | Your storage is full ({used_mb} MB of {quota_mb} MB used). Delete files in My Files to free up space. |
| `server_busy` | 503 | The server is busy processing other files. Please try again in a moment. |
| `processing_timeout` | 504 | Processing took too long and was stopped (limit {seconds} seconds). Try a smaller file. |

## Uploads

| Code | HTTP | English text |
|---|---|---|
| `upload_missing` | 400 | No file was uploaded. |
| `upload_count` | 400 | Please select the required number of files for this tool. |
| `upload_too_large` | 413 | The file exceeds the {mb} MB limit. |
| `upload_too_large_server` | 413 | The upload is larger than the server allows. |
| `upload_partial` | 400 | The file was only partially uploaded. Please try again. |
| `upload_failed` | 400 | The file could not be uploaded. |
| `file_empty` | 400 | The uploaded file is empty. |
| `too_many_files` | 400 | Too many files (maximum {max}). |
| `file_type_unsupported` | 400 | Unsupported file type. |
| `pdf_invalid` | 400 | The file is not a valid PDF document. |
| `pdf_damaged` | 400 | The PDF appears to be damaged and cannot be processed. |
| `pdf_no_pages` | 400 | The PDF does not contain any pages. |
| `pdf_encrypted` | 400 | This PDF is password-protected. Please unlock it first. |
| `pdf_page_limit` | 400 | The PDF must not contain more than {max} pages. |
| `image_invalid` | 400 | The file is not a valid image. |
| `image_too_large` | 400 | The image dimensions are too large. |
| `office_invalid` | 400 | The document is not a valid Office file. |

## Tool options / validation

| Code | HTTP | English text |
|---|---|---|
| `page_selection_invalid` | 400 | The page selection is not valid for this PDF. |
| `page_not_found` | 400 | Page {page} does not exist. |
| `option_invalid` | 400 | One of the settings is not valid. |
| `search_term_invalid` | 400 | Please enter a valid word or phrase to search for. |
| `password_required` | 400 | Please enter a password. |
| `password_invalid` | 400 | This password cannot be used. |
| `password_wrong` | 400 | Unable to unlock the PDF with the supplied password. |
| `all_pages_blank` | 400 | Every page was detected as blank. No empty PDF was created. |
| `no_blank_pages` | 400 | No visually blank pages were found. No replacement PDF was created. |
| `no_matches` | 400 | No matches were found in the extracted PDF text. |

## External engines (Ghostscript, ConvertAPI)

| Code | HTTP | English text |
|---|---|---|
| `engine_unavailable` | 503 | Ghostscript was not found. |
| `engine_not_configured` | 503 | Conversion service is not configured. |
| `engine_unreachable` | 502 | Unable to contact the conversion service. |
| `engine_failed` | 502 | The processing engine could not convert this file. |
