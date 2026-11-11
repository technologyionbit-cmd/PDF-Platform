import { useEffect, useState } from 'react';
import { getPdfInfo, renderThumbnail } from '../services/pdf';

/** Page count / metadata of a PDF File (null while loading). */
export function usePdfInfo(file) {
  const [state, setState] = useState({ file: null, info: null });
  useEffect(() => {
    if (!file) return undefined;
    let alive = true;
    getPdfInfo(file).then((info) => { if (alive) setState({ file, info }); });
    return () => { alive = false; };
  }, [file]);
  return file && state.file === file ? state.info : null;
}

/** Lazily rendered page thumbnail (data URL or null). Renders only when `enabled`. */
export function usePageThumbnail(file, pageNumber, width = 140, enabled = true) {
  const [state, setState] = useState({ key: '', src: null });
  const key = file ? `${file.name}:${file.size}:${file.lastModified}:${pageNumber}:${width}` : '';
  useEffect(() => {
    if (!file || !enabled) return undefined;
    let alive = true;
    renderThumbnail(file, pageNumber, width)
      .then((src) => { if (alive) setState({ key, src }); })
      .catch(() => { if (alive) setState({ key, src: null }); });
    return () => { alive = false; };
  }, [file, pageNumber, width, enabled, key]);
  return state.key === key ? state.src : null;
}

/** true once `ref` has been near the viewport (for lazy thumbnails). */
export function useNearViewport(ref) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    if (!('IntersectionObserver' in window)) { setSeen(true); return undefined; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [ref, seen]);
  return seen;
}
