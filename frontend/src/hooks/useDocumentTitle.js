import { useEffect } from 'react';
import { useT } from '../i18n';

const BASE = 'Fileaholic';

/** Sets document.title ("Merge PDF – Fileaholic") in the active language. */
export default function useDocumentTitle(title) {
  const t = useT();
  const fallback = `${BASE} – ${t('meta.tagline')}`;
  useEffect(() => {
    document.title = title ? `${title} – ${BASE}` : fallback;
  }, [title, fallback]);
}
