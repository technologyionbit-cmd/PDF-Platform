import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import BrandLogo from '../BrandLogo';
import Icon from '../common/Icon';
import ToolArt from '../illustrations/ToolArt';
import { Link, NavLink, useLocation, useNavigate } from '../../lib/router';
import { CATEGORIES, TOOL_COUNT, toolPath, toolsInCategory } from '../../config/tools';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import useDismiss from '../../hooks/useDismiss';
import { LanguageSelect, ThemeMenu, ThemeSegmented } from './Controls';

function initials(name = '', email = '') {
  const src = name.trim() || email;
  const parts = src.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** "Tools" mega menu (desktop). */
/** Popover state that closes itself when the route changes. */
function useRouteDisclosure() {
  const { pathname } = useLocation();
  const [openAt, setOpenAt] = useState(null);
  const open = openAt === pathname;
  const setOpen = useCallback((v) => setOpenAt((cur) => {
    const next = typeof v === 'function' ? v(cur === pathname) : v;
    return next ? pathname : null;
  }), [pathname]);
  return [open, setOpen];
}

function ToolsMenu() {
  const [open, setOpen] = useRouteDisclosure();
  const wrap = useRef(null);
  const button = useRef(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), [setOpen]);
  useDismiss(wrap, open, close, button);
  return (
    <div className="popover-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className={`nav-link nav-trigger ${open ? 'is-open' : ''}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        Tools <Icon name="chevron-down" size={16} className="nav-caret" />
      </button>
      {open && (
        <div className="mega-menu" id={id}>
          <div className="mega-menu-grid">
            {CATEGORIES.map((c) => (
              <section key={c.id} className="mega-menu-col" aria-labelledby={`${id}-${c.id}`}>
                <h2 id={`${id}-${c.id}`} className="mega-menu-heading">{c.name}</h2>
                <ul>
                  {toolsInCategory(c.id).map((t) => (
                    <li key={t.id}>
                      <Link to={toolPath(t)} className="mega-menu-link" onClick={close}>
                        <span className="mega-menu-art"><ToolArt toolId={t.id} size={34} /></span>
                        <span>{t.name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="mega-menu-footer">
            <Link to="/tools" className="link-arrow" onClick={close}>
              Browse all {TOOL_COUNT} tools <Icon name="arrow-right" size={16} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function UserMenu({ user, isAdmin, onLogout }) {
  const [open, setOpen] = useRouteDisclosure();
  const wrap = useRef(null);
  const button = useRef(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), [setOpen]);
  useDismiss(wrap, open, close, button);
  return (
    <div className="popover-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="avatar-btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Account menu for ${user.name || user.email}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="avatar" aria-hidden="true">{initials(user.name, user.email)}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div className="popover popover-end user-menu" id={id}>
          <div className="user-menu-head">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
          <Link className="popover-item" to="/dashboard" onClick={close}><Icon name="grid" size={17} /> Dashboard</Link>
          <Link className="popover-item" to="/dashboard/files" onClick={close}><Icon name="folder" size={17} /> My files</Link>
          <Link className="popover-item" to="/dashboard/history" onClick={close}><Icon name="history" size={17} /> History</Link>
          <Link className="popover-item" to="/dashboard/notifications" onClick={close}><Icon name="bell" size={17} /> Notifications</Link>
          <Link className="popover-item" to="/dashboard/profile" onClick={close}><Icon name="settings" size={17} /> Account settings</Link>
          {isAdmin && <Link className="popover-item" to="/admin" onClick={close}><Icon name="shield" size={17} /> Admin panel</Link>}
          <div className="popover-sep" />
          <button type="button" className="popover-item" onClick={() => { close(); onLogout(); }}>
            <Icon name="log-out" size={17} /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

/** Full-screen mobile navigation (dialog with focus trap). */
function MobileMenu({ open, onClose, user, isAdmin, onLogout, returnFocusRef }) {
  const ref = useRef(null);
  const { resolved } = useTheme();
  const [expanded, setExpanded] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    const node = ref.current;
    const previous = document.activeElement;
    const returnTo = returnFocusRef?.current;
    node.querySelector('button, a')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const items = [...node.querySelectorAll('a[href],button:not([disabled]),select,input')].filter((el) => el.offsetParent !== null);
        const first = items[0]; const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    node.addEventListener('keydown', onKey);
    document.body.classList.add('has-modal');
    return () => {
      node.removeEventListener('keydown', onKey);
      document.body.classList.remove('has-modal');
      (returnTo || previous)?.focus?.();
    };
  }, [open, onClose, returnFocusRef]);
  if (!open) return null;
  // Portal: the sticky header uses backdrop-filter, which would otherwise become
  // the containing block of this fixed-position panel.
  return createPortal(
    <div className="mobile-menu" ref={ref} role="dialog" aria-modal="true" aria-label="Menu" id="mobile-menu">
      <div className="mobile-menu-top">
        <Link to="/" onClick={onClose} aria-label="Fileaholic home"><BrandLogo height={28} theme={resolved} /></Link>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close menu">
          <Icon name="close" size={22} />
        </button>
      </div>
      <div className="mobile-menu-body">
        <Link to="/tools" className="mobile-menu-primary" onClick={onClose}>
          <Icon name="grid" size={20} /> All {TOOL_COUNT} tools <Icon name="arrow-right" size={18} className="push-end" />
        </Link>
        <ul className="mobile-cats">
          {CATEGORIES.map((c) => {
            const isOpen = expanded === c.id;
            return (
              <li key={c.id}>
                <button type="button" className="mobile-cat-btn" aria-expanded={isOpen} aria-controls={`mcat-${c.id}`} onClick={() => setExpanded(isOpen ? null : c.id)}>
                  <span>{c.name}</span>
                  <span className="mobile-cat-count">{toolsInCategory(c.id).length}</span>
                  <Icon name="chevron-down" size={18} className="mobile-cat-caret" />
                </button>
                {isOpen && (
                  <ul className="mobile-tool-list" id={`mcat-${c.id}`}>
                    {toolsInCategory(c.id).map((t) => (
                      <li key={t.id}>
                        <Link to={toolPath(t)} onClick={onClose}>
                          <span className="mega-menu-art"><ToolArt toolId={t.id} size={30} /></span> {t.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mobile-menu-section">
          <ThemeSegmented name="theme-mobile" />
          <div className="field">
            <span className="field-label">Language</span>
            <LanguageSelect />
          </div>
        </div>
      </div>
      <div className="mobile-menu-footer">
        {user ? (
          <>
            <div className="mobile-user">
              <span className="avatar" aria-hidden="true">{initials(user.name, user.email)}</span>
              <div><strong>{user.name}</strong><span>{user.email}</span></div>
            </div>
            <Link to="/dashboard" className="btn btn-primary btn-block" onClick={onClose}><Icon name="grid" size={18} /> Dashboard</Link>
            {isAdmin && <Link to="/admin" className="btn btn-secondary btn-block" onClick={onClose}><Icon name="shield" size={18} /> Admin panel</Link>}
            <button type="button" className="btn btn-ghost btn-block" onClick={() => { onClose(); onLogout(); }}><Icon name="log-out" size={18} /> Log out</button>
          </>
        ) : (
          <>
            <Link to="/register" className="btn btn-primary btn-block" onClick={onClose}>Sign up</Link>
            <Link to="/login" className="btn btn-secondary btn-block" onClick={onClose}>Log in</Link>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default function Header() {
  const { user, isAdmin, logout, status } = useAuth();
  const { resolved } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useRouteDisclosure();
  const [scrolled, setScrolled] = useState(false);
  const menuBtnRef = useRef(null);
  const closeMobile = useCallback(() => setMobileOpen(false), [setMobileOpen]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="container header-inner">
        <Link to="/" className="header-logo" aria-label="Fileaholic home">
          <BrandLogo height={30} theme={resolved} />
        </Link>

        <nav className="header-nav" aria-label="Main">
          <ToolsMenu />
          <NavLink to="/tools/merge-pdf" className="nav-link">Merge</NavLink>
          <NavLink to="/tools/compress-pdf" className="nav-link">Compress</NavLink>
          <NavLink to="/tools/pdf-to-word" className="nav-link">PDF to Word</NavLink>
          <NavLink to="/tools/sign-pdf" className="nav-link">Sign</NavLink>
        </nav>

        <div className="header-actions">
          <div className="header-desktop-only">
            <LanguageSelect compact />
          </div>
          <ThemeMenu />
          {status === 'loading' ? (
            <span className="header-auth-placeholder" aria-hidden="true" />
          ) : user ? (
            <>
              <Link to="/dashboard" className="btn btn-secondary btn-sm header-desktop-only">
                <Icon name="grid" size={16} /> Dashboard
              </Link>
              <div className="header-desktop-only"><UserMenu user={user} isAdmin={isAdmin} onLogout={handleLogout} /></div>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm header-desktop-only">Log in</Link>
              <Link to="/register" className="btn btn-primary btn-sm header-desktop-only">Sign up</Link>
            </>
          )}
          <button
            type="button"
            ref={menuBtnRef}
            className="icon-btn header-menu-btn"
            aria-label="Open menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            onClick={() => setMobileOpen(true)}
          >
            <Icon name="menu" size={22} />
          </button>
        </div>
      </div>
      <MobileMenu open={mobileOpen} onClose={closeMobile} user={user} isAdmin={isAdmin} onLogout={handleLogout} returnFocusRef={menuBtnRef} />
    </header>
  );
}
