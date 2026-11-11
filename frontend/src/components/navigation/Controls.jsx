/* eslint-disable react-refresh/only-export-components */
/* Theme switcher and language selector (placeholder until the multilingual phase). */
import { useCallback, useId, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { useTheme } from '../../context/ThemeContext';
import useDismiss from '../../hooks/useDismiss';

export const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'System', icon: 'monitor' },
];

/** Header theme menu: Light / Dark / System. */
export function ThemeMenu() {
  const { preference, resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const button = useRef(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, open, close, button);
  const current = THEME_OPTIONS.find((o) => o.value === preference) || THEME_OPTIONS[0];
  return (
    <div className="popover-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Theme: ${current.label}`}
        title={`Theme: ${current.label}`}
        onClick={() => setOpen((v) => !v)}
        data-testid="theme-toggle"
      >
        <Icon name={resolved === 'dark' ? 'moon' : 'sun'} size={19} />
      </button>
      {open && (
        <div className="popover popover-end" id={id} role="group" aria-label="Choose theme">
          {THEME_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              className={`popover-item ${preference === o.value ? 'is-selected' : ''}`}
              aria-pressed={preference === o.value}
              onClick={() => { setPreference(o.value); setOpen(false); button.current?.focus(); }}
            >
              <Icon name={o.icon} size={17} /> <span>{o.label}</span>
              {preference === o.value && <Icon name="check" size={16} className="popover-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Inline theme control for the mobile menu and account settings. */
export function ThemeSegmented({ name = 'theme' }) {
  const { preference, setPreference } = useTheme();
  return (
    <fieldset className="segmented">
      <legend className="field-label">Theme</legend>
      <div className="segmented-track">
        {THEME_OPTIONS.map((o) => (
          <label key={o.value} className={`segmented-option ${preference === o.value ? 'is-selected' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={preference === o.value} onChange={() => setPreference(o.value)} />
            <Icon name={o.icon} size={16} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export const LANGUAGES = [
  { code: 'en', label: 'English', available: true },
  { code: 'ar', label: 'العربية', available: false },
  { code: 'fr', label: 'Français', available: false },
  { code: 'es', label: 'Español', available: false },
];

/**
 * Language selector placeholder. Only English exists today; the other languages
 * are listed as "coming soon" and cannot be selected yet (Task 3).
 */
export function LanguageSelect({ compact = false }) {
  const id = useId();
  return (
    <div className={`lang-select ${compact ? 'is-compact' : ''}`}>
      <label htmlFor={id} className="visually-hidden">Language</label>
      <Icon name="globe" size={17} className="lang-select-icon" />
      <select id={id} value="en" onChange={() => {}} title="Language (more languages coming soon)">
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} disabled={!l.available} lang={l.code}>
            {compact ? l.code.toUpperCase() : `${l.label}${l.available ? '' : ' – coming soon'}`}
          </option>
        ))}
      </select>
      <Icon name="chevron-down" size={14} className="lang-select-caret" />
    </div>
  );
}
