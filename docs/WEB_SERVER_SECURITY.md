# Web Server Protection: Apache, IIS, nginx and Verification

Goal: over HTTP, **only `backend/api/<name>.php` may be reachable**. Never
serve:
- `.env`
- `config/`, `lib/`, `storage/`, `uploads/`, `vendor/`, `database/`, `bin/`,
  `resources/`
- `composer.json` / `composer.lock`, `router.php`
- user files

The strongest setup does not depend on any of these rules: point the web root
at `frontend/dist`, route only `/api/` to `backend/api`, and keep
`STORAGE_PATH` outside every web root.

## Review result (Task 0.6)

| Server | File(s) | Finding | Change |
|---|---|---|---|
| Apache 2.4 | `backend/.htaccess` | The allow rule matched any URI **ending** in `/api/x.php`. That includes e.g. `vendor/<pkg>/api/x.php`, and `vendor/`, `config/` and `lib/` had no deny rule of their own | Added a mod_rewrite rule anchored to the `backend/` directory (`!^api/[A-Za-z0-9_]+\.php$` → 403) and a `FilesMatch` deny for dotfiles, `.env`, `.sql`, `.lock`, `.json`, `.log`, `composer.*` |
| Apache | `storage/.htaccess`, `uploads/.htaccess` | `Require all denied`: correct | none |
| IIS | `storage/web.config`, `uploads/web.config` | Used `<authorization>` from the optional *URL Authorization* feature. Without that feature IIS fails with **HTTP 500.19** | Replaced with built-in Request Filtering (`fileExtensions allowUnlisted="false"`) |
| IIS | (none) | **No protection for `config/`, `lib/`, `vendor/`, `.env` …** | New `backend/web.config` with Request Filtering `hiddenSegments` for all sensitive directories and files |
| PHP dev server | `backend/router.php` | Only `/api/<name>.php` is executed | none (tested) |

At the time of Task 0.6 no web server was available, so these rules were only
reviewed. They were executed in Task 4 Phase 4; see the next section.

## Execution results (Task 4 Phase 4, 2026-11-12)

Portable builds, run from a scratch folder without installation, services or
administrator rights, one at a time, over HTTPS with a self-signed certificate,
PHP 8.5.5 through `php-cgi` (FastCGI). Host: Windows 11.

| Server | What ran | Result |
|---|---|---|
| Apache 2.4.70 (Apache Lounge, Win64) | `deploy/apache/fileaholic-vhost.conf` as generated | executed |
| Apache 2.4.70 | XAMPP-style layout: repository under the document root, protected only by `backend/.htaccess`, `storage/.htaccess`, `uploads/.htaccess` | executed |
| nginx 1.30.6 (Windows build) | `deploy/nginx/fileaholic.conf` + header include as generated | executed |
| IIS | `deploy/iis/dist.web.config`, `backend/web.config`, storage/uploads `web.config` | **not executed** (reviewed only) |
| `deploy/apache/dist.htaccess` | for hosts without virtual-host access | **not executed** (same directives as the virtual host) |

Checks per server (`p4_server.mjs`, raw sockets so paths are sent unmodified):

- HTTP answers 301 to the same HTTPS URL and never reaches PHP; TLS 1.0/1.1
  refused, 1.2/1.3 accepted.
- Every static response class (HTML, SPA deep links, bundle, pdf.js worker
  `.mjs`, CSS, font, icons, 404) carries the full header set, each header once,
  with no server version; `/assets/*` immutable, everything else `no-cache`.
- Missing files answer 404, never the app shell.
- 49 probes for `.env`, `config/`, `lib/`, `vendor/`, `storage/`, `.git`,
  source files and traversal (`..`, `%2e`, `%2f`, `%5c`, `//`, `/./`): nothing
  served.
- 16 PHP source-disclosure tricks (trailing dot or space, `::$DATA`, upper-case
  extension, null byte, backup suffix, CRLF): no source returned.
- XAMPP-style layout (Apache): the documented probe list plus listings and
  Windows file-name tricks, 44 paths: all 403/404; no "Invalid command" in the
  Apache error log.
- The full API security suite (`phase4.mjs`) and the browser suites
  (`phase4ui.mjs`, `e2e.mjs`) through the server.

Defects that only execution revealed, all fixed in the generator:

