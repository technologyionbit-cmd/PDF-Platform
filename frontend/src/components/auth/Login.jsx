import { useState } from 'react';
import { API_BASE, apiFetch } from '../../config';
import { googleSignInEnabled, getFirebaseAuth } from '../../firebase';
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

const Login = ({ onLoginSuccess, onSwitchToRegister, onForgotPassword, onNeedsVerification, notice }) => {
  const { t, te, lang } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('email', email);
      formData.append('password', password);
      const response = await apiFetch(`${API_BASE}/login.php`, { method: 'POST', body: formData });
      const data = await readJson(response);
      if (response.status === 403 && data.requires_verification) {
        onNeedsVerification?.(data.email || email);
        return;
      }
      if (!response.ok || !data.success) {
        throw Object.assign(new Error(data.message || 'Login failed.'), { data });
      }
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? t('error.network') : te(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const { auth, authMod } = await getFirebaseAuth();
      const result = await authMod.signInWithPopup(auth, new authMod.GoogleAuthProvider());
      const idToken = await result.user.getIdToken();
      const response = await apiFetch(`${API_BASE}/login_firebase.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The page language is stored only if this sign-in creates the account.
        body: JSON.stringify({ idToken, language: lang }),
      });
      const data = await readJson(response);
      if (!response.ok || !data.success) {
        throw Object.assign(new Error(data.message || 'Google sign-in failed on the server.'), { data });
      }
      onLoginSuccess(data.user);
    } catch (err) {
      setError(te(err) || t('auth.googleFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-form">
      <h1>{t('auth.login.title')}</h1>
      <p className="auth-sub">{t('auth.login.sub')}</p>

      {notice && <Alert tone="info">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {googleSignInEnabled && (
        <>
          <button type="button" className="btn btn-secondary btn-block btn-lg" onClick={handleGoogleSignIn} disabled={loading}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.7H9v3.3h4.8a4.1 4.1 0 01-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z" /><path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.5-1.8.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3A9 9 0 009 18z" /><path fill="#FBBC05" d="M3.9 10.7a5.4 5.4 0 010-3.4V5H.9a9 9 0 000 8z" /><path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.5 1.4l2.6-2.6A9 9 0 00.9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z" /></svg>
            {t('auth.google')}
          </button>
          <div className="auth-divider"><span>{t('upload.or')}</span></div>
        </>
      )}

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label className="field-label" htmlFor="login-email">{t('auth.email')}</label>
          <input className="input" id="login-email" type="email" dir="ltr" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <PasswordField
          id="login-password"
          label={t('auth.password')}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          labelAction={<button type="button" className="text-button" onClick={onForgotPassword}>{t('auth.forgot')}</button>}
        />
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading ? <><Spinner size={18} /> {t('auth.login.loading')}</> : <>{t('auth.login.submit')} <Icon name="arrow-right" size={18} /></>}
        </button>
      </form>

      <p className="auth-switch">
        {t('auth.noAccount')}{' '}
        <button type="button" className="text-button" onClick={onSwitchToRegister}>{t('nav.signup')}</button>
      </p>
    </div>
  );
};

export default Login;
