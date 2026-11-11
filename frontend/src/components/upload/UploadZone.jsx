import { useId, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { fileKind } from '../../config/fileTypes';
import { useT } from '../../i18n';

/**
 * Reusable drop zone + file picker. Files are checked against the slot's kind
 * (extension / MIME type) for early feedback; the server validates again.
 * All wording comes from whole-sentence keys per file kind (upload.<kind>.*),
 * because nouns cannot be spliced safely across languages.
 *
 * props: slot (registry input), onFiles(File[]), onReject(message),
 *        compact (smaller "add more" variant), disabled, title, hint
 */
export default function UploadZone({ slot, onFiles, onReject, compact = false, disabled = false, title, hint }) {
  const t = useT();
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const id = useId();
  const kind = fileKind(slot.kind);
  const k = (name, vars) => t(`upload.${slot.kind}.${name}`, vars);

  const accept = (list) => {
    const all = Array.from(list || []);
    if (!all.length) return;
    const good = all.filter(kind.test);
    const bad = all.filter((f) => !kind.test(f));
    if (bad.length) {
      onReject?.(k('reject', { count: bad.length, names: bad.map((f) => `“${f.name}”`).join(', ') }));
    }
    if (good.length) onFiles(slot.multiple ? good : good.slice(0, 1));
  };

  const handlers = disabled ? {} : {
    onDragEnter: (e) => { e.preventDefault(); depth.current += 1; setOver(true); },
    onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; },
    onDragLeave: () => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDrop: (e) => { e.preventDefault(); depth.current = 0; setOver(false); accept(e.dataTransfer.files); },
  };

  return (
    <div
      className={`upload-zone ${compact ? 'is-compact' : ''} ${over ? 'is-over' : ''} ${disabled ? 'is-disabled' : ''}`.trim()}
      {...handlers}
      onClick={(e) => { if (!disabled && e.target === e.currentTarget) inputRef.current?.click(); }}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        className="visually-hidden"
        accept={kind.accept}
        multiple={slot.multiple}
        disabled={disabled}
        data-slot={slot.id}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => { accept(e.target.files); e.target.value = ''; }}
      />
      {compact ? (
        <button type="button" className="upload-add" onClick={() => inputRef.current?.click()} disabled={disabled}>
          <Icon name="plus" size={18} /> {title || (slot.multiple ? k('addMore') : k('chooseOne'))}
        </button>
      ) : (
        <>
          <span className="upload-zone-icon" aria-hidden="true"><Icon name="upload" size={28} /></span>
          <p className="upload-zone-title">{title || (slot.multiple ? k('dropMany') : k('dropOne'))}</p>
          <p className="upload-zone-or">{t('upload.or')}</p>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => inputRef.current?.click()} disabled={disabled}>
            <Icon name="folder" size={18} /> {slot.multiple ? k('chooseMany') : k('chooseOne')}
          </button>
          <p className="upload-zone-hint">{hint || `${t(`kind.${slot.kind}`)} · ${slot.multiple ? t('upload.severalAtOnce') : t('upload.oneFile')}`}</p>
        </>
      )}
      {over && <span className="upload-zone-overlay" aria-hidden="true"><Icon name="download" size={32} /> {t('upload.dropToAdd')}</span>}
    </div>
  );
}
