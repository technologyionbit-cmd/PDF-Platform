// Server capabilities (backend api/capabilities.php): which external engines are usable and
// which limits apply. Loaded once per page load and shared; the server stays authoritative
// (every limit is enforced again on upload), so a failed load simply disables the hints.
import { useEffect, useState } from 'react';
import { getJson } from './api';

let cache = null;
let pending = null;
const listeners = new Set();

export function loadCapabilities() {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = getJson('capabilities.php')
      .then((data) => {
        cache = data.capabilities || null;
        listeners.forEach((fn) => fn(cache));
        return cache;
      })
      .catch(() => {
        pending = null; // try again on the next page that asks
        return null;
      });
  }
  return pending;
}

/** Capabilities object, or null while loading / when unavailable. */
export function useCapabilities() {
  const [caps, setCaps] = useState(cache);
  useEffect(() => {
    if (cache) return undefined;
    let alive = true;
    const listener = (value) => { if (alive) setCaps(value); };
    listeners.add(listener);
    loadCapabilities().then((value) => { if (alive && value) setCaps(value); });
    return () => { alive = false; listeners.delete(listener); };
  }, []);
  return caps;
}

/**
 * 'ready' | 'browser' | 'missing' | 'unknown' for a registry tool: whether its external engine
 * (Ghostscript / ConvertAPI) is usable on this server.
 */
export function engineState(caps, tool) {
  if (tool.engine !== 'ghostscript' && tool.engine !== 'convertapi') return 'ready';
  if (!caps?.engines) return 'unknown';
  // Task 6: tools with an in-browser implementation (pdf.js / pdf-lib) run on the device when the
  // server engine is not installed; the server engine is always preferred when available.
  if (tool.engine === 'ghostscript') return caps.engines.ghostscript?.available ? 'ready' : tool.browserFallback ? 'browser' : 'missing';
  return caps.engines.convertapi?.configured ? 'ready' : 'missing';
}

/** Per-file upload limit in bytes for an input kind, or 0 when unknown. */
export function uploadLimit(caps, kind) {
  const n = Number(caps?.uploads?.max_bytes?.[kind]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
