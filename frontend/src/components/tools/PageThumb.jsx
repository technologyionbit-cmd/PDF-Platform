import { useRef } from 'react';
import { useNearViewport, usePageThumbnail } from '../../hooks/usePdf';

/** Lazily rendered thumbnail of one PDF page (renders when scrolled near). */
export default function PageThumb({ file, page, width = 110, rotate = 0 }) {
  const ref = useRef(null);
  const near = useNearViewport(ref);
  const src = usePageThumbnail(file, page, width, near);
  return (
    <span ref={ref} className="page-thumb-img" style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined}>
      {src ? <img src={src} alt="" draggable="false" /> : <span className="page-thumb-skeleton" />}
    </span>
  );
}
