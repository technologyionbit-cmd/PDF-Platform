import { useEffect, useId, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { fileKind } from '../../config/fileTypes';
import { useI18n } from '../../i18n';

/**
 * Reusable drop zone + file picker. Files are checked against the slot's kind
 * (extension / MIME type) for early feedback; the server validates again.
 * All wording comes from whole-sentence keys per file kind (upload.<kind>.*),
 * because nouns cannot be spliced safely across languages.
 *
 * props: slot (registry input), onFiles(File[]), onReject(message),
 *        compact (smaller "add more" variant), disabled, title, hint
 * Opt-in slot fields (slots without them behave as before):
 *   rejectExtra – refuse several files on a single-file slot with a message
 *   screen(file) – async content check before a file is added; resolves to an English
 *                  (msg:-catalogued) problem message, or null to accept the file
 */
export default function UploadZone({ slot, onFiles, onReject, compact = false, disabled = false, title, hint }) {
  const { t, tm } = useI18n();
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);
  const [checking, setChecking] = useState(false);
  const mounted = useRef(true);
  const depth = useRef(0);
  const id = useId();
  const kind = fileKind(slot.kind);
  const k = (name, vars) => t(`upload.${slot.kind}.${name}`, vars);
  const busy = disabled || checking;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // slot.screen: add the files only if every one passes; otherwise show why and add nothing.
  const screenThenAdd = async (files) => {
    setChecking(true);
    let problem = null;
    try {
      for (const file of files) {
        problem = await slot.screen(file);
        if (problem) break;
      }
    } catch {
      // The check itself failed (e.g. its code could not load): accept the file and let the
      // check before converting, and the server, decide.
      problem = null;
    } finally {
      if (mounted.current) setChecking(false);
    }
    if (!mounted.current) return;
    if (problem) onReject?.(tm(problem));
    else onFiles(files);
  };

  const accept = (list) => {
    const all = Array.from(list || []);
    if (!all.length) return;
    // slot.rejectExtra: refuse several files on a single-file slot instead of silently keeping the first.
    if (slot.rejectExtra && !slot.multiple && all.length > 1) {
      onReject?.(k('onlyOne'));
      return;
    }
    const good = all.filter(kind.test);
    const bad = all.filter((f) => !kind.test(f));
    if (bad.length) {
      onReject?.(k('reject', { count: bad.length, names: bad.map((f) => `“${f.name}”`).join(', ') }));
    }
    if (!good.length) return;
    const chosen = slot.multiple ? good : good.slice(0, 1);
    if (slot.screen) screenThenAdd(chosen);
    else onFiles(chosen);
  };

  const handlers = busy ? {} : {
    onDragEnter: (e) => { e.preventDefault(); depth.current += 1; setOver(true); },
    onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; },
    onDragLeave: () => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); },
    onDrop: (e) => { e.preventDefault(); depth.current = 0; setOver(false); accept(e.dataTransfer.files); },
  };

  return (
    <div
      className={`upload-zone ${compact ? 'is-compact' : ''} ${over ? 'is-over' : ''} ${busy ? 'is-disabled' : ''}`.trim()}
      {...handlers}
      aria-busy={checking || undefined}
      onClick={(e) => { if (!busy && e.target === e.currentTarget) inputRef.current?.click(); }}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        className="visually-hidden"
        accept={kind.accept}
        multiple={slot.multiple}
        disabled={busy}
        data-slot={slot.id}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => { accept(e.target.files); e.target.value = ''; }}
      />
      {compact ? (
        <button type="button" className="upload-add" onClick={() => inputRef.current?.click()} disabled={busy}>
          <Icon name="plus" size={18} /> {title || (slot.multiple ? k('addMore') : k('chooseOne'))}
        </button>
      ) : (
        <>
          <span className="upload-zone-icon" aria-hidden="true"><Icon name="upload" size={28} /></span>
          <p className="upload-zone-title">{title || (slot.multiple ? k('dropMany') : k('dropOne'))}</p>
          <p className="upload-zone-or">{t('upload.or')}</p>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => inputRef.current?.click()} disabled={busy}>
            <Icon name="folder" size={18} /> {slot.multiple ? k('chooseMany') : k('chooseOne')}
          </button>
          {checking
            ? <p className="upload-zone-hint" role="status">{t('opt.reading')}</p>
            : <p className="upload-zone-hint">{hint || `${t(`kind.${slot.kind}`)} · ${slot.multiple ? t('upload.severalAtOnce') : t('upload.oneFile')}`}</p>}
        </>
      )}
      {over && <span className="upload-zone-overlay" aria-hidden="true"><Icon name="download" size={32} /> {t('upload.dropToAdd')}</span>}
    </div>
  );
}
