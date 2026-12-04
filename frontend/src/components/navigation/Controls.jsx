/* eslint-disable react-refresh/only-export-components */
/* Theme switcher and language selector. */
import { useCallback, useId, useRef, useState } from 'react';
import Icon from '../common/Icon';
import { useTheme } from '../../context/ThemeContext';
import useDismiss from '../../hooks/useDismiss';
import { LANGUAGES, useI18n } from '../../i18n';
import { Alert } from '../common/ui';

export const THEME_OPTIONS = [
  { value: 'light', icon: 'sun' },
  { value: 'dark', icon: 'moon' },
  { value: 'system', icon: 'monitor' },
];

/** Header theme menu: Light / Dark / System. */
export function ThemeMenu() {
  const { t } = useI18n();
  const { preference, resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const button = useRef(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, open, close, button);
  const current = THEME_OPTIONS.find((o) => o.value === preference) || THEME_OPTIONS[0];
  const label = t('theme.current', { theme: t(`theme.${current.value}`) });
  return (
    <div className="popover-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
        data-testid="theme-toggle"
      >
        <Icon name={resolved === 'dark' ? 'moon' : 'sun'} size={19} />
      </button>
      {open && (
        <div className="popover popover-end" id={id} role="group" aria-label={t('theme.choose')}>
          {THEME_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              className={`popover-item ${preference === o.value ? 'is-selected' : ''}`}
              aria-pressed={preference === o.value}
              data-value={o.value}
              onClick={() => { setPreference(o.value); setOpen(false); button.current?.focus(); }}
            >
              <Icon name={o.icon} size={17} /> <span>{t(`theme.${o.value}`)}</span>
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
  const { t } = useI18n();
  const { preference, setPreference } = useTheme();
  return (
    <fieldset className="segmented">
      <legend className="field-label">{t('theme.label')}</legend>
      <div className="segmented-track">
        {THEME_OPTIONS.map((o) => (
          <label key={o.value} className={`segmented-option ${preference === o.value ? 'is-selected' : ''}`}>
            <input type="radio" name={name} value={o.value} checked={preference === o.value} onChange={() => setPreference(o.value)} />
            <Icon name={o.icon} size={16} />
            <span>{t(`theme.${o.value}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Header language menu (globe + code). Each language is named in its own language. */
export function LanguageMenu() {
  const { t, lang, requested, setLanguage, loading } = useI18n();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const button = useRef(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, open, close, button);
  const current = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];
  return (
    <div className="popover-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="lang-btn"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t('lang.current', { language: current.label })}
        title={t('lang.label')}
        onClick={() => setOpen((v) => !v)}
        data-testid="lang-toggle"
      >
        <Icon name="globe" size={17} />
        <span lang={current.code}>{current.code.toUpperCase()}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open && (
        <div className="popover popover-end" id={id} role="group" aria-label={t('lang.choose')}>
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              lang={l.code}
              dir={l.dir}
              className={`popover-item ${requested === l.code ? 'is-selected' : ''}`}
              aria-pressed={requested === l.code}
              data-lang={l.code}
              onClick={() => { setLanguage(l.code); setOpen(false); button.current?.focus(); }}
            >
              <span className="lang-code" aria-hidden="true">{l.code.toUpperCase()}</span>
              <span>{l.label}</span>
              {requested === l.code && (loading && lang !== l.code ? <span className="spinner popover-check" style={{ width: 14, height: 14 }} /> : <Icon name="check" size={16} className="popover-check" />)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Shown when a logged-in user's language choice could not be saved to the account. The
 * interface already uses the new language on this device; nothing claims it was saved.
 * A fast failure can arrive while the chosen language is still loading: wait for it, so the
 * notice never appears in the previous language (unless that language failed to load).
 */
export function LanguageSaveNotice() {
  const { t, lang, requested, failed, saveState, retrySave, dismissSave } = useI18n();
  if (saveState !== 'failed') return null;
  if (lang !== requested && !failed) return null;
  return (
    <div className="container lang-save-notice" data-testid="lang-save-failed">
      <Alert
        tone="warning"
        onClose={dismissSave}
        action={<button type="button" className="btn btn-secondary btn-sm" onClick={retrySave}>{t('error.retry')}</button>}
      >
        {t('lang.saveFailed')}
      </Alert>
    </div>
  );
}

/** Full-width language select (mobile menu, account settings). */
export function LanguageSelect() {
  const { t, requested, setLanguage } = useI18n();
  const id = useId();
  return (
    <div className="lang-select">
      <label htmlFor={id} className="visually-hidden">{t('lang.label')}</label>
      <Icon name="globe" size={17} className="lang-select-icon" />
      <select id={id} value={requested} onChange={(e) => setLanguage(e.target.value)} data-testid="lang-select">
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>{l.label}</option>
        ))}
      </select>
      <Icon name="chevron-down" size={14} className="lang-select-caret" />
    </div>
  );
}
