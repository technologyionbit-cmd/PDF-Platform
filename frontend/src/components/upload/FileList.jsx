import { useEffect, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { fileExtension, fileTypeLabel, formatFileSize, pluralise } from '../../utils/format';
import { usePageThumbnail, useNearViewport, usePdfInfo } from '../../hooks/usePdf';
import { fileKind } from '../../config/fileTypes';

function ImagePreview({ file }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? <img src={url} alt="" /> : null;
}

function PdfPreview({ file }) {
  const ref = useRef(null);
  const near = useNearViewport(ref);
  const src = usePageThumbnail(file, 1, 72, near);
  return <span ref={ref} className="file-thumb-inner">{src ? <img src={src} alt="" /> : <span className="file-thumb-label">PDF</span>}</span>;
}

function FileMeta({ file }) {
  const isPdf = fileExtension(file.name) === 'pdf';
  const info = usePdfInfo(isPdf ? file : null);
  return (
    <span className="file-meta">
      <span>{fileTypeLabel(file.type, file.name)}</span>
      <span aria-hidden="true">·</span>
      <span>{formatFileSize(file.size)}</span>
      {isPdf && info && info.pageCount > 0 && (<><span aria-hidden="true">·</span><span>{pluralise(info.pageCount, 'page')}</span></>)}
      {isPdf && info?.encrypted && (<><span aria-hidden="true">·</span><span className="file-meta-warn"><Icon name="lock" size={13} /> password-protected</span></>)}
    </span>
  );
}

/**
 * Selected files with remove, replace (single-file slots) and reorder
 * (drag and drop, or the up/down buttons for keyboard users).
 */
export default function FileList({ slot, files, onRemove, onMove, onReplace, disabled }) {
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const replaceRef = useRef(null);
  const [announce, setAnnounce] = useState('');
  const reorder = slot.reorder && files.length > 1 && !disabled;
  const isImage = slot.kind === 'image' || slot.kind === 'png';

  const move = (from, to) => {
    if (to < 0 || to >= files.length || from === to) return;
    onMove(from, to);
    setAnnounce(`${files[from].name} moved to position ${to + 1} of ${files.length}.`);
  };

  return (
    <>
      <ol className={`file-list ${reorder ? 'is-sortable' : ''}`} aria-label={slot.label}>
        {files.map((file, i) => (
          <li
            key={`${file.name}-${file.size}-${file.lastModified}-${i}`}
            className={`file-row ${dragIndex === i ? 'is-dragging' : ''} ${overIndex === i && dragIndex !== i ? 'is-drop-target' : ''}`}
            draggable={reorder}
            onDragStart={reorder ? (e) => { setDragIndex(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); } : undefined}
            onDragOver={reorder ? (e) => { e.preventDefault(); setOverIndex(i); } : undefined}
            onDragLeave={reorder ? () => setOverIndex((v) => (v === i ? null : v)) : undefined}
            onDrop={reorder ? (e) => { e.preventDefault(); if (dragIndex !== null) move(dragIndex, i); setDragIndex(null); setOverIndex(null); } : undefined}
            onDragEnd={() => { setDragIndex(null); setOverIndex(null); }}
          >
            {reorder && <span className="file-grip" aria-hidden="true"><Icon name="grip" size={18} /></span>}
            {slot.multiple && <span className="file-index" aria-hidden="true">{i + 1}</span>}
            <span className="file-thumb">{isImage ? <ImagePreview file={file} /> : slot.kind === 'pdf' ? <PdfPreview file={file} /> : <span className="file-thumb-label">{fileTypeLabel(file.type, file.name)}</span>}</span>
            <span className="file-text">
              <span className="file-name" title={file.name}>{file.name}</span>
              <FileMeta file={file} />
            </span>
            <span className="file-actions">
              {reorder && (
                <>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move ${file.name} up`}>
                    <Icon name="arrow-up" size={16} />
                  </button>
                  <button type="button" className="icon-btn icon-btn-sm" onClick={() => move(i, i + 1)} disabled={i === files.length - 1} aria-label={`Move ${file.name} down`}>
                    <Icon name="arrow-down" size={16} />
                  </button>
                </>
              )}
              {!slot.multiple && onReplace && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => replaceRef.current?.click()} disabled={disabled}>
                  <Icon name="replace" size={16} /> Replace
                </button>
              )}
              <button type="button" className="icon-btn icon-btn-sm icon-btn-danger" onClick={() => onRemove(i)} disabled={disabled} aria-label={`Remove ${file.name}`}>
                <Icon name="trash" size={16} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      {!slot.multiple && onReplace && (
        <input
          ref={replaceRef}
          type="file"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          accept={fileKind(slot.kind).accept}
          onChange={(e) => { if (e.target.files?.length) onReplace(e.target.files); e.target.value = ''; }}
        />
      )}
      <p className="visually-hidden" aria-live="polite">{announce}</p>
    </>
  );
}
