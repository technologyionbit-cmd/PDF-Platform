# Browser security: CSP, headers, cookies, CSRF and proxy trust (Task 4 Phase 4)

This document describes what the application sends, why, how to switch it off
in an emergency, and what was and was not tested. Test results are in §9.

Nothing here has been validated on a specific production host. Hosting is not
decided yet; the generated web-server files are examples that were executed on
a local Apache 2.4 and nginx only.

## 1. Where each header comes from

| Response | Sent by | Source of truth |
|---|---|---|
| `index.html`, scripts, the pdf.js worker, styles, fonts, icons, web-server error pages | the web server | `deploy/security-policy.mjs` → `node deploy/generate.mjs` → `deploy/apache`, `deploy/nginx`, `deploy/iis` |
| Every API response (`/api/*.php`) | PHP | `fh_send_security_headers()` in `backend/lib/http.php` |
| `npm run preview` | Vite | the same `deploy/security-policy.mjs` |
| `npm run dev` | no CSP | the dev server injects inline scripts (React refresh), which the policy forbids |

Change the policy in `deploy/security-policy.mjs`, then regenerate. Do not edit
the generated files by hand; `node deploy/generate.mjs --check` fails when they
are out of date.

## 2. Content-Security-Policy for the SPA

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:;
font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self';
frame-src blob:; object-src 'none'; base-uri 'none'; form-action 'self';
frame-ancestors 'none'; report-uri /api/csp_report.php
```

There is no `'unsafe-inline'`, no `'unsafe-eval'`, no `'wasm-unsafe-eval'`, no
wildcard and no third-party host (unless Google sign-in is configured, see §3).

| Directive | Value | Why it is needed |
|---|---|---|
| `default-src` | `'none'` | Anything not listed below is forbidden. |
| `script-src` | `'self'` | The bundle, its lazy chunks and `/boot.js`. The former inline bootstrap in `index.html` was moved to `frontend/public/boot.js`, so no hash or nonce is needed. |
| `style-src` | `'self'` | Built CSS files. React's `style={...}` props and pdf.js/Fabric.js use the CSSOM, which CSP does not restrict. |
| `img-src` | `'self' blob: data:` | `blob:` page thumbnails and file previews (object URLs); `data:` canvas exports in the editors and the signature preview. |
| `font-src` | `'self'` | Self-hosted Inter and IBM Plex Sans Arabic. |
| `connect-src` | `'self'` | The API under `/api/`. |
| `worker-src` | `'self'` | The pdf.js worker, a file under `/assets/`. No `blob:` worker is used. |
| `manifest-src` | `'self'` | `site.webmanifest`. |
| `frame-src` | `blob:` | The PDF Search result viewer shows the user's own local file in an `<iframe>`. Found by the Report-Only run. Only script can create a `blob:` URL, so injected markup gains nothing. |
| `object-src` | `'none'` | No plugins. |
| `base-uri` | `'none'` | An injected `<base>` cannot redirect relative URLs. |
| `form-action` | `'self'` | Forms cannot post to another site. |
| `frame-ancestors` | `'none'` | The app cannot be framed (clickjacking). `X-Frame-Options: DENY` is sent too. |
| `report-uri` | `/api/csp_report.php` | Violations are logged, see §4. |

### pdf.js and WebAssembly

The Report-Only run reported `script-src` / `wasm-eval` from the pdf.js worker:
pdf.js 6 compiles PostScript functions to WebAssembly. The application was
changed instead of the policy: `getDocument({ useWasm: false })` in
`frontend/src/services/pdf.js` keeps pdf.js on its own JavaScript code path,
which is what it falls back to anyway when compilation is refused. Rendering of
a PDF with PostScript functions is checked by the test suite.

Consequence: pdf.js's WebAssembly image decoders (JPEG 2000, JBIG2, ICC colour
management) stay off. They were already off before Phase 4, because the app
never configured `wasmUrl`. Turning them on later needs `wasmUrl` **and**
`'wasm-unsafe-eval'` in `script-src`; that is a deliberate future decision.

### What the policy does not cover

- It limits what injected markup or script can load and where data can be sent.
  It does not stop a script that already runs from calling the API as the user.
- `report-uri` is the older reporting mechanism. It is used because every
  current browser supports it; the newer `report-to` is not sent.

## 3. Google sign-in (Firebase) — conditional, NOT verified

When `VITE_FIREBASE_AUTH_DOMAIN` is set (in `frontend/.env*`, or
`FIREBASE_AUTH_DOMAIN` for the generator), three sources are added:

| Directive | Added source | Used for |
|---|---|---|
| `script-src` | `https://apis.google.com` | the helper script Firebase loads for `signInWithPopup` |
| `frame-src` | `https://<auth domain>` | Firebase's hidden relay frame |
| `connect-src` | `https://identitytoolkit.googleapis.com https://securetoken.googleapis.com` | token exchange and refresh |

