// Single source of truth for the browser security policy of the Fileaholic SPA
// (Task 4 Phase 4). Used by:
//   - deploy/generate.mjs      -> Apache, nginx and IIS configuration files
//   - frontend/vite.config.js  -> `vite preview` sends the same headers
// The API sets its own, stricter headers in backend/lib/http.php.
//
// No dependencies. Change the policy here, then run `node deploy/generate.mjs`.

export const CSP_MODES = ['enforce', 'report', 'off'];

/**
 * Content-Security-Policy directives for the SPA document and every static file.
 * Every source is justified in docs/SECURITY_HEADERS.md; do not add
 * 'unsafe-inline' or 'unsafe-eval'.
 *
 * firebaseAuthDomain: value of VITE_FIREBASE_AUTH_DOMAIN. Google sources are
 * added only when Google sign-in is configured.
 */
export function cspDirectives({ firebaseAuthDomain = '', reportUri = '/api/csp_report.php' } = {}) {
  const google = /^[a-z0-9.-]+$/i.test(firebaseAuthDomain || '');
  const d = {
    'default-src': ["'none'"],
    'script-src': ["'self'", ...(google ? ['https://apis.google.com'] : [])],
    'style-src': ["'self'"],
    // blob: page thumbnails and previews; data: canvas exports of the editors.
    'img-src': ["'self'", 'blob:', 'data:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...(google ? ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com'] : [])],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    // blob: the PDF Search result viewer shows the user's own local file in an <iframe>.
    // Only script can create a blob: URL, so this gives injected markup nothing to frame.
    'frame-src': ['blob:', ...(google ? [`https://${firebaseAuthDomain}`] : [])],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  if (reportUri) d['report-uri'] = [reportUri];
  return d;
}

export function cspString(options = {}) {
  return Object.entries(cspDirectives(options)).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}

export const PERMISSIONS_POLICY = 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()';

/** Name of the CSP header for a mode ('' for "off"). */
export function cspHeaderName(mode) {
  if (mode === 'enforce') return 'Content-Security-Policy';
  if (mode === 'report') return 'Content-Security-Policy-Report-Only';
  return '';
}

/**
 * Headers for every response of the SPA origin that is not produced by PHP
 * (HTML, scripts, workers, styles, fonts, images, error pages).
 * Returns an ordered list of [name, value].
 */
export function staticSecurityHeaders({ mode = 'enforce', firebaseAuthDomain = '', hsts = false, hstsMaxAge = 31536000 } = {}) {
  if (!CSP_MODES.includes(mode)) throw new Error(`CSP_MODE must be one of ${CSP_MODES.join(', ')}`);
  const list = [];
  const name = cspHeaderName(mode);
  if (name) list.push([name, cspString({ firebaseAuthDomain })]);
  list.push(
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['Permissions-Policy', PERMISSIONS_POLICY],
    // Not "same-origin": Google sign-in opens a popup that must be able to message this window.
    ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'],
    ['Cross-Origin-Resource-Policy', 'same-origin'],
  );
  if (hsts) list.push(['Strict-Transport-Security', `max-age=${hstsMaxAge}`]);
  return list;
}

/** Headers PHP already sends on API responses; web servers add them only to their own error pages. */
export const API_ERROR_PAGE_HEADERS = [
  ['Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"],
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
];

export const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable'; // /assets/* (content-hashed names)
export const CACHE_REVALIDATE = 'no-cache'; // index.html, boot.js, icons, manifest
