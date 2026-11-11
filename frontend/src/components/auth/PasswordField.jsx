import { useState } from 'react';
import Icon from '../common/Icon';
import { useT } from '../../i18n';

/** Password input with a show/hide toggle. */
export default function PasswordField({ id, label, value, onChange, autoComplete, minLength, maxLength, hint, labelAction, required = true }) {
  const t = useT();
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <div className="field-label-row">
        <label className="field-label" htmlFor={id}>{label}</label>
        {labelAction}
      </div>
      <div className="input-affix">
        <input
          className="input"
          id={id}
          type={show ? 'text' : 'password'}
          dir="ltr"
          autoComplete={autoComplete}
          value={value}
          minLength={minLength}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          required={required}
        />
        <button type="button" className="input-affix-btn" onClick={() => setShow((v) => !v)} aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')} aria-pressed={show}>
          <Icon name={show ? 'eye-off' : 'eye'} size={18} />
        </button>
      </div>
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
