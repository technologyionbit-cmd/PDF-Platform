// Locale-aware formatting. The i18n provider calls setFormatLocale() with the
// active Intl locale (Arabic uses "ar-u-nu-latn": Western digits, per the brand guidelines).
let LOCALE = 'en';
export function setFormatLocale(locale) {
  LOCALE = locale || 'en';
}
export function getFormatLocale() {
  return LOCALE;
}

const UNIT_LABELS = {
  en: ['B', 'KB', 'MB', 'GB'],
  fr: ['o', 'Ko', 'Mo', 'Go'],
  es: ['B', 'KB', 'MB', 'GB'],
  ar: ['بايت', 'ك.ب', 'م.ب', 'ج.ب'],
};

/** "1.25 MB" style sizes, localised number formatting and unit labels. */
export function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '–';
  const units = UNIT_LABELS[LOCALE.slice(0, 2)] || UNIT_LABELS.en;
  if (n === 0) return `0 ${units[0]}`;
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const value = n / 1024 ** i;
  const digits = i === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  const num = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits }).format(value);
  return `${num} ${units[i]}`;
}

export function formatNumber(n) {
  return new Intl.NumberFormat(LOCALE).format(Number(n) || 0);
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
  return d.toLocaleString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDate(value) {
  const d = parseServerDate(value);
  if (!d) return '–';
  return d.toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "3 min ago", "yesterday" in the active language; falls back to a date after a week. */
export function formatRelative(value) {
  const d = parseServerDate(value);
  if (!d) return '–';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 0) return formatDateTime(d);
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto', style: 'short' });
  if (diff < 45) return rtf.format(0, 'second');
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (diff < 604800) return rtf.format(-Math.round(diff / 86400), 'day');
  return formatDate(d);
}

/** Extension in lower case without the dot ("pdf"). */
export function fileExtension(name = '') {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : '';
}

/** Short technical label for a file type (PDF, DOCX…) – the same in every language. */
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
