# External Integrations: Readiness and Configuration Checklists

Status as of Task 0.6 (2026-11-10). Each section separates **code readiness**
(what was tested here) from **external configuration** (what only you can
provide).

Legend:
- **Tested:** run against the real component.
- **Plumbing tested:** run against a test double (Ghostscript stub, ConvertAPI
  mock or local SMTP sink). This proves our request building, response
  handling, file registration, download names and error handling. It does not
  prove the external component's own output.
- **Blocked:** needs something not available here.

---

## 1. Ghostscript (10 tools)

Tools: Compress, PDF to Grayscale, PDF to JPG, PDF to PNG, PDF to Text, PDF to
PowerPoint, Protect, Unlock, Search & Highlight, Remove Blank Pages.

### Code readiness

| Check | Result |
|---|---|
| Executable detection | `fh_ghostscript_path()`. Order: `GHOSTSCRIPT_PATH`, then `PATH` (`gswin64c.exe`/`gswin32c.exe` on Windows, `gs` elsewhere), then `C:\Program Files\gs\gs*\bin` (newest version). Tested: configured path, missing path ("Ghostscript was not found."), stub path |
| Configurable path | `GHOSTSCRIPT_PATH` in `backend/.env`. Tested |
| Command execution | All 15 invocations in the suite used `-dSAFER -dBATCH -dNOPAUSE`. Paths are quoted. The `%d` page pattern reaches Ghostscript intact through `cmd.exe`. Passwords with spaces and `#` arrive byte-exact. Plumbing tested |
| Password safety | On Windows, `escapeshellarg()` silently turns `"`, `%` and `!` into spaces. Protect/Unlock now **refuse** such passwords with a clear message instead of encrypting with a different password than the user typed. New passwords must be 4–128 printable ASCII characters. Tested |
| Error handling | Missing binary, non-zero exit, missing output, and wrong unlock password give clean 4xx/5xx JSON. The job is marked failed. Plumbing tested |
| Output generation and downloads | Every tool returned a downloadable file with the right name, extension and type (e.g. `three_jpg.zip`, `five.txt`, `three.pptx`, `five_protected.pdf`). **Bug fixed:** PDF→JPG and PDF→PNG returned a ZIP link that was never registered, so it would 404 under private storage. Plumbing tested |
| Real Ghostscript output (rendering quality, encryption, compression ratio) | **Blocked**: Ghostscript is not installed here |

### Installation (target operating systems)

| OS | Command | Resulting path |
|---|---|---|
| Windows Server / 10 / 11 | Download the **64-bit AGPL release** installer from https://ghostscript.com/releases/gsdnld.html and install with defaults. (There is no official winget package; the winget results tagged "ghostscript" are unrelated tools.) | `C:\Program Files\gs\gs10.xx.x\bin\gswin64c.exe` (auto-detected) |
| Ubuntu / Debian | `sudo apt install ghostscript` | `/usr/bin/gs` (auto-detected via PATH) |
| RHEL / Rocky / Alma | `sudo dnf install ghostscript` | `/usr/bin/gs` |
| Alpine (containers) | `apk add ghostscript` | `/usr/bin/gs` |
| macOS (dev) | `brew install ghostscript` | `/opt/homebrew/bin/gs` |

Requirements:
- Version 10.x. Keep it patched; Ghostscript processes untrusted files.
- The PHP user needs execute permission on the binary, and read/write on
  `STORAGE_PATH/files` and `STORAGE_PATH/tmp`.
- `exec()` must not be listed in `php.ini` `disable_functions`.
- Optional: set `GHOSTSCRIPT_PATH` explicitly in production.

**Licence:** Ghostscript is AGPL-3.0 (or a commercial licence from Artifex).
Running the unmodified binary as a separate process is the usual setup, but
using AGPL software in a network service should be confirmed by your legal
adviser.

**How to verify after installing:** run `bin/cleanup.php --dry-run` (sanity
check), then for each of the 10 tools upload a PDF in the UI and check the
download. The `p1` test suite can be re-run with `GHOSTSCRIPT_PATH` pointing to
the real binary; drop the stub-specific assertions (stub text, blank-page list).

