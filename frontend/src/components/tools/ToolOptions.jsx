/* eslint-disable react-refresh/only-export-components */
/*
 * Tool-specific settings panels. Every control maps to a field the backend
 * actually accepts (see config/tools.js); nothing here is decorative.
 *
 * RTL note: signature and page-number positions describe physical places on the
 * PDF page, so those pickers are pinned to dir="ltr" (left stays left in Arabic).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { Field, Segmented } from '../common/ui';
import PageThumb from './PageThumb';
import useObjectUrl from '../../hooks/useObjectUrl';
import { formatPageList, parsePageList, parsePageOrder } from '../../utils/pages';
import { formatNumber } from '../../utils/format';
import { LANGUAGES, useI18n, useT } from '../../i18n';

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
  const t = useT();
  if (!info) return <p className="option-note"><Icon name="file-text" size={16} /> {t('opt.reading')}</p>;
  if (info.encrypted) return <p className="option-note is-warn"><Icon name="lock" size={16} /> {t('opt.encrypted')}</p>;
  if (!info.pageCount) return <p className="option-note is-warn"><Icon name="alert-triangle" size={16} /> {t('opt.unreadable')}</p>;
  return <p className="option-note"><Icon name="file-text" size={16} /> {t('opt.hasPages')} <strong>{t('count.pages', { count: info.pageCount })}</strong></p>;
}

// ------------------------------------------------------------------ Merge
function MergeOptions({ files }) {
  const t = useT();
  return (
    <p className="option-note">
      <Icon name="layers" size={16} /> {files.files?.length >= 2 ? t('opt.merge.order', { count: files.files.length }) : t('opt.merge.addTwo')}
    </p>
  );
}

// ------------------------------------------------------------------ Split
function SplitOptions({ options, set, info, disabled }) {
  const t = useT();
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
        <Field label={t('opt.split.from')} htmlFor={`${id}-s`}>
          <NumberInput id={`${id}-s`} value={options.startPage} max={total} onChange={(v) => set('startPage', v)} disabled={disabled} />
        </Field>
        <Field label={t('opt.split.to')} htmlFor={`${id}-e`}>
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
        <p className="option-summary">{t('opt.split.summary', { from: formatNumber(s), to: formatNumber(e), pages: t('count.pages', { count: e - s + 1 }) })}</p>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Organize
function OrganizeOptions({ options, set, info, primaryFile, disabled }) {
  const t = useT();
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
    setAnnounce(t('opt.organize.moved', { page: p, pos: to + 1 }));
  };

  if (!info) return <PageCountNote info={info} />;
  if (!total) {
    return (
      <>
        <PageCountNote info={info} />
        <Field label={t('opt.organize.orderLabel')} htmlFor={textId} hint={t('opt.organize.orderHint')}>
          <input id={textId} className="input" dir="ltr" value={options.pageOrder} onChange={(e) => set('pageOrder', e.target.value)} disabled={disabled} />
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
            <Icon name="refresh" size={15} /> {t('opt.organize.reverse')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => commit(Array.from({ length: total }, (_, i) => i + 1))} disabled={disabled || !changed}>
            {t('opt.organize.reset')}
          </button>
        </div>
      </div>
      <p className="option-hint">{t('opt.organize.hint')}</p>
      <ol className="page-grid is-sortable" aria-label={t('opt.organize.gridLabel')}>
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
            <span className="page-tile-label">{t('common.pageN', { n: p })}</span>
            <span className="page-tile-pos" aria-hidden="true">{formatNumber(i + 1)}</span>
            <span className="page-tile-actions">
              <button type="button" className="icon-btn icon-btn-xs" onClick={() => move(i, i - 1)} disabled={disabled || i === 0} aria-label={t('opt.organize.earlier', { page: p })}><Icon name="chevron-left" size={14} /></button>
              <button type="button" className="icon-btn icon-btn-xs" onClick={() => move(i, i + 1)} disabled={disabled || i === order.length - 1} aria-label={t('opt.organize.later', { page: p })}><Icon name="chevron-right" size={14} /></button>
            </span>
          </li>
        ))}
      </ol>
      <p className="option-summary">{t('opt.organize.newOrder')} <span className="mono" dir="ltr">{order.join(', ')}</span></p>
      <p className="visually-hidden" aria-live="polite">{announce}</p>
    </>
  );
}

// ------------------------------------------------------------------ Rotate
function RotateOptions({ options, set, disabled }) {
  const t = useT();
  return (
    <fieldset className="choice-cards" disabled={disabled}>
      <legend className="field-label">{t('opt.rotate.legend')}</legend>
      <div className="choice-grid choice-grid-3">
        {[90, 180, 270].map((deg) => (
          <label key={deg} className={`choice-card ${Number(options.rotation) === deg ? 'is-selected' : ''}`}>
            <input type="radio" name="rotation" value={deg} checked={Number(options.rotation) === deg} onChange={() => set('rotation', deg)} />
            <span className="mini-page" style={{ transform: `rotate(${deg}deg)` }} aria-hidden="true"><span /><span /><span /></span>
            <span className="choice-card-title">{formatNumber(deg)}°</span>
          </label>
        ))}
      </div>
      <p className="option-hint">{t('opt.rotate.hint')}</p>
    </fieldset>
  );
}

// ------------------------------------------------------------------ Delete pages
function DeletePagesOptions({ options, set, info, primaryFile, disabled }) {
  const { t, tm } = useI18n();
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
      <Field label={t('opt.delete.label')} htmlFor={id} hint={total ? t('opt.delete.hintGrid') : t('opt.delete.hint')} error={options.pages && parsed.error ? tm(parsed.error) : ''}>
        <input id={id} className="input" dir="ltr" value={options.pages} placeholder={t('opt.delete.placeholder')} onChange={(e) => set('pages', e.target.value)} disabled={disabled} />
      </Field>
      {total > 0 && (
        <ol className="page-grid" aria-label={t('opt.delete.gridLabel')}>
          {Array.from({ length: total }, (_, i) => i + 1).map((p) => (
            <li key={p}>
              <button type="button" className={`page-tile is-toggle ${selected.has(p) ? 'is-marked' : ''}`} aria-pressed={selected.has(p)} onClick={() => toggle(p)} disabled={disabled}>
                <PageThumb file={primaryFile} page={p} width={100} />
                <span className="page-tile-label">{t('common.pageN', { n: p })}</span>
                {selected.has(p) && <span className="page-tile-mark" aria-hidden="true"><Icon name="trash" size={16} /></span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      {parsed.pages && (
        <p className="option-summary">
          {total
            ? t('opt.delete.summaryKept', { removed: t('count.pages', { count: parsed.pages.length }), kept: t('count.pages', { count: Math.max(0, total - parsed.pages.length) }) })
            : t('opt.delete.summary', { removed: t('count.pages', { count: parsed.pages.length }) })}
        </p>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Add blank pages
function AddBlankOptions({ options, set, info, disabled }) {
  const t = useT();
  const id = useId();
  return (
    <>
      <PageCountNote info={info} />
      <Segmented
        name="placement"
        label={t('opt.blank.where')}
        value={options.placement}
        onChange={(v) => set('placement', v)}
        disabled={disabled}
        options={[{ value: 'before', label: t('opt.blank.before') }, { value: 'after', label: t('opt.blank.after') }, { value: 'end', label: t('opt.blank.end') }]}
      />
      <div className="field-row">
        {options.placement !== 'end' && (
          <Field label={t('opt.blank.page')} htmlFor={`${id}-p`}>
            <NumberInput id={`${id}-p`} value={options.position} max={info?.pageCount} onChange={(v) => set('position', v)} disabled={disabled} />
          </Field>
        )}
        <Field label={t('opt.blank.count')} htmlFor={`${id}-c`} hint={t('opt.range', { min: 1, max: 50 })}>
          <NumberInput id={`${id}-c`} value={options.count} max={50} onChange={(v) => set('count', v)} disabled={disabled} />
        </Field>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Compress / Resize
function CompressOptions() {
  const t = useT();
  return (
    <p className="option-note">
      <Icon name="zap" size={16} /> {t('opt.compress.note')}
    </p>
  );
}

function ResizeOptions({ options, set, disabled }) {
  const t = useT();
  const modes = [
    { value: 'a4', title: 'A4', text: t('opt.resize.a4'), shape: 'a4' },
    { value: 'letter', title: t('opt.resize.letter'), text: t('opt.resize.letterSize'), shape: 'letter' },
    { value: 'original', title: t('opt.resize.original'), text: t('opt.resize.originalText'), shape: 'orig' },
  ];
  return (
    <fieldset className="choice-cards" disabled={disabled}>
      <legend className="field-label">{t('opt.resize.legend')}</legend>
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
      <p className="option-hint">{t('opt.resize.hint')}</p>
    </fieldset>
  );
}

// ------------------------------------------------------------------ Watermark
const WATERMARK_PAGE_BATCH = 48;

function WatermarkOptions({ options, set, info, disabled }) {
  const t = useT();
  const id = useId();
  const len = [...String(options.text || '')].length;
  const total = info?.pageCount || 0;
  const [groupIndex, setGroupIndex] = useState(0);
  const [pageNumber, setPageNumber] = useState('');

  const selected = useMemo(() => {
    const parsed = parsePageList(options.pages || '', total);
    return new Set(parsed.pages || []);
  }, [options.pages, total]);

  const lastGroup = Math.max(0, Math.ceil(total / WATERMARK_PAGE_BATCH) - 1);
  const currentGroup = Math.min(groupIndex, lastGroup);
  const firstPage = currentGroup * WATERMARK_PAGE_BATCH + 1;
  const visibleCount = Math.max(0, Math.min(WATERMARK_PAGE_BATCH, total - firstPage + 1));
  const visiblePages = Array.from({ length: visibleCount }, (_, i) => firstPage + i);

  const saveSelection = (pages) => {
    set('pages', formatPageList([...pages].sort((a, b) => a - b)));
  };

  const togglePage = (page) => {
    const next = new Set(selected);
    if (next.has(page)) next.delete(page);
    else next.add(page);
    saveSelection(next);
  };

  const number = Number(pageNumber);
  const canSelect = pageNumber !== '' && Number.isInteger(number) && number >= 1 && number <= total;

  const selectByNumber = () => {
    if (!canSelect) return;
    const next = new Set(selected);
    next.add(number);
    saveSelection(next);
    setGroupIndex(Math.floor((number - 1) / WATERMARK_PAGE_BATCH));
    setPageNumber('');
  };

  return (
    <>
      <PageCountNote info={info} />
      <Segmented
        name="watermark-pages"
        label={t('opt.watermark.pageSelection')}
        value={options.pageMode || 'all'}
        onChange={(value) => set('pageMode', value)}
        disabled={disabled}
        options={[
          { value: 'all', label: t('opt.watermark.allPages') },
          { value: 'specific', label: t('opt.watermark.specificPages') },
        ]}
      />

      {options.pageMode === 'specific' && total > 0 && (
        <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <legend className="field-label" style={{ marginBlock: 12 }}>
            {t('opt.watermark.choosePages')}
          </legend>
          <p className="option-note" aria-live="polite" style={{ marginBlock: 8 }}>
            {t('opt.watermark.selectedCount', { count: selected.size })}
          </p>

          <div
            dir="ltr"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))',
              gap: 8,
              marginBlock: 12,
            }}
          >
            {visiblePages.map((page) => (
              <button
                key={page}
                type="button"
                className={`btn btn-sm ${selected.has(page) ? 'btn-primary' : 'btn-ghost'}`}
                style={{
                  width: '100%',
                  minWidth: 0,
                  minHeight: 44,
                  borderRadius: 9,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  backgroundColor: selected.has(page) ? undefined : 'var(--surface-2, #f3f4f8)',
                  border: selected.has(page)
                    ? '1px solid transparent'
                    : '1px solid var(--border, #dfe2eb)',
                }}
                aria-label={t('common.pageN', { n: page })}
                aria-pressed={selected.has(page)}
                onClick={() => togglePage(page)}
                disabled={disabled}
              >
                {selected.has(page) && <Icon name="check" size={14} />}
                {formatNumber(page)}
              </button>
            ))}
          </div>

          <p className="option-hint">{t('opt.watermark.selectHint')}</p>

          {total > WATERMARK_PAGE_BATCH && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBlock: 12 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setGroupIndex(currentGroup - 1)}
                disabled={disabled || currentGroup === 0}
              >
                {t('opt.watermark.previousPages')}
              </button>
              <span className="option-note" dir="ltr" style={{ margin: 0 }}>
                {formatNumber(firstPage)}–{formatNumber(firstPage + visibleCount - 1)} / {formatNumber(total)}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setGroupIndex(currentGroup + 1)}
                disabled={disabled || currentGroup >= lastGroup}
              >
                {t('opt.watermark.nextPages')}
              </button>
            </div>
          )}

          <div style={{ marginBlock: 16 }}>
            <Field label={t('opt.watermark.jumpToPage')} htmlFor={`${id}-page`}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  alignItems: 'stretch',
                  gap: 10,
                  width: '100%',
                }}
              >
                <NumberInput
                  id={`${id}-page`}
                  value={pageNumber}
                  onChange={setPageNumber}
                  min={1}
                  max={total}
                  disabled={disabled}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{
                    width: 'auto',
                    minHeight: 44,
                    paddingInline: 16,
                    whiteSpace: 'nowrap',
                    alignSelf: 'stretch',
                  }}
                  onClick={selectByNumber}
                  disabled={disabled || !canSelect}
                >
                  {t('opt.watermark.goToPage')}
                </button>
              </div>
            </Field>
          </div>

          {selected.size === 0 && (
            <p className="option-note is-warn">{t('opt.watermark.selectOnePage')}</p>
          )}
        </fieldset>
      )}

      <Field
        label={t('opt.watermark.label')}
        htmlFor={id}
        hint={t('opt.watermark.hint', { len: formatNumber(len), max: formatNumber(200) })}
        error={len > 200 ? t('opt.watermark.tooLong') : ''}
      >
        <input
          id={id}
          className="input"
          dir="auto"
          value={options.text}
          placeholder={t('opt.watermark.placeholder')}
          onChange={(e) => set('text', e.target.value)}
          disabled={disabled}
          maxLength={400}
        />
      </Field>
      <div className="preview-sheet" aria-hidden="true">
        <span className="preview-lines"><span /><span /><span /><span /><span /><span /></span>
        <span className="preview-watermark" dir="auto">
          {options.text?.trim() || t('opt.watermark.preview')}
        </span>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Page numbers
// Same label templates as backend/api/page_numbers.php (T5-14). Digits stay Western in every
// language, like the rest of the interface (ar-u-nu-latn).
const PAGE_LABELS = {
  en: { page: 'Page {n}', page_of: 'Page {n} of {total}' },
  ar: { page: 'صفحة {n}', page_of: 'صفحة {n} من {total}' },
  fr: { page: 'Page {n}', page_of: 'Page {n} sur {total}' },
  es: { page: 'Página {n}', page_of: 'Página {n} de {total}' },
};
export function pageNumberLabel(format, language, n, total) {
  if (format === 'number') return String(n);
  if (format === 'fraction') return `${n} / ${total}`;
  const tpl = (PAGE_LABELS[language] || PAGE_LABELS.en)[format] || PAGE_LABELS.en.page;
  return tpl.replace('{n}', String(n)).replace('{total}', String(total));
}

function PageNumberOptions({ options, set, disabled, info }) {
  const { t, lang } = useI18n();
  const id = useId();
  const labelLang = options.language || lang;
  useEffect(() => { if (!options.language) set('language', lang); }, [options.language, lang, set]);
  const start = Number(options.start) || 1;
  const total = start + Math.max(1, Number(info?.pageCount) || 10) - 1;
  return (
    <>
      <div className="form-grid">
        <Field label={t('opt.pageNumbers.format')} htmlFor={`${id}-fmt`}>
          <select id={`${id}-fmt`} className="select" value={options.format || 'page'} onChange={(e) => set('format', e.target.value)} disabled={disabled} data-testid="pn-format">
            {['page', 'page_of', 'number', 'fraction'].map((f) => (
              <option key={f} value={f}>{pageNumberLabel(f, labelLang, start, total)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('opt.pageNumbers.language')} htmlFor={`${id}-lang`}>
          <select id={`${id}-lang`} className="select" value={labelLang} onChange={(e) => set('language', e.target.value)} disabled={disabled || options.format === 'number' || options.format === 'fraction'} data-testid="pn-language">
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </Field>
      </div>
      <fieldset className="choice-cards" disabled={disabled}>
        <legend className="field-label">{t('opt.position')}</legend>
        <div className="choice-grid choice-grid-3" dir="ltr">
          {['left', 'center', 'right'].map((v) => (
            <label key={v} className={`choice-card ${options.position === v ? 'is-selected' : ''}`}>
              <input type="radio" name="pn-position" value={v} checked={options.position === v} onChange={() => set('position', v)} />
              <span className={`mini-page has-number num-${v}`} aria-hidden="true"><span /><span /><span /><b dir="auto">{pageNumberLabel(options.format || 'page', labelLang, start, total)}</b></span>
              <span className="choice-card-title" dir="auto">{t(`opt.pos.bottom_${v}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t('opt.pageNumbers.start')} htmlFor={id}>
        <NumberInput id={id} value={options.start} onChange={(v) => set('start', v)} disabled={disabled} />
      </Field>
    </>
  );
}

// ------------------------------------------------------------------ Metadata
function MetadataOptions({ options, set, info, disabled }) {
  const t = useT();
  const id = useId();
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !info?.metadata) return;
    filled.current = true;
    ['title', 'author', 'subject', 'keywords'].forEach((k) => {
      if (!options[k] && info.metadata[k]) set(k, info.metadata[k]);
    });
  }, [info]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {info?.metadata && Object.values(info.metadata).some(Boolean) && (
        <p className="option-note"><Icon name="info" size={16} /> {t('opt.meta.prefilled')}</p>
      )}
      {['title', 'author', 'subject', 'keywords'].map((k) => (
        <Field key={k} label={t(`opt.meta.${k}`)} htmlFor={`${id}-${k}`} hint={k === 'keywords' ? t('opt.meta.keywordsHint') : undefined}>
          <input id={`${id}-${k}`} name={k} className="input" dir="auto" value={options[k]} onChange={(e) => set(k, e.target.value)} disabled={disabled} />
        </Field>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Search
function SearchOptions({ options, set, disabled }) {
  const t = useT();
  const id = useId();
  return (
    <Field label={t('opt.search.label')} htmlFor={id} hint={t('opt.search.hint')}>
      <input id={id} className="input" type="search" dir="auto" value={options.term} maxLength={500} placeholder={t('opt.search.placeholder')} onChange={(e) => set('term', e.target.value)} disabled={disabled} />
    </Field>
  );
}

// ------------------------------------------------------------------ Passwords
function PasswordInput({ id, value, onChange, show, autoComplete, disabled, describedBy }) {
  return (
    <input id={id} className="input" type={show ? 'text' : 'password'} dir="ltr" value={value} autoComplete={autoComplete} maxLength={128} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)} />
  );
}

function ShowToggle({ show, setShow }) {
  const t = useT();
  return (
    <button type="button" className="btn btn-ghost btn-sm" aria-pressed={show} onClick={() => setShow(!show)}>
      <Icon name={show ? 'eye-off' : 'eye'} size={16} /> {show ? t('auth.hidePassword') : t('auth.showPassword')}
    </button>
  );
}

function ProtectOptions({ options, set, disabled }) {
  const t = useT();
  const id = useId();
  const [show, setShow] = useState(false);
  const mismatch = options.confirm && options.password !== options.confirm;
  return (
    <>
      <Field label={t('opt.protect.password')} htmlFor={`${id}-p`} hint={t('opt.protect.hint')}>
        <PasswordInput id={`${id}-p`} value={options.password} onChange={(v) => set('password', v)} show={show} autoComplete="new-password" disabled={disabled} />
      </Field>
      <Field label={t('opt.protect.confirm')} htmlFor={`${id}-c`} error={mismatch ? t('auth.mismatch') : ''}>
        <PasswordInput id={`${id}-c`} value={options.confirm} onChange={(v) => set('confirm', v)} show={show} autoComplete="new-password" disabled={disabled} />
      </Field>
      <ShowToggle show={show} setShow={setShow} />
      <p className="option-note is-warn"><Icon name="key" size={16} /> {t('opt.protect.warn')}</p>
    </>
  );
}

function UnlockOptions({ options, set, disabled }) {
  const t = useT();
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <>
      <Field label={t('opt.unlock.password')} htmlFor={id}>
        <PasswordInput id={id} value={options.password} onChange={(v) => set('password', v)} show={show} autoComplete="off" disabled={disabled} />
      </Field>
      <ShowToggle show={show} setShow={setShow} />
      <p className="option-hint">{t('opt.unlock.hint')}</p>
    </>
  );
}

// ------------------------------------------------------------------ Sign
const SIGN_POSITIONS = ['top_left', 'top_center', 'top_right', null, 'center', null, 'bottom_left', 'bottom_center', 'bottom_right'];

function SignOptions({ options, set, info, files, disabled }) {
  const t = useT();
  const id = useId();
  const sig = files.signature?.[0];
  const sigUrl = useObjectUrl(sig);
  const [v, h] = String(options.position).split('_');
  return (
    <>
      <div className="sign-layout">
        <fieldset className="pos-picker" disabled={disabled}>
          <legend className="field-label">{t('opt.position')}</legend>
          <div className="pos-grid" dir="ltr">
            {SIGN_POSITIONS.map((value, i) => (value ? (
              <label key={value} className={`pos-cell ${options.position === value ? 'is-selected' : ''}`} title={t(`opt.pos.${value}`)}>
                <input type="radio" name="sign-pos" value={value} checked={options.position === value} onChange={() => set('position', value)} />
                <span className="visually-hidden">{t(`opt.pos.${value}`)}</span>
                <span className="pos-dot" aria-hidden="true" />
              </label>
            ) : <span key={i} className="pos-cell is-empty" aria-hidden="true" />))}
          </div>
        </fieldset>
        <div className={`sign-preview v-${v} h-${h || 'center'}`} dir="ltr" aria-hidden="true">
          <span className="preview-lines"><span /><span /><span /><span /></span>
          <span className="sign-preview-sig" style={{ width: `${Math.max(12, Math.min(100, (Number(options.width) || 50) / 2.1))}%` }}>
            {sigUrl ? <img src={sigUrl} alt="" /> : <Icon name="pen" size={18} />}
          </span>
        </div>
      </div>
      <div className="field-row">
        <Field label={t('opt.sign.page')} htmlFor={`${id}-pg`} hint={info?.pageCount ? t('opt.range', { min: 1, max: info.pageCount }) : undefined}>
          <NumberInput id={`${id}-pg`} value={options.page} max={info?.pageCount} onChange={(val) => set('page', val)} disabled={disabled} />
        </Field>
        <Field label={t('opt.sign.width')} htmlFor={`${id}-w`} hint={t('opt.sign.widthHint')}>
          <NumberInput id={`${id}-w`} value={options.width} max={180} onChange={(val) => set('width', val)} disabled={disabled} />
        </Field>
      </div>
      <input type="range" className="range" min={10} max={180} step={1} value={Number(options.width) || 50} onChange={(e) => set('width', Number(e.target.value))} aria-label={t('opt.sign.widthSlider')} disabled={disabled} />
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
