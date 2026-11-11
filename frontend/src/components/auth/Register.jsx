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

/**
 * Sign-up form plus the e-mail verification step.
 * `initialVerificationEmail` opens the verification step directly (used when an
 * unverified user tries to log in).
 */
const Register = ({ onSwitchToLogin, onVerified, initialVerificationEmail = '' }) => {
  const { t, tm, te, lang } = useI18n();
  const friendly = (err) => (err?.message === 'Failed to fetch' ? t('error.network') : te(err) || t('error.generic'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialVerificationEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState(initialVerificationEmail ? t('auth.verify.pleaseVerify') : '');
  const [loading, setLoading] = useState(false);
  const [verificationStep, setVerificationStep] = useState(Boolean(initialVerificationEmail));
  const [verificationCode, setVerificationCode] = useState('');
  const [verified, setVerified] = useState(false);

  const post = async (endpoint, fields) => {
    const formData = new FormData();
    Object.entries(fields).forEach(([k, v]) => formData.append(k, v));
    const response = await apiFetch(`${API_BASE}/${endpoint}`, { method: 'POST', body: formData });
    return { response, data: await readJson(response) };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const { response, data } = await post('register.php', { name, email, password, language: lang });
      if (!response.ok || !data.success) {
        throw Object.assign(new Error(data.message || 'Registration failed.'), { data });
      }
      setVerificationStep(true);
      if (data.email_sent === false) {
        setError(te(data));
      } else {
        setSuccessMsg(tm(data.message));
      }
    } catch (err) {
      setError(friendly(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const { response, data } = await post('verify_email.php', { email, code: verificationCode });
      if (!response.ok || !data.success) {
        throw Object.assign(new Error(data.message || 'Verification failed.'), { data });
      }
      setVerified(true);
      setSuccessMsg(t('auth.verify.success'));
      setTimeout(() => (onVerified || onSwitchToLogin)(email), 1500);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const { response, data } = await post('resend_verification.php', { email, language: lang });
      if (!response.ok || !data.success) {
        throw Object.assign(new Error(data.message || 'Failed to resend code.'), { data });
      }
      setSuccessMsg(tm(data.message));
    } catch (err) {
      setError(friendly(err));
    } finally {
      setLoading(false);
    }
  };

  if (verificationStep) {
    return (
      <div className="auth-form">
        <span className="auth-icon" aria-hidden="true"><Icon name="mail" size={26} /></span>
        <h1>{t('auth.verify.title')}</h1>
        <p className="auth-sub">{t('auth.verify.sub')} <strong dir="ltr">{email}</strong></p>

        {error && <Alert tone="error">{error}</Alert>}
        {successMsg && <Alert tone="success">{successMsg}</Alert>}

        <form onSubmit={handleVerify}>
          <div className="field">
            <label className="field-label" htmlFor="code">{t('auth.verify.code')}</label>
            <input
              className="input input-code"
              type="text"
              id="code"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={verificationCode}
              onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              maxLength="6"
              placeholder="123456"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading || verified || verificationCode.length < 6}>
            {loading ? <><Spinner size={18} /> {t('auth.verify.loading')}</> : t('auth.verify.submit')}
          </button>
        </form>

        <p className="auth-switch">
          {t('auth.verify.noCode')}{' '}
          <button type="button" onClick={handleResend} className="text-button" disabled={loading}>{t('auth.verify.resend')}</button>
        </p>
        <p className="auth-switch">
          <button type="button" onClick={() => onSwitchToLogin()} className="text-button">{t('auth.backToLogin')}</button>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-form">
      <h1>{t('auth.register.title')}</h1>
      <p className="auth-sub">{t('auth.register.sub')}</p>

      {error && <Alert tone="error">{error}</Alert>}

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label className="field-label" htmlFor="name">{t('auth.name')}</label>
          <input className="input" type="text" id="name" dir="auto" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength="100" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="email">{t('auth.email')}</label>
          <input className="input" type="email" id="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <PasswordField id="password" label={t('auth.password')} value={password} onChange={setPassword} autoComplete="new-password" minLength="8" maxLength="72" hint={t('auth.passwordHint')} />
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading ? <><Spinner size={18} /> {t('auth.register.loading')}</> : t('auth.register.submit')}
        </button>
      </form>

      <p className="auth-switch">
        {t('auth.haveAccount')}{' '}
        <button type="button" onClick={() => onSwitchToLogin()} className="text-button">{t('nav.login')}</button>
      </p>
    </div>
  );
};

export default Register;
