import { useCallback, useEffect, useRef, useState } from 'react';
import { getJson } from '../services/api';

/**
 * GET a JSON endpoint and keep { data, error, loading }. Re-fetches when the
 * serialised params change; `reload()` fetches again. Stale responses are ignored.
 */
export default function useApi(endpoint, params = null, { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: enabled });
  const key = JSON.stringify(params);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await getJson(endpoint, key === 'null' ? null : JSON.parse(key));
      if (id === seq.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (id === seq.current) setState((s) => ({ data: s.data, error, loading: false }));
    }
  }, [endpoint, key]);
  useEffect(() => {
    if (enabled) load();
  }, [load, enabled]);
  return { ...state, reload: load };
}