---

## 2. ConvertAPI (5 tools)

Tools: Word→PDF, Excel→PDF, PowerPoint→PDF, PDF→Word, PDF→Excel.

### Code readiness (tested against a local mock of the v2 API)

| Check | Result |
|---|---|
| Configuration | `CONVERT_API_SECRET`. `CONVERT_API_BASE_URL` was added (default `https://v2.convertapi.com`; production accepts only `https://`) so the integration can be tested against a mock |
| Authentication | Secret sent only as `Authorization: Bearer …`. Verified on all calls: never in the URL, never echoed in error responses. Task 0.5 fixed `excel_to_pdf`, which used `?Secret=` |
| TLS verification | `CURLOPT_SSL_VERIFYPEER=true`, `VERIFYHOST=2` on all five. Windows PHP needs `curl.cainfo` (see SETUP.md) |
| Request handling | Multipart `File` upload. MIME type derived from the validated extension, never from the browser (fixed in `excel_to_pdf`). Connect timeout 15 s, total 180 s (added to `excel_to_pdf`, which had none) |
| Response handling | JSON `Files[0].FileData` base64. The output's magic bytes are verified (`%PDF-` or ZIP), which was added to `excel_to_pdf`. PDF→Excel falls back to text→XLSX when no tables are found |
| Error handling | Not configured: clean "not configured" message (blocked state). Rejected key, unreachable service, invalid output: clean 4xx/5xx, job marked failed |
| Download names | **Bug fixed:** PDF→Word downloaded as `<name>.pdf` although the content was DOCX; it is now `<name>.docx`. The others: `<name>.pdf`, `<name>.xlsx` |
| PHP 8.5 | **Bug fixed:** `excel_to_pdf` turned PHP deprecation notices into HTTP 500, and `curl_close()` is deprecated in 8.5, so Excel→PDF always failed on PHP 8.5. The no-op `curl_close()` calls were removed from all five tools, and the handler now logs notices instead of aborting |
| Real ConvertAPI conversions | **Blocked**: no API secret available |

### Configuration checklist

1. Create an account at https://www.convertapi.com and copy the **API secret**
   (Dashboard → Authentication).
2. `backend/.env`: `CONVERT_API_SECRET=<secret>`. Leave `CONVERT_API_BASE_URL`
   unset.
3. Make sure PHP has a CA bundle (`curl.cainfo`).
4. Privacy: user documents are sent to ConvertAPI (a third party). Mention it in
   your privacy policy, or use LibreOffice (below).

### LibreOffice as an alternative (evaluation only; nothing was replaced)

| Aspect | Assessment |
|---|---|
| Coverage | Word/Excel/PowerPoint → PDF: very good (`soffice --headless --convert-to pdf`). PDF → Word/Excel: poor; LibreOffice imports PDFs as Draw drawings, not editable documents. |
| Fidelity | Good for most documents. Differences with MS-specific fonts and complex layouts; install metric-compatible fonts (Carlito, Caladea, Liberation). |
| Privacy and cost | Files never leave the server; no per-conversion cost. |
| Operations | About 600 MB install. Each conversion starts a process (1–3 s), so concurrency needs a separate `-env:UserInstallation` profile per worker. Run it sandboxed. |
| Licence | MPL-2.0 |
| Availability | `winget install TheDocumentFoundation.LibreOffice` · `apt install libreoffice-core libreoffice-writer libreoffice-calc libreoffice-impress` |

**Recommendation:** a hybrid. LibreOffice for the three Office→PDF tools, and
ConvertAPI only for PDF→Word/Excel (or accept no PDF→Office until needed).
Requires your approval; not implemented.

---

## 3. Google sign-in (Firebase Authentication)

### Code readiness

