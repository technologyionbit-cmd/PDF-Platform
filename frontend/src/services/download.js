// Authenticated downloads (download.php checks the session cookie and file ownership).
import { apiFetch } from '../config';

/**
 * Map a backend download URL to the authenticated endpoint. The backend returns
 * app-relative URLs ("download.php?file=..."); older records may still hold
 * absolute /backend/uploads/ or .../api/download.php URLs.
 */
export function normaliseDownloadUrl(url) {
  if (!url) return url;
  if (url.includes('/backend/uploads/')) {
    return 'download.php?file=' + url.split('/backend/uploads/')[1];
  }
  if (/^https?:\/\/.*\/download\.php\?/.test(url)) {
    return 'download.php?' + url.split('download.php?')[1];
  }
  return url;
}

/** File name from Content-Disposition (RFC 5987 filename* first, so non-ASCII names survive). */
export function filenameFromDisposition(disposition, fallback) {
  if (!disposition || !/attachment|filename/i.test(disposition)) return fallback;
  const extended = /filename\*\s*=\s*UTF-8''([^;\n]+)/i.exec(disposition);
  const plain = /filename\s*=\s*("([^"]*)"|[^;\n]*)/i.exec(disposition);
  try {
    if (extended && extended[1]) return decodeURIComponent(extended[1].trim());
    if (plain) return (plain[2] ?? plain[1]).trim() || fallback;
  } catch {
    if (plain) return (plain[2] ?? plain[1]).trim() || fallback;
  }
  return fallback;
}

/**
 * Fetch a processed file. Returns { blob, filename, type, size }.
 * Throws Error(message) if the server refuses (e.g. 404 not yours / expired session).
 */
export async function fetchDownload(url, fallbackName = 'download') {
  const response = await apiFetch(normaliseDownloadUrl(url));
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const error = new Error(errorData.message || 'Download failed.');
    error.status = response.status;
    throw error;
  }
  const filename = filenameFromDisposition(response.headers.get('Content-Disposition'), fallbackName);
  const blob = await response.blob();
  return { blob, filename, type: blob.type || response.headers.get('Content-Type') || '', size: blob.size };
}

/** Save a Blob to disk with the given name. */
export function saveBlob(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}

/**
 * Download a server file (or a local blob: URL) and save it. Throws on failure so
 * callers can show the error inline (no alert dialogs).
 */
export async function secureDownload(url, fallbackName = 'download.pdf') {
  if (url && url.startsWith('blob:')) {
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return fallbackName;
  }
  const { blob, filename } = await fetchDownload(url, fallbackName);
  saveBlob(blob, filename);
  return filename;
}
