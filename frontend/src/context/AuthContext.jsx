/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { API_BASE, apiFetch } from '../config';

const AuthContext = createContext(null);

/**
 * Session state. The session lives in an HttpOnly cookie; the SPA only asks
 * /api/me.php who is logged in. Nothing is stored in localStorage.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready'

  const refresh = useCallback(async () => {
    try {
      const response = await apiFetch(`${API_BASE}/me.php`);
      const data = await response.json().catch(() => ({}));
      setUser(response.ok && data.success ? data.user : null);
    } catch (err) {
      console.error('Auth error', err);
      setUser(null);
    } finally {
      setStatus('ready');
    }
  }, []);

  useEffect(() => {
    // Fetches the session from the server; state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await apiFetch(`${API_BASE}/logout.php`, { method: 'POST' });
    } catch (e) {
      console.error(e);
    }
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, status, isAdmin: user?.role === 'admin', setUser, refresh, logout }),
    [user, status, refresh, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
