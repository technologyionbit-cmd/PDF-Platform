/*
 * Translation of English messages that come from outside the UI layer:
 * backend API responses, stored notifications, registry validation and
 * page-range parsing. The backend stays English-only (no API change).
 *
 * A locale defines entries whose key starts with "msg:" followed by the English
 * template, e.g.
 *   'msg:End page cannot exceed {n}.': 'La page de fin ne peut pas dépasser {n}.'
 * Placeholders match any text. Special placeholders:
 *   {tool}   – an English tool name, replaced with the translated tool name
 *   {detail} – a nested message, translated recursively
 * Unknown messages are returned unchanged (still readable English).
 */
import { TOOLS } from '../config/tools';

const compiled = new WeakMap(); // dict -> [{ re, names, template }]

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compile(dict) {
  if (compiled.has(dict)) return compiled.get(dict);
  const list = Object.keys(dict)
    .filter((k) => k.startsWith('msg:'))
    .map((k) => {
      const template = k.slice(4);
      const names = [];
      const src = template.split(/(\{\w+\})/).map((part) => {
        const m = /^\{(\w+)\}$/.exec(part);
        if (m) { names.push(m[1]); return '([\\s\\S]+?)'; }
        return escapeRe(part);
      }).join('');
      return { key: k, names, re: new RegExp(`^${src}$`), exact: names.length === 0 ? template : null };
    })
    // Exact strings first, then templates with more literal text.
    .sort((a, b) => (a.exact ? -1 : 0) - (b.exact ? -1 : 0) || b.key.length - a.key.length);
  compiled.set(dict, list);
  return list;
}

const TOOL_BY_ENGLISH_NAME = new Map(TOOLS.map((tool) => [tool.name.toLowerCase(), tool]));
// Names stored in the backend `tools` table (used in notification text) that differ from the registry.
const DB_ALIASES = {
  'delete pages': 'delete-pages', 'edit metadata': 'edit-metadata', 'image to pdf': 'add-image-to-pdf',
  'page numbers': 'add-page-numbers', 'pdf to grayscale': 'pdf-to-grayscale', 'search pdf': 'search-pdf',
  watermark: 'watermark-pdf', 'pdf to image': 'pdf-to-jpg',
  // processing_jobs.operation_type labels written by some endpoints instead of a file name
  'merge pdf files': 'merge-pdf',
};
for (const [alias, id] of Object.entries(DB_ALIASES)) {
  const tool = TOOLS.find((t) => t.id === id);
  if (tool) TOOL_BY_ENGLISH_NAME.set(alias, tool);
}

/** Registry tool for an English tool name / backend label, or undefined. */
export function toolByEnglishName(name) {
  return typeof name === 'string' ? TOOL_BY_ENGLISH_NAME.get(name.trim().toLowerCase()) : undefined;
}

export function translateMessage(message, { lang, dict, t }, depth = 0) {
  if (!message || lang === 'en' || !dict || typeof message !== 'string') return message;
  const msg = message.trim();
  for (const entry of compile(dict)) {
    if (entry.exact !== null) {
      if (entry.exact === msg) return dict[entry.key];
      continue;
    }
    const m = entry.re.exec(msg);
    if (!m) continue;
    const vars = {};
    entry.names.forEach((name, i) => {
      let v = m[i + 1];
      if (name === 'tool') {
        const tool = TOOL_BY_ENGLISH_NAME.get(v.toLowerCase());
        if (tool) v = t(`tool.${tool.id}.name`);
      } else if (name === 'detail' && depth < 2) {
        v = translateMessage(v, { lang, dict, t }, depth + 1);
      }
      vars[name] = v;
    });
    return dict[entry.key].replace(/\{(\w+)\}/g, (s, k) => (vars[k] !== undefined ? vars[k] : s));
  }
  return message;
}

/**
 * Text for an API error (Task 4). Accepts an Error with `.data`, a response body
 * ({ message, error_code, error_params }) or { message, code, params }.
 *   English: the server's own English message (most specific), else the code text.
 *   Other languages: an exact translation of the message if catalogued, else the
 *   translation of the stable error code, else the English message (untranslated).
 */
export function translateError(err, { lang, dict, t }) {
  if (!err) return '';
  const data = err.data && typeof err.data === 'object' ? err.data : err;
  const message =
    (typeof err.message === 'string' && err.message) ||
    (typeof data.message === 'string' && data.message) ||
    '';
  const code = err.code || data.error_code || data.code || '';
  const rawParams = err.params || data.error_params || data.params || {};
  const params = { ...rawParams };

  if (params.count === undefined && typeof params.seconds === 'number') {
    params.count = params.seconds;
  }

  if (code === 'too_many_files' && params.max === undefined && message) {
    const match = /\bmaximum of (\d+)\b|\b(\d+)\s+(?:files|images)\b/i.exec(message);
    const extracted = match?.[1] || match?.[2];
    if (extracted) {
      params.max = Number(extracted);
    }
  }

  const hasCode = code && dict && Object.prototype.hasOwnProperty.call(dict, `errc.${code}`);
  if (lang === 'en' || !dict) return message || (code ? t(`errc.${code}`, params) : '');

  if (code === 'too_many_files' && hasCode) {
    return t(`errc.${code}`, params);
  }

  if (message) {
    const exact = translateMessage(message, { lang, dict, t });
    if (exact !== message) return exact;
  }

  if (hasCode && code !== 'unknown_error') return t(`errc.${code}`, params);
  return message || (hasCode ? t(`errc.${code}`, params) : '');
}