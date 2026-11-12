# Setup Guide

This guide takes a fresh clone to a running development instance. Every command
was run on Windows 11 (Git Bash) with PHP 8.5 and MySQL 9.5. The same steps
work on Linux and macOS. Production notes are at the end.

## 1. Requirements

| Component | Version | Notes |
|---|---|---|
| PHP | 8.1 or newer (tested on 8.5.5) | Extensions: `curl fileinfo gd mbstring openssl pdo_mysql zip` (plus the defaults `json xml xmlwriter dom`). |
| Composer | 2.x | https://getcomposer.org |
| MySQL / MariaDB | MySQL 8.0+ or MariaDB 10.4+ | utf8mb4 |
| Node.js / npm | Node 20+ (tested on 24.22) | For the React/Vite frontend |
| Ghostscript | 10.x (optional) | Needed by compress, grayscale, PDF→JPG/PNG/text/PowerPoint, protect, unlock, search and remove-blank-pages. Without it those tools return "Ghostscript was not found." |
| qpdf | 11.x (optional) | Second-stage PDF normaliser, used only if the built-in one fails. |
| ConvertAPI account | optional | Word/Excel/PowerPoint ↔ PDF tools need `CONVERT_API_SECRET`. |

### PHP configuration (`php.ini`)

```ini
extension=curl
extension=fileinfo
extension=gd
extension=mbstring
extension=openssl
extension=pdo_mysql
extension=zip
upload_max_filesize = 50M     ; must be >= MAX_UPLOAD_MB_PDF
post_max_size       = 210M    ; must cover multi-file uploads (merge)
memory_limit        = 512M
; Windows only: PHP ships without a CA bundle. Google sign-in and ConvertAPI need one.
; Download https://curl.se/ca/cacert.pem and point to it:
curl.cainfo  = "C:\php\extras\ssl\cacert.pem"
openssl.cafile = "C:\php\extras\ssl\cacert.pem"
```

Check with `php -m`.

## 2. Install dependencies

```bash
git clone <repository-url> PDF-Platform
cd PDF-Platform

# Backend
cd backend
composer install            # composer.lock targets PHP >= 8.1 (incl. 8.5)
cd ..

# Frontend
cd frontend
npm ci
cd ..
```

`composer install` fails fast with a clear message if a required PHP extension is
missing.

## 3. Configure the backend

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`. You need at least the following:

```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=online_pdf_platform
DB_USER=fileaholic
DB_PASSWORD=<your password>
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Every variable is documented inline in [`backend/.env.example`](backend/.env.example).
Real environment variables override the file, so `.env` is optional in containers.
Never commit `backend/.env`.

Create a database user (example for MySQL; run as an administrator):

```sql
CREATE DATABASE online_pdf_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'fileaholic'@'localhost' IDENTIFIED BY '<your password>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON online_pdf_platform.* TO 'fileaholic'@'localhost';
```

## 4. Initialise the database

```bash
php backend/bin/migrate.php            # add --create-db if the user may create databases
php backend/bin/migrate.php --dry-run  # optional: preview changes on an existing database
```

The runner creates all tables (`backend/database/schema.sql`) and seeds the 30
tool definitions (`backend/database/seed_tools.sql`). You can re-run it at any time.
It **never drops or rewrites data**. Run against a database from an earlier
version of the project, it adds the missing tables and columns. Users who existed
before e-mail verification was introduced are marked verified, so they can still
log in.

Create the first administrator:

```bash
php backend/bin/create_admin.php --email=admin@example.com --name="Site Admin"
# prompts for the password (or set ADMIN_PASSWORD in the environment)
```

## 5. Run in development

Terminal 1, the backend API (PHP built-in server; the router only exposes `api/*.php`):

```bash
php -S 127.0.0.1:8000 -t backend backend/router.php
```

Terminal 2, the frontend:

```bash
cd frontend
cp .env.example .env.local     # optional; defaults work with the command above
npm run dev
```

Open http://localhost:5173. Vite proxies `/api/*` to `VITE_DEV_API_TARGET`
(default `http://127.0.0.1:8000/api`), so the session cookie is same-origin.

**XAMPP instead of the PHP server:** put the project under `htdocs` and set
`VITE_DEV_API_TARGET=http://localhost/OnlinePDFPlatform/backend/api` in
`frontend/.env.local`. `backend/.htaccess` blocks everything except `api/*.php`
(needs `AllowOverride All`).

