/** "1.25 MB" style sizes. */
export function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '–';
  if (n === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const value = n / 1024 ** i;
  return `${i === 0 ? value : value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[i]}`;
}

/**
 * Parse a backend timestamp. The API stores UTC ("YYYY-MM-DD HH:MM:SS", APP_TIMEZONE
 * defaults to UTC), so treat zone-less values as UTC.
 */
export function parseServerDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const s = String(value).trim();
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s) ? s.replace(' ', 'T') + 'Z' : s;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDateTime(value) {
  const d = parseServerDate(value);
  if (!d) return '–';
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(value) {
  const d = parseServerDate(value);
  if (!d) return '–';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "3 min ago", "yesterday", falls back to a date. */
export function formatRelative(value) {
  const d = parseServerDate(value);
  if (!d) return '–';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 0) return formatDateTime(d);
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 172800) return 'yesterday';
  if (diff < 604800) return `${Math.round(diff / 86400)} days ago`;
  return formatDate(d);
}

/** Extension in lower case without the dot ("pdf"). */
export function fileExtension(name = '') {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : '';
}

/** Short human label for a file type, from MIME type and/or name. */
export function fileTypeLabel(mime = '', name = '') {
  const ext = fileExtension(name);
  const map = {
    'application/pdf': 'PDF',
    'application/zip': 'ZIP',
    'application/x-zip-compressed': 'ZIP',
    'text/plain': 'TXT',
    'image/jpeg': 'JPG',
    'image/png': 'PNG',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
    'application/msword': 'DOC',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
    'application/vnd.ms-excel': 'XLS',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  };
  const base = String(mime).split(';')[0].trim().toLowerCase();
  if (map[base]) return map[base];
  if (ext) return ext === 'jpeg' ? 'JPG' : ext.toUpperCase();
  return 'FILE';
}

export function pluralise(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}
