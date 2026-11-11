import { useState } from 'react';
import { API_BASE, apiFetch } from '../../config';
import { Alert, Spinner } from '../common/ui';
import Icon from '../common/Icon';
import PasswordField from './PasswordField';
import { useI18n } from '../../i18n';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return { success: false, message: 'Server returned an invalid response.' };
  }
}

const ForgotPassword = ({ onSwitchToLogin }) => {
  const { t, tm, te, lang } = useI18n();
  const [step, setStep] = useState('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const post = async (endpoint, fields) => {
    const formData = new FormData();
    Object.entries(fields).forEach(([k, v]) => formData.append(k, v));
    const response = await apiFetch(`${API_BASE}/${endpoint}`, { method: 'POST', body: formData });
    const data = await readJson(response);
    if (!response.ok || !data.success) {
      throw Object.assign(new Error(data.message || 'Request failed.'), { data });
    }
    return data;
  };

  const run = (fn) => async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await fn();
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? t('error.network') : te(err));
    } finally {
      setLoading(false);
    }
  };

  const requestCode = run(async () => {
    const data = await post('password_reset_request.php', { email, language: lang });
    setInfo(tm(data.message));
    setStep('confirm');
  });

  const confirmReset = run(async () => {
    if (password !== confirm) {
      throw new Error('Passwords do not match.');
    }
    const data = await post('password_reset_confirm.php', { email, code, password });
    setInfo(tm(data.message));
    setStep('done');
  });

  return (
    <div className="auth-form">
      <span className="auth-icon" aria-hidden="true"><Icon name={step === 'done' ? 'check-circle' : 'key'} size={26} /></span>
      <h1>{step === 'done' ? t('auth.reset.doneTitle') : t('auth.reset.title')}</h1>
      {step === 'request' && <p className="auth-sub">{t('auth.reset.sub')}</p>}
      {step === 'confirm' && <p className="auth-sub">{t('auth.reset.confirmSub')} <strong dir="ltr">{email}</strong></p>}
      {error && <Alert tone="error">{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}

      {step === 'request' && (
        <form onSubmit={requestCode}>
          <div className="field">
            <label className="field-label" htmlFor="reset-email">{t('auth.email')}</label>
            <input className="input" id="reset-email" type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>{loading ? <><Spinner size={18} /> {t('auth.reset.sending')}</> : t('auth.reset.send')}</button>
        </form>
      )}

      {step === 'confirm' && (
        <form onSubmit={confirmReset}>
          <div className="field">
            <label className="field-label" htmlFor="reset-code">{t('auth.reset.code')}</label>
            <input className="input input-code" id="reset-code" type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength="6" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
          </div>
          <PasswordField id="reset-password" label={t('auth.reset.newPassword')} value={password} onChange={setPassword} autoComplete="new-password" minLength="8" maxLength="72" hint={t('auth.passwordHint')} />
          <PasswordField id="reset-confirm" label={t('auth.reset.confirmPassword')} value={confirm} onChange={setConfirm} autoComplete="new-password" minLength="8" maxLength="72" />
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading || code.length < 6}>{loading ? <><Spinner size={18} /> {t('auth.reset.saving')}</> : t('auth.reset.save')}</button>
        </form>
      )}

      <p className="auth-switch">
        <button type="button" className={step === 'done' ? 'btn btn-primary btn-block btn-lg' : 'text-button'} onClick={onSwitchToLogin}>{t('auth.backToLogin')}</button>
      </p>
    </div>
  );
};

export default ForgotPassword;
