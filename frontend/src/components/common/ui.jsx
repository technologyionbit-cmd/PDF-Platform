/* eslint-disable react-refresh/only-export-components */
/* Small shared UI building blocks. Styles: styles/components.css */
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '../../lib/router';
import Icon from './Icon';
import SpotArt from '../illustrations/SpotArt';

const ALERT_ICON = { success: 'check-circle', error: 'alert-circle', warning: 'alert-triangle', info: 'info' };

/** Inline status message. role=alert for errors, role=status otherwise. */
export function Alert({ tone = 'info', title, children, onClose, className = '', action }) {
  return (
    <div className={`alert alert-${tone} ${className}`.trim()} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={ALERT_ICON[tone]} size={20} className="alert-icon" />
      <div className="alert-body">
        {title && <strong className="alert-title">{title}</strong>}
        {children && <div className="alert-text">{children}</div>}
        {action}
      </div>
      {onClose && (
        <button type="button" className="icon-btn icon-btn-sm alert-close" onClick={onClose} aria-label="Dismiss message">
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}

export function Spinner({ size = 20, label }) {
  return (
    <span className="spinner" style={{ width: size, height: size }} role={label ? 'status' : undefined} aria-label={label}>
      <span className="visually-hidden">{label}</span>
    </span>
  );
}

export function PageLoader({ label = 'Loading…' }) {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <Spinner size={28} />
      <span>{label}</span>
    </div>
  );
}

/** Breadcrumb trail: items = [{ label, to }] (last item is the current page). */
export function Breadcrumbs({ items }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={item.label}>
              {last || !item.to ? (
                <span aria-current={last ? 'page' : undefined}>{item.label}</span>
              ) : (
                <Link to={item.to}>{item.label}</Link>
              )}
              {!last && <Icon name="chevron-right" size={14} className="breadcrumbs-sep" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function EmptyState({ art = 'files', title, children, action }) {
  return (
    <div className="empty-state">
      <SpotArt name={art} size={132} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

/** Previous / next pagination with "Page x of y". */
export function Pagination({ page, totalPages, total, noun = 'items', onChange, disabled }) {
  if (!totalPages || totalPages <= 1) {
    return total !== undefined ? <p className="pagination-summary">{total} {noun}</p> : null;
  }
  return (
    <nav className="pagination" aria-label={`${noun} pages`}>
      <p className="pagination-summary">Page {page} of {totalPages}{total !== undefined ? ` · ${total} ${noun}` : ''}</p>
      <div className="pagination-buttons">
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>
          <Icon name="chevron-left" size={16} /> Previous
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || page >= totalPages} onClick={() => onChange(page + 1)}>
          Next <Icon name="chevron-right" size={16} />
        </button>
      </div>
    </nav>
  );
}

/**
 * Accessible modal dialog (portal, focus trap, Escape to close, focus restored on close).
 */
export function Modal({ open, title, onClose, children, footer, size = 'md', labelledBy }) {
  const ref = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const node = ref.current;
    const focusables = () => [...node.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')];
    (focusables()[0] || node).focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current?.();
      } else if (e.key === 'Tab') {
        const items = focusables();
        if (!items.length) return;
        const first = items[0]; const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    node.addEventListener('keydown', onKey);
    document.body.classList.add('has-modal');
    return () => {
      node.removeEventListener('keydown', onKey);
      document.body.classList.remove('has-modal');
      if (previous && previous.focus) previous.focus();
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={ref} className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy || titleId} tabIndex={-1}>
        <div className="modal-header">
          <h2 id={titleId} className="modal-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Confirmation dialog for destructive actions (replaces window.confirm). */
export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirm', tone = 'danger', busy, onConfirm, onCancel }) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={busy ? undefined : onCancel}
      size="sm"
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy && <Spinner size={16} />} {confirmLabel}
          </button>
        </>
      )}
    >
      {children}
    </Modal>
  );
}

/** Labelled form field wrapper. */
export function Field({ label, htmlFor, hint, error, children, className = '' }) {
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className}`.trim()}>
      {label && <label className="field-label" htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint && !error && <p className="field-hint" id={htmlFor ? `${htmlFor}-hint` : undefined}>{hint}</p>}
      {error && <p className="field-error" id={htmlFor ? `${htmlFor}-error` : undefined}>{error}</p>}
    </div>
  );
}

/** Segmented single-choice control (radio group). */
export function Segmented({ name, value, onChange, options, label, disabled }) {
  return (
    <fieldset className="segmented" disabled={disabled}>
      {label && <legend className="field-label">{label}</legend>}
      <div className="segmented-track">
        {options.map((o) => (
          <label key={o.value} className={`segmented-option ${String(value) === String(o.value) ? 'is-selected' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={String(value) === String(o.value)} onChange={() => onChange(o.value)} />
            {o.icon && <Icon name={o.icon} size={16} />}
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function StatusBadge({ status }) {
  const tone = { completed: 'success', failed: 'error', processing: 'info', pending: 'neutral' }[status] || 'neutral';
  return <span className={`badge badge-${tone}`}>{status || 'unknown'}</span>;
}
