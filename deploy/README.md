# deploy/ — web-server configuration

Generated examples for serving Fileaholic: the SPA from `frontend/dist`, the
API from `backend/api`, on one origin. They carry the Content-Security-Policy
and the other security headers described in `docs/SECURITY_HEADERS.md`.

| File | Use |
|---|---|
| `security-policy.mjs` | The policy. The only file to edit. |
| `generate.mjs` | Writes the files below. `--check` verifies they are current. |
| `apache/fileaholic-vhost.conf` | Apache 2.4 virtual host (recommended layout). Executed in tests. |
| `apache/dist.htaccess` | For hosts without access to the virtual host: copy to `frontend/dist/.htaccess`. Not executed in tests. |
| `nginx/fileaholic.conf` + `nginx/fileaholic-security-headers.conf` | nginx server blocks and the header include. Executed in tests. |
| `iis/dist.web.config` | IIS: copy to `frontend/dist/web.config`. **Reviewed only, never executed.** |

```bash
# Example: your paths, your host name, Report-Only for the first rollout
CSP_MODE=report FH_ROOT=/srv/fileaholic FH_SERVER_NAME=app.example.com \
FH_TLS_CERT=/etc/ssl/certs/app.crt FH_TLS_KEY=/etc/ssl/private/app.key \
FH_PHP_FCGI=127.0.0.1:9000 FH_OUT=/tmp/fileaholic-conf node deploy/generate.mjs
```

All settings are listed at the top of `generate.mjs`. The committed files use
the defaults (`CSP_MODE=enforce`, placeholder paths, Google sign-in not
configured).

These files were executed on a local portable Apache 2.4.70 and nginx 1.30.6
with a self-signed certificate. They are not validated for any particular
hosting provider, proxy or CDN. After deploying, run the checks in
`docs/WEB_SERVER_SECURITY.md` against the real server.
