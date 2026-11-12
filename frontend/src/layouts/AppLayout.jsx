import { useEffect, useRef, useState } from 'react';
import '../styles/dashboard.css';
import Icon from '../components/common/Icon';
import { NavLink, useLocation } from '../lib/router';
import { useT } from '../i18n';

/**
 * Dashboard / admin shell: sidebar navigation (horizontal tabs on small
 * screens) next to the page content.
 */
/**
 * On narrow screens the sidebar is a horizontally scrolling tab strip. A fade on the left
 * and/or right edge shows that more tabs are hidden in that direction (physical sides, so it
 * also works right-to-left), and the active tab is scrolled into view (T5-15).
 */
function useTabStrip() {
  const ref = useRef(null);
  const { pathname } = useLocation();
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 1) { setMore((m) => (m.left || m.right ? { left: false, right: false } : m)); return; }
      // RTL scrollLeft runs from 0 to -max in current browsers; LTR from 0 to max.
      const rtl = getComputedStyle(el).direction === 'rtl';
      const fromLeft = rtl ? max + el.scrollLeft : el.scrollLeft;
      const next = { left: fromLeft > 1, right: fromLeft < max - 1 };
      setMore((m) => (m.left === next.left && m.right === next.right ? m : next));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', update); ro?.disconnect(); };
  }, []);
  useEffect(() => {
    const el = ref.current;
    const active = el?.querySelector('.app-nav-link.is-active');
    if (!el || !active || el.scrollWidth <= el.clientWidth) return;
    const a = active.getBoundingClientRect(); const box = el.getBoundingClientRect();
    if (a.left < box.left || a.right > box.right) el.scrollBy({ left: a.left + a.width / 2 - (box.left + box.width / 2) });
  }, [pathname]);
  return [ref, `${more.left ? 'has-more-left' : ''} ${more.right ? 'has-more-right' : ''}`.trim()];
}

export default function AppLayout({ label, nav, footerNav, children }) {
  const t = useT();
  const [stripRef, stripClass] = useTabStrip();
  return (
    <div className="app-shell container">
      <aside className={`app-sidebar ${stripClass}`.trim()} ref={stripRef} data-testid="app-tabs">
        <nav aria-label={label}>
          <p className="app-sidebar-label">{label}</p>
          <ul>
            {nav.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className="app-nav-link">
                  <Icon name={item.icon} size={19} />
                  <span>{item.label}</span>
                  {item.badge ? <span className="app-nav-badge" aria-label={t('count.unread', { count: item.badge })}>{item.badge}</span> : null}
                </NavLink>
              </li>
            ))}
          </ul>
          {footerNav && (
            <ul className="app-sidebar-footer">
              {footerNav.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className="app-nav-link">
                    <Icon name={item.icon} size={19} />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
        </nav>
      </aside>
      <div className="app-content">{children}</div>
    </div>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <header className="app-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="app-page-actions">{actions}</div>}
    </header>
  );
}
