import { useEffect, useRef } from 'react';
import Header from '../components/navigation/Header';
import Footer from '../components/navigation/Footer';
import { useLocation } from '../lib/router';

/**
 * Page shell: skip link, header, <main>, footer.
 * After client-side navigation focus moves to <main> so screen-reader and
 * keyboard users start at the new page content (not on the first load, and not
 * for in-page hash links).
 */
export default function SiteLayout({ children, footer = true, wide = false }) {
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!window.location.hash) mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <div className={`site ${wide ? 'site-wide' : ''}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <main id="main" ref={mainRef} tabIndex={-1} className="site-main">
        {children}
      </main>
      {footer && <Footer />}
    </div>
  );
}
