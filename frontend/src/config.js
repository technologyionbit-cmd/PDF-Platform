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
 * fetch() for the backend API.
 * - sends the HttpOnly session cookie (credentials: "include")
 * - never sends bearer tokens (sessions live only in the cookie)
 */
export function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.delete("Authorization");
  headers.set("X-Requested-With", "XMLHttpRequest");
  return fetch(apiUrl(url), { ...options, headers, credentials: "include" });
}
