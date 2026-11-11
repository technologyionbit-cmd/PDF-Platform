import { useState } from 'react';
import { API_BASE, apiFetch } from '../../config';
import { Alert, Spinner } from '../common/ui';
import Icon from '../common/Icon';
import PasswordField from './PasswordField';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return { success: false, message: 'Server returned an invalid response.' };
  }
}

const ForgotPassword = ({ onSwitchToLogin }) => {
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
      throw new Error(data.message || 'Request failed.');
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
      setError(err.message === 'Failed to fetch' ? 'Unable to connect to the server.' : err.message);
    } finally {
      setLoading(false);
    }
  };

  const requestCode = run(async () => {
    const data = await post('password_reset_request.php', { email });
    setInfo(data.message);
    setStep('confirm');
  });

  const confirmReset = run(async () => {
    if (password !== confirm) {
      throw new Error('Passwords do not match.');
    }
    const data = await post('password_reset_confirm.php', { email, code, password });
    setInfo(data.message);
    setStep('done');
  });

  return (
    <div className="auth-form">
      <span className="auth-icon" aria-hidden="true"><Icon name={step === 'done' ? 'check-circle' : 'key'} size={26} /></span>
      <h1>{step === 'done' ? 'Password updated' : 'Reset your password'}</h1>
      {step === 'request' && <p className="auth-sub">Enter your account email and we will send you a reset code.</p>}
      {step === 'confirm' && <p className="auth-sub">Enter the code we sent to <strong>{email}</strong> and choose a new password.</p>}
      {error && <Alert tone="error">{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}

      {step === 'request' && (
        <form onSubmit={requestCode}>
          <div className="field">
            <label className="field-label" htmlFor="reset-email">Email</label>
            <input className="input" id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>{loading ? <><Spinner size={18} /> Sending...</> : 'Send reset code'}</button>
        </form>
      )}

      {step === 'confirm' && (
        <form onSubmit={confirmReset}>
          <div className="field">
            <label className="field-label" htmlFor="reset-code">Reset code</label>
            <input className="input input-code" id="reset-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength="6" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
          </div>
          <PasswordField id="reset-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" minLength="8" maxLength="72" hint="At least 8 characters." />
          <PasswordField id="reset-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" minLength="8" maxLength="72" />
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading || code.length < 6}>{loading ? <><Spinner size={18} /> Saving...</> : 'Set new password'}</button>
        </form>
      )}

      <p className="auth-switch">
        <button type="button" className={step === 'done' ? 'btn btn-primary btn-block btn-lg' : 'text-button'} onClick={onSwitchToLogin}>Back to Login</button>
      </p>
    </div>
  );
};

export default ForgotPassword;
