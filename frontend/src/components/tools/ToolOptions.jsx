/*
 * Tool-specific settings panels. Every control maps to a field the backend
 * actually accepts (see config/tools.js); nothing here is decorative.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { Field, Segmented } from '../common/ui';
import PageThumb from './PageThumb';
import { formatPageList, parsePageList, parsePageOrder } from '../../utils/pages';
import { pluralise } from '../../utils/format';

function NumberInput({ id, value, onChange, min = 1, max, disabled, describedBy }) {
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      className="input"
      value={value}
      min={min}
      max={max || undefined}
      disabled={disabled}
      aria-describedby={describedBy}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
    />
  );
}

function PageCountNote({ info }) {
  if (!info) return <p className="option-note"><Icon name="file-text" size={16} /> Reading your PDF…</p>;
  if (info.encrypted) return <p className="option-note is-warn"><Icon name="lock" size={16} /> This PDF is password-protected. Unlock it first, then come back.</p>;
  if (!info.pageCount) return <p className="option-note is-warn"><Icon name="alert-triangle" size={16} /> {info.error || 'The page count could not be read in the browser.'} The server will still check the file.</p>;
  return <p className="option-note"><Icon name="file-text" size={16} /> This PDF has <strong>{pluralise(info.pageCount, 'page')}</strong>.</p>;
}

// ------------------------------------------------------------------ Merge
function MergeOptions({ files }) {
  return (
    <p className="option-note">
      <Icon name="layers" size={16} /> {files.files?.length >= 2
        ? `${files.files.length} files will be merged from top to bottom. Drag them or use the arrows to change the order.`
        : 'Add at least two PDF files. They are merged in the order shown.'}
    </p>
  );
}

// ------------------------------------------------------------------ Split
function SplitOptions({ options, set, info, disabled }) {
  const id = useId();
  const total = info?.pageCount || 0;
  const s = Number(options.startPage) || 0; const e = Number(options.endPage) || 0;
  useEffect(() => {
    if (total && options.endPage === 1 && options.startPage === 1) set('endPage', total);
  }, [total]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageCountNote info={info} />
      <div className="field-row">
        <Field label="From page" htmlFor={`${id}-s`}>
          <NumberInput id={`${id}-s`} value={options.startPage} max={total} onChange={(v) => set('startPage', v)} disabled={disabled} />
        </Field>
        <Field label="To page" htmlFor={`${id}-e`}>
          <NumberInput id={`${id}-e`} value={options.endPage} max={total} onChange={(v) => set('endPage', v)} disabled={disabled} />
        </Field>
      </div>
      {total > 0 && total <= 200 && (
        <div className="page-bar" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i + 1 >= s && i + 1 <= e ? 'is-on' : ''} />
          ))}
        </div>
      )}
      {total > 0 && s >= 1 && e >= s && e <= total && (
        <p className="option-summary">The new PDF will contain pages {s}–{e} ({pluralise(e - s + 1, 'page')}).</p>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Organize
function OrganizeOptions({ options, set, info, primaryFile, disabled }) {
  const total = info?.pageCount || 0;
  const parsed = parsePageOrder(options.pageOrder);
  const valid = total > 0 && parsed.order && parsed.order.length === total && new Set(parsed.order).size === total && parsed.order.every((p) => p >= 1 && p <= total);
  const order = valid ? parsed.order : Array.from({ length: total }, (_, i) => i + 1);
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [announce, setAnnounce] = useState('');
  const textId = useId();

  useEffect(() => {
    if (total && !options.pageOrder) set('pageOrder', Array.from({ length: total }, (_, i) => i + 1).join(','));
  }, [total]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next) => set('pageOrder', next.join(','));
  const move = (from, to) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    commit(next);
    setAnnounce(`Page ${p} moved to position ${to + 1}.`);
  };

  if (!info) return <PageCountNote info={info} />;
  if (!total) {
    return (
      <>
        <PageCountNote info={info} />
        <Field label="New page order" htmlFor={textId} hint="Every page exactly once, separated by commas – e.g. 3,1,2.">
          <input id={textId} className="input" value={options.pageOrder} onChange={(e) => set('pageOrder', e.target.value)} disabled={disabled} />
        </Field>
      </>
    );
  }
  const changed = order.some((p, i) => p !== i + 1);
  return (
    <>
      <div className="option-head">
        <PageCountNote info={info} />
        <div className="option-head-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => commit([...order].reverse())} disabled={disabled}>
            <Icon name="refresh" size={15} /> Reverse
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => commit(Array.from({ length: total }, (_, i) => i + 1))} disabled={disabled || !changed}>
            Reset
          </button>
        </div>
      </div>
      <p className="option-hint">Drag pages into place, or use the arrow buttons.</p>
      <ol className="page-grid is-sortable" aria-label="Page order">
        {order.map((p, i) => (
          <li
            key={p}
            className={`page-tile ${drag === i ? 'is-dragging' : ''} ${over === i && drag !== i ? 'is-drop-target' : ''} ${p !== i + 1 ? 'is-moved' : ''}`}
            draggable={!disabled}
            onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
            onDragOver={(e) => { e.preventDefault(); setOver(i); }}
            onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); setOver(null); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
          >
            <PageThumb file={primaryFile} page={p} width={100} />
            <span className="page-tile-label">Page {p}</span>
            <span className="page-tile-pos" aria-hidden="true">{i + 1}</span>
            <span className="page-tile-actions">
              <button type="button" className="icon-btn icon-btn-xs" onClick={() => move(i, i - 1)} disabled={disabled || i === 0} aria-label={`Move page ${p} earlier`}><Icon name="chevron-left" size={14} /></button>
              <button type="button" className="icon-btn icon-btn-xs" onClick={() => move(i, i + 1)} disabled={disabled || i === order.length - 1} aria-label={`Move page ${p} later`}><Icon name="chevron-right" size={14} /></button>
            </span>
          </li>
        ))}
      </ol>
      <p className="option-summary">New order: <span className="mono">{order.join(', ')}</span></p>
      <p className="visually-hidden" aria-live="polite">{announce}</p>
    </>
  );
}

// ------------------------------------------------------------------ Rotate
function RotateOptions({ options, set, disabled }) {
  return (
    <fieldset className="choice-cards" disabled={disabled}>
      <legend className="field-label">Rotate every page clockwise by</legend>
      <div className="choice-grid choice-grid-3">
        {[90, 180, 270].map((deg) => (
          <label key={deg} className={`choice-card ${Number(options.rotation) === deg ? 'is-selected' : ''}`}>
            <input type="radio" name="rotation" value={deg} checked={Number(options.rotation) === deg} onChange={() => set('rotation', deg)} />
            <span className="mini-page" style={{ transform: `rotate(${deg}deg)` }} aria-hidden="true"><span /><span /><span /></span>
            <span className="choice-card-title">{deg}°</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ------------------------------------------------------------------ Delete pages
function DeletePagesOptions({ options, set, info, primaryFile, disabled }) {
  const id = useId();
  const total = info?.pageCount || 0;
  const parsed = useMemo(() => parsePageList(options.pages, total), [options.pages, total]);
  const selected = new Set(parsed.pages || []);
  const toggle = (p) => {
    const next = new Set(selected);
    if (next.has(p)) next.delete(p); else next.add(p);
    set('pages', formatPageList([...next]));
  };
  return (
    <>
      <PageCountNote info={info} />
      <Field label="Pages to delete" htmlFor={id} hint={total ? 'Click pages below or type numbers and ranges, e.g. 2, 4-6.' : 'Numbers and ranges, e.g. 2, 4-6.'} error={options.pages && parsed.error ? parsed.error : ''}>
        <input id={id} className="input" value={options.pages} placeholder="e.g. 2, 4-6" onChange={(e) => set('pages', e.target.value)} disabled={disabled} />
      </Field>
      {total > 0 && (
        <ol className="page-grid" aria-label="Pages – select to delete">
          {Array.from({ length: total }, (_, i) => i + 1).map((p) => (
            <li key={p}>
              <button type="button" className={`page-tile is-toggle ${selected.has(p) ? 'is-marked' : ''}`} aria-pressed={selected.has(p)} onClick={() => toggle(p)} disabled={disabled}>
                <PageThumb file={primaryFile} page={p} width={100} />
                <span className="page-tile-label">Page {p}</span>
                {selected.has(p) && <span className="page-tile-mark" aria-hidden="true"><Icon name="trash" size={16} /></span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      {parsed.pages && <p className="option-summary">{pluralise(parsed.pages.length, 'page')} will be removed{total ? `, ${pluralise(total - parsed.pages.length, 'page')} kept` : ''}.</p>}
    </>
  );
}

// ------------------------------------------------------------------ Add blank pages
function AddBlankOptions({ options, set, info, disabled }) {
  const id = useId();
  return (
    <>
      <PageCountNote info={info} />
      <Segmented
        name="placement"
        label="Where"
        value={options.placement}
        onChange={(v) => set('placement', v)}
        disabled={disabled}
        options={[{ value: 'before', label: 'Before a page' }, { value: 'after', label: 'After a page' }, { value: 'end', label: 'At the end' }]}
      />
      <div className="field-row">
        {options.placement !== 'end' && (
          <Field label="Page number" htmlFor={`${id}-p`}>
            <NumberInput id={`${id}-p`} value={options.position} max={info?.pageCount} onChange={(v) => set('position', v)} disabled={disabled} />
          </Field>
        )}
        <Field label="Blank pages to add" htmlFor={`${id}-c`} hint="1 to 50">
          <NumberInput id={`${id}-c`} value={options.count} max={50} onChange={(v) => set('count', v)} disabled={disabled} />
        </Field>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Compress / Resize
function CompressOptions() {
  return (
    <p className="option-note">
      <Icon name="zap" size={16} /> Uses a balanced, screen-quality profile: images are downsampled and text stays sharp.
      You’ll see the size before and after when it’s done.
    </p>
  );
}

function ResizeOptions({ options, set, disabled }) {
  const modes = [
    { value: 'a4', title: 'A4', text: '210 × 297 mm', shape: 'a4' },
    { value: 'letter', title: 'Letter', text: '8.5 × 11 in', shape: 'letter' },
    { value: 'original', title: 'Original', text: 'Keep each page’s size', shape: 'orig' },
  ];
  return (
    <fieldset className="choice-cards" disabled={disabled}>
      <legend className="field-label">Page size</legend>
      <div className="choice-grid choice-grid-3">
        {modes.map((m) => (
          <label key={m.value} className={`choice-card ${options.resizeMode === m.value ? 'is-selected' : ''}`}>
            <input type="radio" name="resize" value={m.value} checked={options.resizeMode === m.value} onChange={() => set('resizeMode', m.value)} />
            <span className={`paper-shape paper-${m.shape}`} aria-hidden="true" />
            <span className="choice-card-title">{m.title}</span>
            <span className="choice-card-text">{m.text}</span>
          </label>
        ))}
      </div>
      <p className="option-hint">Portrait and landscape pages keep their orientation.</p>
    </fieldset>
  );
}

// ------------------------------------------------------------------ Watermark
function WatermarkOptions({ options, set, disabled }) {
  const id = useId();
  const len = [...String(options.text || '')].length;
  return (
    <>
      <Field label="Watermark text" htmlFor={id} hint={`${len}/200 characters · placed in the centre of every page`} error={len > 200 ? 'Watermark text must be 200 characters or fewer.' : ''}>
        <input id={id} className="input" value={options.text} placeholder="e.g. CONFIDENTIAL" onChange={(e) => set('text', e.target.value)} disabled={disabled} maxLength={400} />
      </Field>
      <div className="preview-sheet" aria-hidden="true">
        <span className="preview-lines"><span /><span /><span /><span /><span /><span /></span>
        <span className="preview-watermark" dir="auto">{options.text?.trim() || 'Your text'}</span>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Page numbers
function PageNumberOptions({ options, set, disabled }) {
  const id = useId();
  return (
    <>
      <fieldset className="choice-cards" disabled={disabled}>
        <legend className="field-label">Position</legend>
        <div className="choice-grid choice-grid-3">
          {[['left', 'Bottom left'], ['center', 'Bottom centre'], ['right', 'Bottom right']].map(([v, label]) => (
            <label key={v} className={`choice-card ${options.position === v ? 'is-selected' : ''}`}>
              <input type="radio" name="pn-position" value={v} checked={options.position === v} onChange={() => set('position', v)} />
              <span className={`mini-page has-number num-${v}`} aria-hidden="true"><span /><span /><span /><b>{options.start || 1}</b></span>
              <span className="choice-card-title">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Start numbering at" htmlFor={id}>
        <NumberInput id={id} value={options.start} onChange={(v) => set('start', v)} disabled={disabled} />
      </Field>
    </>
  );
}

// ------------------------------------------------------------------ Metadata
function MetadataOptions({ options, set, info, disabled }) {
  const id = useId();
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !info?.metadata) return;
    filled.current = true;
    ['title', 'author', 'subject', 'keywords'].forEach((k) => {
      if (!options[k] && info.metadata[k]) set(k, info.metadata[k]);
    });
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  const fields = [['title', 'Title'], ['author', 'Author'], ['subject', 'Subject'], ['keywords', 'Keywords']];
  return (
    <>
      {info?.metadata && Object.values(info.metadata).some(Boolean) && (
        <p className="option-note"><Icon name="info" size={16} /> Current values from the PDF are filled in. Edit any of them.</p>
      )}
      {fields.map(([k, label]) => (
        <Field key={k} label={label} htmlFor={`${id}-${k}`} hint={k === 'keywords' ? 'Separate keywords with commas.' : undefined}>
          <input id={`${id}-${k}`} name={k} className="input" dir="auto" value={options[k]} onChange={(e) => set(k, e.target.value)} disabled={disabled} />
        </Field>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Search
function SearchOptions({ options, set, disabled }) {
  const id = useId();
  return (
    <Field label="Word or phrase" htmlFor={id} hint="Search runs on the text that can be extracted from the PDF.">
      <input id={id} className="input" type="search" value={options.term} maxLength={500} placeholder="e.g. invoice" onChange={(e) => set('term', e.target.value)} disabled={disabled} />
    </Field>
  );
}

// ------------------------------------------------------------------ Passwords
function PasswordInput({ id, value, onChange, show, autoComplete, disabled, describedBy }) {
  return (
    <input id={id} className="input" type={show ? 'text' : 'password'} value={value} autoComplete={autoComplete} maxLength={128} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
  );
}

function ShowToggle({ show, setShow }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" aria-pressed={show} onClick={() => setShow(!show)}>
      <Icon name={show ? 'eye-off' : 'eye'} size={16} /> {show ? 'Hide password' : 'Show password'}
    </button>
  );
}

function ProtectOptions({ options, set, disabled }) {
  const id = useId();
  const [show, setShow] = useState(false);
  const mismatch = options.confirm && options.password !== options.confirm;
  return (
    <>
      <Field label="Password" htmlFor={`${id}-p`} hint="At least 4 characters: letters, digits, spaces and common symbols.">
        <PasswordInput id={`${id}-p`} value={options.password} onChange={(v) => set('password', v)} show={show} autoComplete="new-password" disabled={disabled} />
      </Field>
      <Field label="Confirm password" htmlFor={`${id}-c`} error={mismatch ? 'Passwords do not match.' : ''}>
        <PasswordInput id={`${id}-c`} value={options.confirm} onChange={(v) => set('confirm', v)} show={show} autoComplete="new-password" disabled={disabled} />
      </Field>
      <ShowToggle show={show} setShow={setShow} />
      <p className="option-note is-warn"><Icon name="key" size={16} /> Keep the password safe – it can’t be recovered from the protected file.</p>
    </>
  );
}

function UnlockOptions({ options, set, disabled }) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <>
      <Field label="Current PDF password" htmlFor={id}>
        <PasswordInput id={id} value={options.password} onChange={(v) => set('password', v)} show={show} autoComplete="off" disabled={disabled} />
      </Field>
      <ShowToggle show={show} setShow={setShow} />
      <p className="option-hint">Only unlock files you are allowed to open.</p>
    </>
  );
}

// ------------------------------------------------------------------ Sign
const SIGN_POSITIONS = [
  ['top_left', 'Top left'], ['top_center', 'Top centre'], ['top_right', 'Top right'],
  [null, ''], ['center', 'Centre'], [null, ''],
  ['bottom_left', 'Bottom left'], ['bottom_center', 'Bottom centre'], ['bottom_right', 'Bottom right'],
];

function SignOptions({ options, set, info, files, disabled }) {
  const id = useId();
  const sig = files.signature?.[0];
  const [sigUrl, setSigUrl] = useState(null);
  useEffect(() => {
    if (!sig) { setSigUrl(null); return undefined; }
    const u = URL.createObjectURL(sig);
    setSigUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [sig]);
  const [v, h] = String(options.position).split('_');
  return (
    <>
      <div className="sign-layout">
        <fieldset className="pos-picker" disabled={disabled}>
          <legend className="field-label">Position</legend>
          <div className="pos-grid">
            {SIGN_POSITIONS.map(([value, label], i) => (value ? (
              <label key={value} className={`pos-cell ${options.position === value ? 'is-selected' : ''}`} title={label}>
                <input type="radio" name="sign-pos" value={value} checked={options.position === value} onChange={() => set('position', value)} />
                <span className="visually-hidden">{label}</span>
                <span className="pos-dot" aria-hidden="true" />
              </label>
            ) : <span key={i} className="pos-cell is-empty" aria-hidden="true" />))}
          </div>
        </fieldset>
        <div className={`sign-preview v-${v} h-${h || 'center'}`} aria-hidden="true">
          <span className="preview-lines"><span /><span /><span /><span /></span>
          <span className="sign-preview-sig" style={{ width: `${Math.max(12, Math.min(100, (Number(options.width) || 50) / 2.1))}%` }}>
            {sigUrl ? <img src={sigUrl} alt="" /> : <Icon name="pen" size={18} />}
          </span>
        </div>
      </div>
      <div className="field-row">
        <Field label="Page" htmlFor={`${id}-pg`} hint={info?.pageCount ? `1 to ${info.pageCount}` : undefined}>
          <NumberInput id={`${id}-pg`} value={options.page} max={info?.pageCount} onChange={(val) => set('page', val)} disabled={disabled} />
        </Field>
        <Field label="Signature width (mm)" htmlFor={`${id}-w`} hint="1 to 180 mm">
          <NumberInput id={`${id}-w`} value={options.width} max={180} onChange={(val) => set('width', val)} disabled={disabled} />
        </Field>
      </div>
      <input type="range" className="range" min={10} max={180} step={1} value={Number(options.width) || 50} onChange={(e) => set('width', Number(e.target.value))} aria-label="Signature width in millimetres" disabled={disabled} />
    </>
  );
}

const PANELS = {
  merge: MergeOptions,
  split: SplitOptions,
  organize: OrganizeOptions,
  rotate: RotateOptions,
  deletePages: DeletePagesOptions,
  addBlank: AddBlankOptions,
  compress: CompressOptions,
  resize: ResizeOptions,
  watermark: WatermarkOptions,
  pageNumbers: PageNumberOptions,
  metadata: MetadataOptions,
  search: SearchOptions,
  protect: ProtectOptions,
  unlock: UnlockOptions,
  sign: SignOptions,
};

/** Panels that need a lot of horizontal room (page grids) render full width. */
export const WIDE_PANELS = new Set(['organize', 'deletePages']);

export default function ToolOptions({ tool, ...props }) {
  const Panel = PANELS[tool.options];
  return Panel ? <Panel tool={tool} {...props} /> : null;
}