### E-mail in development

If `SMTP_HOST` is empty and `APP_ENV=development`, mail is written to
`backend/storage/logs/mail.log` (`MAIL_TRANSPORT=log`). Verification and reset
codes appear there. Configure `SMTP_*` to send real mail. SMTP calls time out
after `MAIL_TIMEOUT_SECONDS` (default 10). If the mail server is down,
registration still succeeds and tells the user to use "Resend code".

### Google sign-in (optional)

1. In the Firebase console: Authentication → Sign-in method → enable **Google**.
   Add your site's domain under **Authorized domains**.
2. Backend: set `FIREBASE_PROJECT_ID=<project id>`. No service-account file is needed.
3. Frontend (`frontend/.env.local`): set `VITE_FIREBASE_API_KEY`,
   `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`
   (Project settings → Your apps → Web app). These values are public identifiers.
4. Make sure PHP has a CA bundle (see `curl.cainfo` above). The backend downloads
   Google's public signing certificates.

The Google button is hidden while the `VITE_FIREBASE_*` values are empty.

### Optional tools

- **Ghostscript:** install it, or set `GHOSTSCRIPT_PATH` to `gswin64c.exe` / `gs`. It
  is auto-detected from `PATH` and `C:\Program Files\gs\gs*\bin`.
- **qpdf:** install it, or set `QPDF_PATH`. Optional.
- **ConvertAPI:** set `CONVERT_API_SECRET`.

## 6. Build for production

```bash
cd frontend && npm run build      # outputs frontend/dist
```

Recommended layout: serve `frontend/dist` and the API from the **same origin**
(e.g. `https://app.example.com/` for the SPA and `https://app.example.com/api/` →
`backend/api`). Then the session cookie needs no cross-site settings. Set
`VITE_API_BASE_URL` at build time if the API lives elsewhere, and add that
frontend origin to `CORS_ALLOWED_ORIGINS`.

**SPA routing (required since Task 2).** The frontend uses real URLs such as
`/tools/merge-pdf`, `/dashboard/files` and `/admin/users`. The web server must
answer every non-file, non-API path with `frontend/dist/index.html`, so direct
links and browser refreshes work (the app then shows the right page, or its own
404 page):

```nginx
root /srv/fileaholic/frontend/dist;
location / {
    try_files $uri $uri/ /index.html;
}
```

Apache (`frontend/dist/.htaccess` or the vhost):

```apache
RewriteEngine On
RewriteCond %{REQUEST_URI} !^/api/
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ /index.html [L]
```

`npm run dev` and `npm run preview` already do this.

**Ready-made web-server files (Task 4 Phase 4).** `deploy/` contains generated
Apache, nginx and IIS configuration with the SPA fallback above, the API
mapping below, the Content-Security-Policy and all other security headers:

```bash
CSP_MODE=report FH_ROOT=/srv/fileaholic FH_SERVER_NAME=app.example.com node deploy/generate.mjs
```

See `deploy/README.md` for the files and settings and
`docs/SECURITY_HEADERS.md` for what the headers do, the Report-Only rollout and
the rollback switch. The snippets in this section show the same rules in short
form. The Apache and nginx files were executed locally; the IIS file was not.

Production checklist:

- `APP_ENV=production`, real SMTP settings, HTTPS (cookies become `Secure`
  automatically; or force `SESSION_COOKIE_SECURE=true`).
- `STORAGE_PATH` outside the web root, e.g. `/var/lib/fileaholic`, writable by PHP
  only.
- Web server: expose **only** `backend/api/*.php`. Apache uses `backend/.htaccess`.
  nginx example:

  ```nginx
  location ^~ /api/ {
      location ~ ^/api/[A-Za-z0-9_]+\.php$ {
          include fastcgi_params;
          fastcgi_param SCRIPT_FILENAME /srv/fileaholic/backend$fastcgi_script_name;
          fastcgi_pass unix:/run/php/php-fpm.sock;
      }
      return 404;
  }
  ```
- Behind a reverse proxy you operate: `TRUSTED_PROXY_COUNT=<number of proxies>`
  and, if PHP can also be reached directly, `TRUSTED_PROXY_IPS` (client IPs for
  rate limiting, HTTPS detection for `Secure` cookies and HSTS). Leave it at `0`
  without a proxy: forwarding headers are then ignored
  (`docs/SECURITY_HEADERS.md` §8).
