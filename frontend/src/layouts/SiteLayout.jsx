import { useEffect, useRef } from 'react';
import Header from '../components/navigation/Header';
import Footer from '../components/navigation/Footer';
import { LanguageSaveNotice } from '../components/navigation/Controls';
import { useLocation } from '../lib/router';
import { useT } from '../i18n';

/**
 * Page shell: skip link, header, <main>, footer.
 * After client-side navigation focus moves to <main> so screen-reader and
 * keyboard users start at the new page content (not on the first load, and not
 * for in-page hash links).
 */
export default function SiteLayout({ children, footer = true, wide = false }) {
  const t = useT();
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  // Compare with the previous path (not a 'first render' flag, which StrictMode's
  // double-invoked effects would defeat and steal focus on initial load).
  const prevPath = useRef(pathname);
  useEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;
    if (!window.location.hash) mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <div className={`site ${wide ? 'site-wide' : ''}`}>
      <a href="#main" className="skip-link">{t('nav.skip')}</a>
      <Header />
      <LanguageSaveNotice />
      <main id="main" ref={mainRef} tabIndex={-1} className="site-main">
        {children}
      </main>
      {footer && <Footer />}
    </div>
  );
}
