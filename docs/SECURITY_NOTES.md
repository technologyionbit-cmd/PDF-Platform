# Security Architecture Notes (Task 0.5)

This document records the security decisions made during Task 0.5 stabilisation,
the reasoning behind them, and the risks that remain.

## 1. Sessions and tokens

**Before:** login returned a bearer token in the JSON body. The SPA stored it in
`localStorage` and sent it as `Authorization: Bearer …`. The token was valid for
30 days and stored in plain text in `user_sessions`.

**Problem:** any XSS anywhere in the SPA (5,000+ lines of hand-written JSX,
third-party PDF/canvas libraries, user-supplied file names and metadata rendered
in the dashboard) could read `localStorage` and exfiltrate a long-lived token.

**Decision: HttpOnly cookie sessions.** This works with the existing architecture.
The SPA and API can share an origin (Vite proxy in development, path routing in
production), and every request already goes through `fetch`.

| Property | Value |
|---|---|
| Cookie | `fh_session` (configurable), 256-bit random, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` automatically on HTTPS |
| Storage | only `SHA-256(token)` is stored in `user_sessions.session_token`, so a DB leak does not expose live sessions |
| Lifetime | `SESSION_TTL_HOURS` (default 168 h = 7 days), enforced server-side (`expires_at > NOW()`) |
| Revocation | logout deletes the row and clears the cookie. Disabling a user and completing a password reset delete **all** of that user's sessions |
| Disabled users | rejected on every request (`is_active = 0` → 401), and at login (403) |
| Bearer header | no longer accepted. Tokens are never exposed to JavaScript |

**CSRF.** (Strengthened in Task 4 Phase 4: see §6c and
`docs/SECURITY_HEADERS.md` §7 for the current rules.)
Cookies are sent automatically, so CSRF protection is needed:

1. `SameSite=Lax`: browsers do not send the cookie on cross-site POST/fetch.
2. Origin allow-list: every non-GET request carrying an `Origin` header must
   come from `CORS_ALLOWED_ORIGINS` or the API's own origin, otherwise **403**.
   This also covers same-site-but-cross-origin attackers (e.g. another port on
   `localhost`) and `Origin: null` (sandboxed frames).
3. CORS: `Access-Control-Allow-Origin` is reflected only for allow-listed
   origins, with `Allow-Credentials: true`. Unknown origins get no CORS headers.
4. All state-changing endpoints require POST. GET endpoints are read-only.

**Residual risk:** XSS can still *act* as the user while the page is open (it can
call the API through the browser), but it can no longer steal a reusable token.
A Content-Security-Policy for the SPA was added in Task 4 Phase 4
(`docs/SECURITY_HEADERS.md`).

## 2. File storage and downloads

- User files live in `STORAGE_PATH` (default `backend/storage`; recommended:
  outside the web root). `backend/.htaccess` (Apache), `storage/.htaccess` and
  `storage/web.config` (IIS), and `backend/router.php` (PHP dev server) deny
  direct HTTP access. Only `api/*.php` is routable.
- The legacy public `backend/uploads/` directory is now denied as well. Files
  in it remain downloadable by their owners through `api/download.php`.
- `download.php` requires a session and checks `files.user_id = current user`.
  "Missing" and "not yours" give the same 404. Stored names are server-generated
  random identifiers matching `^[A-Za-z0-9][A-Za-z0-9._-]*$`. The resolved path
  must stay inside the storage directory (`realpath` check), which blocks traversal.
- Responses never contain absolute server paths. `download_url` is app-relative
  (`download.php?file=…`). `files.file_path` stores `files/<name>`. Exception
  messages pass through `fh_public_error()`, which strips paths and replaces
  database and parser errors with generic text (details go to the PHP error log).
- Downloads are sent as `attachment` with `X-Content-Type-Options: nosniff`, a
  sandboxing CSP and an allow-listed MIME type, so stored content is never rendered
  inline by the browser.
- Temporary files: normalised PDFs are deleted at the end of each request.
  `storage/tmp` and stray intermediate files are removed by
  `bin/cleanup.php` (cron), plus an opportunistic 1-in-50 request sweep.
  Processed outputs are kept until the user deletes them, unless
  `FILE_RETENTION_DAYS` is set.

## 3. Upload validation

All checks are server-side (`lib/uploads.php`). The browser-supplied MIME type is ignored.

| Kind | Checks |
|---|---|
| PDF | extension `.pdf`; `%PDF-1.x`/`2.x` header; `startxref` + `%%EOF` trailer; **structural parse** of the xref chain, catalog and page tree (`FhPdfStructure`). Truncated, polyglot or non-PDF content is rejected. Encrypted PDFs are accepted (the Unlock tool needs them). The FPDI tools then refuse them with "unlock it first" |
| Images | extension `jpg/jpeg/png`; decoded with `getimagesize`; the real type must match the extension; pixel limit `MAX_IMAGE_MEGAPIXELS` (decompression bombs) |
| DOCX/XLSX/PPTX | ZIP signature + `[Content_Types].xml` + the format's main part |
| DOC/XLS | OLE2 signature |
| CSV | text only (no NUL bytes) |
| All | `UPLOAD_ERR_*` mapped to clear messages; empty files rejected; per-kind size limits (`MAX_UPLOAD_MB_*`); file-count limit; file names sanitised |

## 4. Rate limiting (`rate_limits` table, fixed windows)

| Operation | Limit (defaults, configurable in `.env`) |
|---|---|
| Login | 30 attempts / 15 min per IP; **5 failed attempts per account** → 15 min lock (429 + `Retry-After`) |
| Registration | 10 / hour per IP |
| Email verification | 30 / 15 min per IP; **5 wrong codes per issued code** → code locked, a new one is required |
| Resend verification | 60 s cooldown; 5 / hour per email; 10 / hour per IP |
| Password reset request | 3 / hour per email; 10 / hour per IP |
| Password reset confirm | 30 / 15 min per IP; **5 wrong codes per reset code** |
| Google login | 30 / 15 min per IP |

Codes are 6 digits, stored as bcrypt hashes, and expire (verification 10 min,
reset 15 min). With 5 attempts per code, guessing succeeds with probability
5 × 10⁻⁶ per issued code.

Client IP is `REMOTE_ADDR`. Behind a reverse proxy, set `TRUSTED_PROXY_COUNT`
(`docs/SECURITY_HEADERS.md` §8), otherwise every user shares the proxy's limit.

Account enumeration: verification resend and password-reset requests return
identical responses whether or not the account exists. **Registration** still
answers "Email is already registered" (409). This is a deliberate UX trade-off,
throttled by the per-IP registration limit.

## 5. Google sign-in

The previous design forwarded Firebase ID tokens to a separate PHP 8.2 service
(`firebase_service/verifier.php`, `127.0.0.1:8081`). That service needed the
`kreait/firebase-php` SDK, which was never in the repository (no `composer.json`
or `vendor/` for it), plus a service-account JSON file, so Google sign-in could
not work from a clone.

**Replacement:** `lib/firebase_token.php` verifies ID tokens in-process, following
Google's documented third-party-JWT procedure:

- RS256 only (`none`/HS256 rejected)
- `kid` must match Google's current securetoken certificates (fetched over
  verified TLS and cached per `Cache-Control`)
- `aud == FIREBASE_PROJECT_ID`, `iss == https://securetoken.google.com/<project>`
- `exp`, `iat` and `auth_time` checked
- `sub` must be non-empty

Only `FIREBASE_PROJECT_ID` is required. No secret is involved.

Linking a Google login to an existing **password** account by e-mail now
requires `email_verified = true` in the token. A UID that conflicts with an
already-linked account is refused (409). Both prevent account takeover through
an unverified provider e-mail.

## 6. Other hardening done in Task 0.5

- Removed the unauthenticated debug endpoints `api/delete_test.php`,
  `api/check_files.php`, `api/get_slugs.php`, `test_db.php` and `hello.php`.
- The ConvertAPI secret moved from the URL query string to the `Authorization`
  header in `excel_to_pdf.php`, and TLS certificate verification was re-enabled
  there (it was disabled).
- Ghostscript is invoked with `-dSAFER` everywhere.
- Baseline security headers on API responses: `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, `Cache-Control: no-store`.
- PHP errors are never displayed to clients (`display_errors=0`). They are logged.

## 6a. Task 0.6 additions

- **Web-server rules hardened:** the Apache allow rule is now anchored to
  `backend/api/` via mod_rewrite. IIS gained a root `web.config`, and the
  storage/uploads configs no longer depend on optional IIS modules. See
  `docs/WEB_SERVER_SECURITY.md`.
- **Ghostscript passwords:** Protect/Unlock refuse passwords that
  `escapeshellarg()` would alter on Windows (`" % !`). Before, they were
  silently changed. On Linux, passwords appear briefly in the process list of
  the Ghostscript command; this is a Ghostscript CLI limitation, so restrict
  shell access to the server.
- **ConvertAPI:** TLS verification, timeouts, header-only secret and output
  validation are consistent across all five tools. `CONVERT_API_BASE_URL`
  (testing seam) only accepts `https://` in production.
- **New dependency:** `setasign/tfpdf` ^1.34 (LGPL-2.1, used unmodified via
  Composer) for UTF-8 text in Watermark/Edit PDF Text. Bundled fonts:
  - Liberation Sans: GPLv2 with Red Hat's font exception, which explicitly
    permits embedding in documents.
  - Noto Naskh Arabic: SIL OFL 1.1.

  See `backend/resources/fonts/NOTICE.md`. `composer audit`: no advisories.

## 6b. Task 4 Phase 1: processing safety and limits

- **External programs** (`lib/process.php`): Ghostscript and qpdf run from an
  argument array without a shell, with a hard wall-clock timeout after which
  the process tree is killed, and partial outputs removed. Ghostscript always
  gets `-dSAFER` and is limited to `GHOSTSCRIPT_MAX_CONCURRENT` processes per
  server (file-lock slots; released automatically if PHP dies).
- **PDF passwords** no longer appear in process command lines (this replaces
  the 6a Linux caveat): they go to Ghostscript through a private `@argfile`
  (0600, overwritten and deleted after use). `"` and `\` are refused.
- **Abuse limits** (backend-enforced, configurable, see `lib/limits.php`): jobs
  per user per hour (30), concurrent jobs per user (2, race-free via a MySQL
  user lock), jobs per IP per hour (120), storage quota per user (1 GB).
  Rejections return 429/507 with `error_code` and `Retry-After`, and are
  recorded in `processing_rejections` (IP hashed, no file names, kept 30 days).
- **Retention**: new outputs expire after 7 days unless the user keeps them;
  expired files are hidden, refused by `download.php` and deleted by
  `bin/cleanup.php`. Files that existed before Task 4 are kept (never silently
  deleted). Temporary and orphaned partial files are removed after 24 hours.
- **Unused endpoints**: `crop.php` and `upload_file.php` answer
  410 `endpoint_disabled` (`DISABLED_ENDPOINTS`; nothing in the UI uses them).
  The library files `api/auth_middleware.php` and `api/processing_helper.php`
  answer 404 when requested directly.
- **Capabilities** (`api/capabilities.php`, public) expose only booleans and
  numbers: never paths, versions, hostnames or secrets (tested).
- **ConvertAPI**: secret read via `fh_env()` only; total timeout
  `CONVERT_API_TIMEOUT_SECONDS` (60); upstream error text is logged, not shown.
- **Error codes**: every failure carries a stable `error_code`
  (`docs/API_ERRORS.md`); messages stay path-free.

## 6c. Task 4 Phase 4: browser hardening

Details, justifications and the rollback switch are in
`docs/SECURITY_HEADERS.md`. In short:

- **Content-Security-Policy** on the SPA and every static file
  (`default-src 'none'`, `script-src 'self'`, `style-src 'self'`, no
  `unsafe-inline`, no `unsafe-eval`), generated for Apache, nginx and IIS from
  one policy file. The inline bootstrap script moved to `/boot.js`. pdf.js
  runs without WebAssembly so the policy needs no `wasm-unsafe-eval`.
- **API responses** carry `default-src 'none'`, `Permissions-Policy`,
  `Cross-Origin-Resource-Policy` and, on HTTPS, HSTS; `X-Powered-By` is removed.
- **CSRF**: `Origin` → `Sec-Fetch-Site` → `Referer` → otherwise a CSRF token.
  A cookie-authenticated POST without any origin signal is refused unless it
  carries `X-CSRF-Token`. Before Phase 4 such a request was accepted.
- **Cookies**: `Secure` is forced in production; optional `__Host-` prefix;
  new readable `fh_session_csrf` cookie (an HMAC of the session token, useless
  without the HttpOnly session cookie).
- **Client IP**: `X-Forwarded-For` is ignored unless `TRUSTED_PROXY_COUNT` is
  set, and then the entry added by the trusted proxy is used. Before Phase 4,
  with `TRUST_PROXY_HEADERS=true`, the left-most entry was used, which the
  client controls: per-IP rate limits could be evaded.
- **Method handling**: four tool endpoints answered a wrong method with the
  right error body but status 200; they now answer 405.
- **CSP reports** are collected by `api/csp_report.php` (public, size- and
  rate-limited, sanitised, never reads the session).

## 7. Dependency audit (2026-11-10)

| Ecosystem | Result |
|---|---|
| Composer | `composer audit`: **no advisories**. `phpoffice/phpspreadsheet` 2.1.18 → 3.10.9 (it was also blocking installation on PHP 8.5) |
| npm (before) | 13 vulnerabilities (9 high, 4 moderate) |
| npm (after) | **0 high**, 4 moderate |

Remaining npm advisories:

- `minimatch` (moderate, ReDoS) via `eslint` 10 / `@eslint/config-array`. These
  are **development-only** lint dependencies, never shipped to browsers or
  servers. The only offered fix is downgrading eslint to 9.x (breaking), so it was
  not applied.

Applied fixes: `npm audit fix` (vite 8.3.7, source-map-js, zod, re2js,
brace-expansion), plus an `overrides` entry pinning `@grpc/grpc-js` ≥ 1.14.7.
That package is pulled in by `firebase` → `@firebase/firestore`. The app does not
use Firestore, and the browser bundle does not include grpc-js, but the
override clears the high-severity advisory without downgrading Firebase.

## 7a. Dependency audit (2026-11-12, Task 4 Phase 4)

| Scope | Command | Result |
|---|---|---|
| Composer (13 packages, all shipped) | `composer audit --locked` | **no advisories, no abandoned packages** |
| Composer | `composer validate --strict` | valid; one warning: `phpoffice/phppresentation` is pinned to exactly `1.2.0` |
| Composer | `composer check-platform-reqs --lock` | all satisfied on PHP 8.5.5 |
| npm, shipped to browsers | `npm audit --omit=dev` | **0 vulnerabilities** |
| npm, development tools only | `npm audit` | 4 moderate, all one advisory: `minimatch` ReDoS (GHSA-g3hv-75wg-m249) through `eslint` 10. Never shipped. The only offered fix downgrades eslint to 9.x (breaking), so it was not applied |
| npm lockfile | integrity check | 374 packages, all with an integrity hash, all from registry.npmjs.org |

No upgrade was applied: nothing shipped has an advisory. Available but not
security-relevant: PHPMailer 7.1.1 → 7.2.0, FPDI 2.6.8 → 2.6.10, pdfjs-dist
6.3 → 6.5, react 19.2 → 19.3, vite 8.3.7 → 8.3.8. One major upgrade exists and
needs a separate decision: `firebase` 12 → 13.

Licences (Composer): MIT, LGPL-2.1 (PHPMailer, tFPDF, pclzip) and LGPL-3.0
(PHPOffice Common, PHPPresentation), all used unmodified as libraries.

External programs are not managed by Composer or npm; see
`docs/INTEGRATIONS.md` for the minimum Ghostscript and qpdf versions.

## 8. Known remaining risks / not yet addressed

1. ~~No Content-Security-Policy on the SPA~~ Done in Task 4 Phase 4. Still open:
   the policy has only been exercised in Chrome and on local servers, and the
   Google sign-in sources are unverified (no Firebase project).
2. **ConvertAPI tools send user documents to a third party** (convertapi.com).
   This needs a privacy-policy statement, or a self-hosted converter (e.g.
   LibreOffice headless) later.
3. **Ghostscript processes untrusted PDFs.** Mitigated by `-dSAFER` and recent GS
   versions. Keep Ghostscript patched. Consider running conversions in a
   sandbox/container in production.
4. The Apache rules were executed on a portable Apache 2.4.70 and the nginx
   configuration on nginx 1.30.6 in Task 4 Phase 4
   (`docs/WEB_SERVER_SECURITY.md`). The **IIS** `web.config` files are still
   reviewed only, never executed. None of this is a test of your production
   host: repeat the checks there.
5. Rate limits are per IP and per account in the shared DB. There is no CAPTCHA.
   Distributed credential stuffing across many IPs is limited only by the
   per-account lock.
6. All tools require a signed-in user (unchanged behaviour). Anonymous use is
   not supported.