| Server | Defect | Fix |
|---|---|---|
| nginx | A `location` regex containing `{1,8}` must be quoted; nginx refused to start | quoted |
| nginx | `.webmanifest` served as `application/octet-stream` | explicit type |
| Apache | `Header always set Content-Security-Policy` on `/api` replaced PHP's stricter `sandbox` policy on file downloads | set only when PHP sent none |
| Apache | `/api/me.php/extra` executed `me.php` (`AcceptPathInfo Off` does not apply to a proxied handler) | rewrite rule answers 404 |
| Apache on Windows | `proxy:fcgi://host:port` + `C:/…` is parsed as a host name (HTTP 500) | generator adds a trailing slash and a `ProxyFCGISetEnvIf` fix when `FH_ROOT` is a drive-letter path |

Limits of this evidence: one machine, Windows builds of both servers, PHP
through `php-cgi` (not PHP-FPM or mod_php), a self-signed certificate, no proxy
or CDN in front. Case-insensitive Windows file names were covered; Linux
behaviour (case-sensitive paths, symlinks, PHP-FPM sockets) was not. Run the
manual verification below on the real server.

## Optional stricter IIS rule (requires the URL Rewrite module)

Only add this if `URL Rewrite` is installed; otherwise IIS returns 500.19 for
the whole site.

```xml
<rewrite>
  <rules>
    <rule name="Fileaholic: only api/*.php" stopProcessing="true">
      <match url="^api/[A-Za-z0-9_]+\.php$" negate="true" />
      <action type="CustomResponse" statusCode="404" statusReason="Not Found" statusDescription="Not Found" />
    </rule>
  </rules>
</rewrite>
```

Place it inside `<system.webServer>` in `backend/web.config`.

## nginx

nginx ignores `.htaccess` and `web.config`. Use `deploy/nginx/fileaholic.conf`
(generated, executed in Phase 4): only `^/api/[A-Za-z0-9_]+\.php$` goes to PHP,
everything else under `/api/` returns 404, and nothing else under `backend/`
is mapped. Things that are easy to get wrong when writing it by hand:

- `add_header` is not inherited into a `location` that has its own
  `add_header`: include the header file in every location.
- Do not add `always` to the immutable `Cache-Control`, or 404 responses get
  cached for a year.
- `client_max_body_size` defaults to 1 MB.
- `.mjs` and `.webmanifest` need explicit MIME types.

## Manual verification (run on the real server after deployment)

Replace `BASE` with the URL prefix that maps to `backend/`, e.g.
`https://app.example.com/backend` (XAMPP: `http://localhost/OnlinePDFPlatform/backend`).
Every line except the first must print **403 or 404**:

```bash
BASE=https://app.example.com/backend
curl -s -o /dev/null -w "%{http_code}  api (expect 401)\n"  "$BASE/api/me.php"
for p in .env .env.example .htaccess web.config composer.json composer.lock router.php \
         config/database.php config/bootstrap.php lib/http.php database/schema.sql \
         bin/migrate.php vendor/autoload.php vendor/setasign/fpdi/src/Fpdi.php \
         resources/fonts/LICENSE_LIBERATION storage/.htaccess storage/files/ storage/logs/mail.log \
         uploads/ uploads/.htaccess "api/../config/database.php" "api/%2e%2e/config/database.php"; do
  printf "%s  %s\n" "$(curl -s -o /dev/null -w '%{http_code}' --path-as-is "$BASE/$p")" "$p"
done
```

Also check:
1. A real stored file name (from *My Files* → the `file=` value of a download
   link): `curl -I "$BASE/storage/files/<name>"` → 403/404, and
   `curl -I "$BASE/uploads/<name>"` → 403/404.
2. `curl -I "$BASE/"` → 403/404, with no directory listing.
3. PHP source is never shown as text: `curl -s "$BASE/config/database.php" | grep -c "<?php"` → `0`.
4. The download endpoint requires login: `curl -s -o /dev/null -w "%{http_code}" "$BASE/api/download.php?file=x.pdf"` → `401`.
5. Response headers on `api/me.php` include `X-Content-Type-Options: nosniff`
   and `Cache-Control: no-store`.

Apache prerequisites:
- `AllowOverride All` for the backend directory
- `mod_rewrite` and `mod_authz_core` enabled (XAMPP default)

Check the error log for "Invalid command" lines after enabling.
