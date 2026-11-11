/* eslint-disable react-refresh/only-export-components */
/*
 * Tiny History-API router (no dependency).
 * - <RouterProvider> tracks location and re-renders on push/replace/popstate.
 * - useLocation(), useNavigate(), <Link>, matchPath().
 * Direct URLs and refreshes work because the dev server / production web server
 * serve index.html for unknown paths (see SETUP.md, "SPA routing").
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const RouterContext = createContext(null);

function readLocation() {
  const { pathname, search, hash } = window.location;
  return { pathname, search, hash };
}

/** Scroll to the hash target (if any) or to the top after a navigation has rendered. */
function scrollAfterNavigation(hash) {
  requestAnimationFrame(() => {
    const id = hash ? decodeURIComponent(hash.slice(1)) : '';
    const target = id ? document.getElementById(id) : null;
    if (target) {
      target.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo(0, 0);
    }
  });
}

export function RouterProvider({ children }) {
  const [location, setLocation] = useState(readLocation);

  useEffect(() => {
    const onPop = () => setLocation(readLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to, { replace = false, scroll = true } = {}) => {
    if (typeof to === 'number') {
      window.history.go(to);
      return;
    }
    const url = new URL(to, window.location.href);
    if (url.origin !== window.location.origin) {
      window.location.assign(url.href);
      return;
    }
    const next = url.pathname + url.search + url.hash;
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (next !== current) {
      window.history[replace ? 'replaceState' : 'pushState'](null, '', next);
    }
    setLocation(readLocation());
    if (scroll) scrollAfterNavigation(url.hash);
  }, []);

  const value = useMemo(() => ({ location, navigate }), [location, navigate]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useLocation() {
  return useContext(RouterContext).location;
}

export function useNavigate() {
  return useContext(RouterContext).navigate;
}

export function useSearchParams() {
  const { search } = useLocation();
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** Normalise a pathname: no trailing slash (except "/"). */
export function normalisePath(pathname) {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname;
}

/**
 * Match "/tools/:slug" style patterns. Returns params or null.
 * A trailing "/*" matches any remainder (exposed as params["*"]).
 */
export function matchPath(pattern, pathname) {
  const path = normalisePath(pathname);
  const wildcard = pattern.endsWith('/*');
  const parts = (wildcard ? pattern.slice(0, -2) : pattern).split('/').filter(Boolean);
  const segs = path.split('/').filter(Boolean);
  if (wildcard ? segs.length < parts.length : segs.length !== parts.length) return null;
  const params = {};
  for (let i = 0; i < parts.length; i += 1) {
    if (parts[i].startsWith(':')) {
      try {
        params[parts[i].slice(1)] = decodeURIComponent(segs[i]);
      } catch {
        return null;
      }
    } else if (parts[i] !== segs[i]) {
      return null;
    }
  }
  if (wildcard) params['*'] = segs.slice(parts.length).join('/');
  return params;
}

/** Only allow same-app relative redirects ("/x"), never "//evil" or absolute URLs. */
export function safeNextPath(value, fallback = '/dashboard') {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback;
  }
  return value;
}

/**
 * <a> that navigates client-side. Modified clicks (new tab, etc.), external
 * URLs and target="_blank" fall through to the browser.
 */
export function Link({ to, replace = false, onClick, children, ...rest }) {
  const navigate = useNavigate();
  const handleClick = (event) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      (rest.target && rest.target !== '_self') ||
      /^[a-z]+:/i.test(to)
    ) {
      return;
    }
    event.preventDefault();
    navigate(to, { replace });
  };
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

/** <Link> that sets aria-current="page" and an "is-active" class when it matches the current path. */
export function NavLink({ to, end = false, className = '', children, ...rest }) {
  const { pathname } = useLocation();
  const path = normalisePath(pathname);
  const target = normalisePath(to.split(/[?#]/)[0]);
  const active = end ? path === target : path === target || path.startsWith(target + '/');
  return (
    <Link to={to} className={`${className}${active ? ' is-active' : ''}`.trim()} aria-current={active ? 'page' : undefined} {...rest}>
      {children}
    </Link>
  );
}