| Check | Result |
|---|---|
| Token verification (`lib/firebase_token.php`) | 13/13 unit cases with real RS256 signatures: valid, wrong audience/issuer, expired, future-issued, empty subject, wrong key, unknown key ID, `alg: none`, HS256 confusion, tampered payload, garbage. Tested |
| Google public keys | Live fetch of Google's securetoken certificates succeeded (2 keys). Tested (needs a CA bundle) |
| Endpoint `login_firebase.php` | Not configured → 503. Forged token → 401. Tested |
| Account linking | Linking to an existing password account requires `email_verified=true`; a conflicting UID gives 409. Code reviewed; not exercised with a real Google account |
| UI | The Google button is hidden until the `VITE_FIREBASE_*` values are set; Firebase is loaded lazily. Tested (hidden state) |
| Real Google popup → session | **Blocked**: needs your Firebase project and an interactive Google login |

### Configuration checklist

1. https://console.firebase.google.com: open the project. The previous
   configuration referenced `onlinepdfplatform-6e162`; either reuse it or create a
   new one.
2. **Authentication → Sign-in method → Google → Enable.** Set the project
   support e-mail.
3. **Authentication → Settings → Authorized domains:** add `localhost` (dev) and
   the production domain, e.g. `app.example.com`.
4. **Project settings → General → Your apps → Web app** (create one if needed).
   Copy `apiKey`, `authDomain`, `projectId` and `appId`.
5. `frontend/.env.local` (or build-time env): `VITE_FIREBASE_API_KEY`,
   `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
   Then rebuild.
6. `backend/.env`: `FIREBASE_PROJECT_ID=<projectId>`. No service-account file is
   needed.
7. PHP CA bundle configured (`curl.cainfo`).
8. **Verify:** open the site, click Login → "Sign in with Google", complete the
   popup, and confirm the dashboard opens. Also confirm that
   `GET /api/me.php` returns your user.

The popup needs the page to be served from an authorized domain; `file://`
does not work. The Google OAuth consent screen is configured automatically by
Firebase for the Google provider.

---

## 4. SMTP (verification and password-reset e-mails)

### Code readiness

| Check | Result |
|---|---|
| Real SMTP delivery path (PHPMailer, no TLS/auth) | Tested against a local SMTP sink. The verification mail and the reset mail were both delivered, and the codes taken from the delivered mails verified the account and reset the password |
| Message format | Multipart text + HTML. `From` from `SMTP_FROM_EMAIL`/`SMTP_FROM_NAME`. Non-ASCII names are UTF-8 encoded in headers and body. Tested |
| SMTP unavailable | Blackhole host: registration returns in about 3.5 s with the account created and `email_sent=false`. Refused connection: same. Resend returns a 503 with a clear message. Tested (Task 0.5) |
| Development transport | `MAIL_TRANSPORT=log` writes to `storage/logs/mail.log`; refused in production. Tested |
| STARTTLS / SMTPS and authentication with a real provider | **Blocked**: no credentials. The code sets `SMTPSecure` from `SMTP_SECURE` or the port (587 → STARTTLS, 465 → SMTPS) and enables auth when `SMTP_USER` is set |

### Configuration checklist

1. Choose a transactional provider (e.g. Postmark, SendGrid, Mailgun, Amazon
   SES, Mailtrap Sending, Microsoft 365 / Google Workspace SMTP relay).
2. Verify the **sender domain** with the provider (SPF, DKIM, and DMARC
   recommended). Without this, mail lands in spam or is rejected.
3. `backend/.env`:
   ```ini
   MAIL_TRANSPORT=smtp
   SMTP_HOST=smtp.provider.example
   SMTP_PORT=587            # STARTTLS (or 465 for SMTPS)
   SMTP_SECURE=tls          # tls | ssl
   SMTP_USER=<username>
   SMTP_PASS=<password or API token>
   SMTP_FROM_EMAIL=noreply@your-domain.example
   SMTP_FROM_NAME="Your App"
   MAIL_TIMEOUT_SECONDS=10
   APP_ENV=production       # disables the log transport
   ```
4. Outbound port 587/465 must be open from the server; some hosts block it.
5. **Verify:** register a new account and receive the code. Use
   "Forgot password" and receive the reset code. Check headers for DKIM=pass.
   Optional: set `APP_NAME` for the e-mail signature.

E-mails are signed with `APP_NAME` (default "Fileaholic", Task 1). The e-mail
layout itself has not been redesigned yet.
