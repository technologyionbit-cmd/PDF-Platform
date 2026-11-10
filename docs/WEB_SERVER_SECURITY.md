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

Apache, IIS and nginx are **not installed in this environment**, so the rules
above are reviewed but not executed. The PHP dev-server router enforcing the
same policy is tested (16 path probes → 404; see the Task 0.5/0.6 test results).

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

nginx ignores `.htaccess` and `web.config`. Use the location block in
SETUP.md §6: only `^/api/[A-Za-z0-9_]+\.php$` goes to PHP-FPM, everything
else under `/api/` returns 404, and nothing else under `backend/` is mapped.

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
