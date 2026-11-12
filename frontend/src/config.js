// Central frontend configuration and API access.
//
// VITE_API_BASE_URL  base URL of the PHP API as seen by the browser
//                    (default "/api", served through the Vite dev proxy or a
//                    reverse proxy so the session cookie is same-origin).

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

/** Resolve an API path or an app-relative URL returned by the backend. */
export function apiUrl(pathOrUrl) {
  if (!pathOrUrl) return API_BASE;
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith("blob:")) return pathOrUrl;
  if (pathOrUrl.startsWith("/")) return pathOrUrl;
  return `${API_BASE}/${pathOrUrl}`;
}

/**
 * CSRF token of the current session: the value of the readable "<session>_csrf"
 * cookie the API sets next to the HttpOnly session cookie (same-origin
 * deployments only; a cross-origin frontend cannot read it and does not need
 * it, because the browser then always sends an Origin header). The API
 * requires it only when a request arrives without Origin, Sec-Fetch-Site and
 * Referer, e.g. behind a privacy tool that strips them. '' when logged out.
 */
export function csrfToken() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)(?:__Host-|__Secure-)?[A-Za-z0-9_]+_csrf=([a-f0-9]{64})(?:;|$)/);
    return m ? m[1] : "";
  } catch {
    return "";
  }
}

/**
 * fetch() for the backend API.
 * - sends the HttpOnly session cookie (credentials: "include")
 * - never sends bearer tokens (sessions live only in the cookie)
 * - sends the session's CSRF token when one is available
 */
export function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.delete("Authorization");
  headers.set("X-Requested-With", "XMLHttpRequest");
  const csrf = csrfToken();
  if (csrf) headers.set("X-CSRF-Token", csrf);
  return fetch(apiUrl(url), { ...options, headers, credentials: "include" });
}