`Cross-Origin-Opener-Policy` is `same-origin-allow-popups`, not `same-origin`,
because the popup must be able to message the page.

**Status: Blocked.** No Firebase project was available, so the real popup has
never been run under this policy. The list above follows Firebase's documented
requirements. With Firebase unset, none of these sources is sent. When a
project exists: generate with `CSP_MODE=report`, sign in once, read
`storage/logs/csp.log`, then enforce.

## 4. Rollout, monitoring and rollback

`CSP_MODE` selects the header at generation time:

| `CSP_MODE` | Header | Effect |
|---|---|---|
| `enforce` (default) | `Content-Security-Policy` | violations are blocked and reported |
| `report` | `Content-Security-Policy-Report-Only` | nothing is blocked, violations are reported |
| `off` | none | no CSP |

Recommended first production rollout: generate with `CSP_MODE=report`, watch
`<storage>/logs/csp.log` for a period you choose, then regenerate with
`enforce`.

**Rollback switch.** Each generated file contains the other header as a
commented line directly below the active one. Swap the two lines and reload the
web server; no rebuild, no code change. The other security headers are
unaffected.

**Reports.** `POST /api/csp_report.php` is public (browsers cannot authenticate
reports). It never reads the session, accepts at most 16 KB, is limited to
`CSP_REPORTS_PER_MINUTE` (default 60) per IP, and stores one JSON line per
violation: time, directive, blocked origin and path, document path, source
path, line, column. Query strings, script samples and the policy text are not
stored. The log rotates at 1 MB (one previous file kept).

## 5. Other headers

