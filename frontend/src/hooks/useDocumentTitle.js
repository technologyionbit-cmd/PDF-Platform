import { useEffect } from 'react';
import { useI18n } from '../i18n';

const BASE = 'Fileaholic';
const OG_LOCALE = { en: 'en_US', ar: 'ar_AR', fr: 'fr_FR', es: 'es_ES' };

function setMeta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Page title, description and link-preview tags in the active language:
 *   document.title          "Merge PDF – Fileaholic"
 *   <meta name=description> `description`, or the site description (meta.description)
 *   og:title / og:description / og:locale, twitter:title / twitter:description
 *
 * index.html keeps static English tags as the fallback for clients that do not run
 * JavaScript. Crawlers and link-preview bots usually read only that static HTML, so
 * localised previews are NOT guaranteed (see docs/FRONTEND_ARCHITECTURE.md).
 */
export default function useDocumentTitle(title, description) {
  const { t, lang } = useI18n();
  const fullTitle = title ? `${title} – ${BASE}` : `${BASE} – ${t('meta.tagline')}`;
  const desc = description || t('meta.description');
  useEffect(() => {
    document.title = fullTitle;
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', fullTitle);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:locale', OG_LOCALE[lang] || OG_LOCALE.en);
    setMeta('name', 'twitter:title', fullTitle);
    setMeta('name', 'twitter:description', desc);
  }, [fullTitle, desc, lang]);
}