- TLS: whatever terminates TLS for the browser must redirect HTTP to HTTPS and
  send `Strict-Transport-Security`. The generated Apache and nginx files do both.
- Serve `.mjs` files as JavaScript (the pdf.js worker is one). With
  `X-Content-Type-Options: nosniff` a wrong MIME type stops PDF previews. The
  generated files set this; nginx also needs `client_max_body_size` at least as
  large as PHP's `post_max_size` (its default of 1 MB rejects uploads).
- Scripts that call the API without a browser must send the CSRF token
  (`docs/SECURITY_HEADERS.md` §7).
- Schedule housekeeping every 15–60 minutes:
  `php backend/bin/cleanup.php` (expired results, temp and partial files,
  stuck jobs, expired sessions, codes and rate-limit rows; `--dry-run` reports
  only). Requests also run it opportunistically at most every 10 minutes.
- After upgrading to Task 4, run `php backend/bin/migrate.php` once (adds
  `files.expires_at` and `processing_rejections`; existing files are kept).
  Task 4 Phase 2 adds `users.preferred_language` (`ENUM('en','ar','fr','es')`, NULL for
  every existing account; no data is rewritten). Until the migration has run, sign-up,
  login and e-mails keep working without a saved language, and saving a language
  answers 503 `server_misconfigured`.
- Request timeouts (Task 4): long jobs run inside the upload request. Keep the
  web server / proxy / FastCGI timeout above
  `GHOSTSCRIPT_TIMEOUT_SECONDS + 15` (default 75 s) and above
  `CONVERT_API_TIMEOUT_SECONDS + 15`:
  nginx `fastcgi_read_timeout 90s;` · Apache `Timeout 90` / `ProxyTimeout 90` ·
  IIS FastCGI `activityTimeout="90" requestTimeout="120"`. On IIS also set
  `<httpErrors existingResponse="PassThrough" />` so JSON error bodies reach
  the browser.
- Limits, quota and retention are configuration only (`backend/.env`, see
  `.env.example`): `PROCESS_JOBS_PER_HOUR`, `PROCESS_MAX_CONCURRENT_PER_USER`,
  `PROCESS_JOBS_PER_IP_HOUR`, `USER_STORAGE_QUOTA_MB`, `FILE_RETENTION_DAYS`,
  `TEMP_FILE_TTL_MINUTES`, `STALE_JOB_MINUTES`, `GHOSTSCRIPT_*`.

## 7. Upgrading an existing installation

1. Back up the database and `backend/uploads/`.
2. `composer install`, `npm ci`, create `backend/.env` from your old
   `config/database.php` and environment settings.
3. `php backend/bin/migrate.php --dry-run`, then `php backend/bin/migrate.php`.
4. Existing sessions become invalid (tokens are now stored hashed and travel in a
   cookie). Users simply sign in again.
5. Old processed files in `backend/uploads/` are no longer publicly reachable.
   They are still served to their owners through `api/download.php`. To move them
   into private storage, run `php backend/bin/migrate_legacy_uploads.php` (dry
   run), then `--copy`. Originals are never deleted by the script.

## 8. Useful commands

| Command | Purpose |
|---|---|
| `php backend/bin/migrate.php [--dry-run] [--create-db]` | create/upgrade schema, seed tools |
| `php backend/bin/create_admin.php --email=… [--name=…]` | create or promote an admin |
| `php backend/bin/cleanup.php [--dry-run] [--fail-stale-jobs]` | remove stale temp files, sessions, codes; optionally close jobs stuck in "processing" by versions before Task 0.6 |
| `php backend/bin/migrate_legacy_uploads.php [--copy]` | copy pre-0.5 uploads into private storage |
| `npm run build` / `npm run lint` (in `frontend/`) | production build / lint |

See [`docs/SECURITY_NOTES.md`](docs/SECURITY_NOTES.md) for the security
architecture and known limitations. External services (Ghostscript, ConvertAPI,
LibreOffice option, Google sign-in, SMTP) are covered step by step in
[`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md), and web-server hardening plus
post-deployment checks in [`docs/WEB_SERVER_SECURITY.md`](docs/WEB_SERVER_SECURITY.md).
The reconciled tool list is in [`docs/TOOL_INVENTORY.md`](docs/TOOL_INVENTORY.md).
