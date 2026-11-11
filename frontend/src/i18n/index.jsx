/* eslint-disable react-refresh/only-export-components */
/*
 * Fileaholic i18n (Task 3) – small, dependency-free.
 *
 * - English is bundled; Arabic, French and Spanish are lazy chunks.
 * - t(key, vars): flat keys ("nav.tools"), {name} interpolation, plural values
 *   as { zero, one, two, few, many, other } chosen with Intl.PluralRules
 *   (Arabic uses all six forms). Missing keys fall back to English and are
 *   recorded in window.__fhMissingKeys for QA.
 * - The language is stored per browser in localStorage ("fh-lang"). First visit:
 *   the browser language if supported, otherwise English. index.html applies
 *   lang/dir before first paint.
 * - <html lang> and <html dir> drive fonts (tokens.css :lang(ar)) and RTL layout
 *   (logical CSS properties).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './locales/en';
import { setFormatLocale } from '../utils/format';
import { translateError, translateMessage } from './messages';

export const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN', dir: 'ltr', intl: 'en' },
  { code: 'ar', label: 'العربية', short: 'ع', dir: 'rtl', intl: 'ar-u-nu-latn' },
  { code: 'fr', label: 'Français', short: 'FR', dir: 'ltr', intl: 'fr' },
  { code: 'es', label: 'Español', short: 'ES', dir: 'ltr', intl: 'es' },
];
const CODES = LANGUAGES.map((l) => l.code);
const STORAGE_KEY = 'fh-lang';
const LOADERS = {
  ar: () => import('./locales/ar'),
  fr: () => import('./locales/fr'),
  es: () => import('./locales/es'),
};
const cache = { en };

export function detectLanguage() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (CODES.includes(stored)) return stored;
  } catch { /* storage unavailable */ }
  const nav = (navigator.languages || [navigator.language || 'en']).map((l) => String(l).slice(0, 2).toLowerCase());
  return nav.find((l) => CODES.includes(l)) || 'en';
}

export function languageInfo(code) {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

function interpolate(str, vars) {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
}

function recordMissing(lang, key) {
  if (typeof window === 'undefined') return;
  window.__fhMissingKeys = window.__fhMissingKeys || {};
  window.__fhMissingKeys[`${lang}:${key}`] = true;
}

export function makeTranslator(lang, dict) {
  const intl = languageInfo(lang).intl;
  const plural = new Intl.PluralRules(intl);
  return (key, vars) => {
    let v = dict[key];
    if (v === undefined) {
      if (lang !== 'en') recordMissing(lang, key);
      v = en[key];
    }
    if (v === undefined) {
      recordMissing('en', key);
      return key;
    }
    if (typeof v === 'object') {
      const n = Number(vars?.count ?? 0);
      const form = n === 0 && v.zero !== undefined ? 'zero' : plural.select(n);
      v = v[form] ?? v.other;
    }
    return interpolate(v, vars);
  };
}

const I18nContext = createContext(null);

function applyDocument(lang) {
  const info = languageInfo(lang);
  const root = document.documentElement;
  root.lang = lang;
  root.dir = info.dir;
  setFormatLocale(info.intl);
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(detectLanguage);
  const [dicts, setDicts] = useState(() => ({ en }));
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const dict = dicts[lang];

  useEffect(() => {
    if (cache[lang]) {
      if (!dicts[lang]) setDicts((d) => ({ ...d, [lang]: cache[lang] })); // eslint-disable-line react-hooks/set-state-in-effect
      return undefined;
    }
    let alive = true;
    setLoading(true);
    LOADERS[lang]()
      .then((m) => {
        cache[lang] = m.default;
        if (alive) setDicts((d) => ({ ...d, [lang]: m.default }));
      })
      .catch(() => { if (alive) setFailed(true); /* keep English text */ })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [lang, dicts]);

  // While a newly chosen language loads, keep rendering the last ready one (never unmount the
  // app: that would drop focus and component state). Only the very first load in a non-English
  // language renders nothing until its chunk arrives (no flash of English).
  const [lastReady, setLastReady] = useState('en');
  const [booted, setBooted] = useState(lang === 'en');
  useEffect(() => {
    if (!dict) return;
    setLastReady(lang); // eslint-disable-line react-hooks/set-state-in-effect
    setBooted(true);
  }, [lang, dict]);
  const activeLang = dict ? lang : lastReady;
  // The document switches together with the text, so lang/dir and wording always match.
  useEffect(() => { if (booted || failed) applyDocument(activeLang); }, [activeLang, booted, failed]);

  const setLanguage = useCallback((code) => {
    if (!CODES.includes(code)) return;
    setLangState(code);
    try { window.localStorage.setItem(STORAGE_KEY, code); } catch { /* ignore */ }
  }, []);

  const activeDict = dicts[activeLang] || en;
  const value = useMemo(() => {
    const d = activeDict;
    const t = makeTranslator(activeLang, d);
    const info = languageInfo(activeLang);
    // tm(): translate an English message from the server / registry (see messages.js).
    const tm = (message) => translateMessage(message, { lang: activeLang, dict: d, t });
    // te(): text for an API error, using its stable error_code when the message is not catalogued.
    const te = (err) => translateError(err, { lang: activeLang, dict: d, t });
    return { lang: activeLang, requested: lang, dir: info.dir, intl: info.intl, t, tm, te, setLanguage, loading };
  }, [activeLang, activeDict, lang, setLanguage, loading]);

  // Keep the format helpers in step with the rendered language.
  setFormatLocale(value.intl);
  // First load in a non-English language: wait for its (small, local) chunk instead of
  // flashing English text inside an RTL/LTR document that index.html already prepared.
  if (!booted && !failed) return null;
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useT() {
  return useContext(I18nContext).t;
}

/** Translator for English messages from the server or the registry. */
export function useTm() {
  return useContext(I18nContext).tm;
}
