/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE, apiFetch } from '../config';
import { useI18n } from '../i18n';

const AuthContext = createContext(null);

// Non-secret hint that this browser had a session on its last visit. It only decides whether
// the first paint waits for /me.php (so a signed-in user never sees the device language flash
// before the account language); the session itself stays in the HttpOnly cookie.
const SESSION_HINT_KEY = 'fh-session-hint';
const SYNC_TIMEOUT_MS = 3000;

function readHint() {
  try { return window.localStorage.getItem(SESSION_HINT_KEY) === '1'; } catch { return false; }
}
function writeHint(on) {
  try {
    if (on) window.localStorage.setItem(SESSION_HINT_KEY, '1');
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch { /* storage unavailable */ }
}

/** Saves the interface language on the account. Resolves true only when the server stored it. */
async function saveAccountLanguage(code) {
  const response = await apiFetch(`${API_BASE}/user_preferences.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: code }),
  });
  const data = await response.json().catch(() => ({}));
  return response.ok && data.success === true && data.preferences?.language === code;
}

/**
 * Session state. The session lives in an HttpOnly cookie; the SPA only asks
 * /api/me.php who is logged in. Nothing secret is stored in localStorage.
 *
 * Language (account first, Task 4 Phase 2):
 * - at login and when a session is restored, a saved account language replaces the
 *   device language (applyAccountLanguage); an account without one keeps the device's
 *   choice and nothing is written to the account;
 * - while logged in, every explicit language choice is saved to the account.
 */
export function AuthProvider({ children }) {
  const { applyAccountLanguage, registerPersister, lang, requested } = useI18n();
  const [user, setUserState] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready'
  const [syncing, setSyncing] = useState(readHint);

  // Sets the user. When a (different) user signs in, the saved account language is applied in
  // the same render batch. Later refreshes of the same user never re-apply it, so a choice
  // that is still being saved cannot be undone by a stale server value.
  const appliedFor = useRef(null);
  const setUser = useCallback((next) => {
    const id = next?.id ?? null;
    if (id !== null && appliedFor.current !== id && next.preferred_language) applyAccountLanguage(next.preferred_language);
    appliedFor.current = id;
    writeHint(Boolean(next));
    setUserState(next || null);
  }, [applyAccountLanguage]);

  const refresh = useCallback(async () => {
    let next = null;
    try {
      const response = await apiFetch(`${API_BASE}/me.php`);
      const data = await response.json().catch(() => ({}));
      next = response.ok && data.success ? data.user : null;
    } catch (err) {
      console.error('Auth error', err);
    }
    setUser(next);
    setStatus('ready');
  }, [setUser]);

  useEffect(() => {
    // Fetches the session from the server; state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  // While logged in, explicit language changes are saved to the account.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) { registerPersister(null); return undefined; }
    registerPersister(async (code) => {
      const ok = await saveAccountLanguage(code);
      if (ok) setUserState((u) => (u && u.id === userId ? { ...u, preferred_language: code } : u));
      return ok;
    });
    return () => registerPersister(null);
  }, [userId, registerPersister]);

  // Returning signed-in visitor: hold the first paint until the account language is known
  // and loaded (bounded by SYNC_TIMEOUT_MS so a slow API never blocks the page).
  const settled = status === 'ready' && lang === requested;
  useEffect(() => {
    if (!syncing) return undefined;
    if (settled) { setSyncing(false); return undefined; } // eslint-disable-line react-hooks/set-state-in-effect
    const id = setTimeout(() => setSyncing(false), SYNC_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [syncing, settled]);

  const logout = useCallback(async () => {
    try {
      await apiFetch(`${API_BASE}/logout.php`, { method: 'POST' });
    } catch (e) {
      console.error(e);
    }
    // The interface keeps its current language on this device after logout.
    setUser(null);
  }, [setUser]);

  const value = useMemo(
    () => ({ user, status, isAdmin: user?.role === 'admin', setUser, refresh, logout }),
    [user, status, setUser, refresh, logout],
  );
  if (syncing && !settled) return null;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