| Header | Static files | API |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `X-Frame-Options` | `DENY` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `no-referrer` |
| `Permissions-Policy` | camera, microphone, geolocation, payment, USB and motion sensors denied | same |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` | — |
| `Cross-Origin-Resource-Policy` | `same-origin` | `same-origin` |
| `Content-Security-Policy` | §2 | `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` (downloads: `default-src 'none'; sandbox`) |
| `Cache-Control` | `no-cache` for `index.html`, `boot.js`, icons; `public, max-age=31536000, immutable` for `/assets/*` | `no-store` |
| `Strict-Transport-Security` | `max-age=31536000` on the HTTPS host | `max-age=31536000` when the request is HTTPS |
| `X-Powered-By`, server version | removed | removed |

### TLS and HSTS

- TLS is terminated by the web server (the generated Apache and nginx files),
  or by a proxy or load balancer in front of it. Whatever terminates TLS for
  the browser must send `Strict-Transport-Security` and redirect HTTP to HTTPS.
- PHP repeats HSTS on API responses when it knows the request is HTTPS
  (`HSTS_MAX_AGE`, `0` switches it off). Behind a TLS-terminating proxy PHP
  only knows that if proxy trust is configured (§8).
- `includeSubDomains` and `preload` are deliberately not sent: they affect every
  host under the domain and are hard to undo. Add them only as a conscious
  decision once the domain layout is known.

## 6. Cookies

| Cookie | Attributes | Purpose |
|---|---|---|
| `fh_session` | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` | the session; 256-bit random, only its SHA-256 is stored |
| `fh_session_csrf` | readable by script, `SameSite=Lax`, `Path=/`, `Secure` | CSRF token, see §7; `HMAC-SHA256(session token, "fh-csrf-v1")` |

- `Secure` is automatic on HTTPS in development. With `APP_ENV=production` it
  is always set; over plain HTTP the cookie is then not returned by the browser
  and a warning is logged, instead of the session travelling in clear text.
  `SESSION_COOKIE_SECURE=false` overrides this.
- `SESSION_COOKIE_NAME=__Host-fh_session` is supported (forces `Secure`,
  `Path=/`, no `Domain`). It is not the default because changing the cookie
  name logs every user out once.
- `SameSite` stays `Lax`: `Strict` would drop the session when a user arrives
  from a link in an e-mail.
- No other cookie is set. Theme and language live in `localStorage`.

## 7. CSRF

Every request except `GET`, `HEAD` and `OPTIONS` goes through
`fh_enforce_request_origin()` before any endpoint code runs. All state-changing
endpoints are POST-only (GET answers 405).

| The request carries | Decision |
|---|---|
| `Origin` | must be in `CORS_ALLOWED_ORIGINS` or be the API's own origin; `null` is refused → 403 `origin_not_allowed` |
| no `Origin`, but `Sec-Fetch-Site` | must be `same-origin` → otherwise 403 `origin_not_allowed` |
| neither, but `Referer` | its origin must be allowed → otherwise 403 `origin_not_allowed` |
| none of the three, **with** the session cookie | must send `X-CSRF-Token` equal to the `fh_session_csrf` cookie → otherwise 403 `csrf_required` |
| none of the three, **without** the session cookie | not cookie-authenticated; passes to the endpoint (login, registration; protected endpoints answer 401) |

A cookie-authenticated request is never accepted merely because the three
headers are missing. The content type does not matter: form-encoded,
`text/plain` and multipart bodies are judged the same way.

The SPA sends `X-CSRF-Token` on every API call when the cookie is readable, so
it keeps working behind software that strips `Origin` and `Referer`.

### Non-browser API clients (scripts, integrations)

1. `POST /api/login.php` with `email` and `password` (no cookie yet, so no
   token is needed). Keep both cookies from the response.
2. On every later `POST`, send the `fh_session` cookie and the header
   `X-CSRF-Token: <value of the fh_session_csrf cookie>`.

`GET` requests need only the session cookie. There is no bearer-token or API-key
authentication.

## 8. Reverse proxies and client IP

Rate limits use the client IP. By default that is the socket address;
`X-Forwarded-For`, `X-Forwarded-Proto`, `X-Real-IP`, `Forwarded` and similar
headers are ignored, because any client can send them.

| Setting | Default | Meaning |
|---|---|---|
| `TRUSTED_PROXY_COUNT` | `0` | Number of reverse proxies you operate between the internet and PHP. `0` = trust no forwarding header. |
| `TRUSTED_PROXY_IPS` | empty | Optional. Addresses or CIDR ranges of those proxies. When set, forwarding headers are used only if the connection comes from one of them. |
| `TRUST_PROXY_HEADERS` | `false` | Legacy switch; `true` now means `TRUSTED_PROXY_COUNT=1`. |

With `TRUSTED_PROXY_COUNT=N` the client address is the N-th entry from the
**right** of `X-Forwarded-For` (the one appended by your outermost proxy).
Entries further left are supplied by the client and never used. Before Phase 4
the left-most entry was used, which a client could forge to evade per-IP limits.

Rules for whoever sets this up:

- Count only proxies that append to `X-Forwarded-For`. A wrong count either
  rate-limits all users together (too low) or trusts a forgeable entry (too high).
- The outermost proxy must overwrite, not append to, `X-Forwarded-Proto`.
- If PHP is reachable without passing through the proxy, set
  `TRUSTED_PROXY_IPS`, or block direct access at the network level.
- Same-origin deployment (SPA and `/api/` on one host) remains the recommended
  topology. No CDN or hosting provider is assumed.

## 9. What was tested

See the Phase 4 report for the run log. Summary of method:

- **API** (`phase4.mjs`, raw sockets so no header is added implicitly): CSRF
  matrix of 24 header/content-type combinations on every POST endpoint; method
  enforcement; anonymous, disabled-account, forged-cookie and role checks on
  every endpoint; object-level authorization on every endpoint that takes a
  file or user identifier; cookies; headers; proxy trust; report endpoint.
- **Browser** (`phase4ui.mjs`, headless Chrome): the production build under the
  policy, first Report-Only then enforced; boot script timing; four languages;
  login; pdf.js worker; Fabric.js editor; downloads; attack pages on another
  port (same site) and another host (cross site); framing; synthetic injection
  attempts from inside the page.
- **Web servers** (`p4_server.mjs`): the generated configuration executed on
  portable Apache 2.4.70 and nginx 1.30.6 over HTTPS with a self-signed
  certificate, with php-cgi over FastCGI.

Not tested: IIS (`deploy/iis/dist.web.config` and `backend/web.config` are
reviewed only), the Google popup (§3), any real hosting provider, proxy or CDN,
browsers other than Chrome, and load.
