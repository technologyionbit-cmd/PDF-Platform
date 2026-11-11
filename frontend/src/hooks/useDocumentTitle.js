import { useEffect } from 'react';

const BASE = 'Fileaholic';

/** Sets document.title ("Merge PDF – Fileaholic"). */
export default function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} – ${BASE}` : `${BASE} – Every PDF tool you need, in one place`;
  }, [title]);
}
