import { useState } from 'react';
import { API_BASE, apiFetch } from '../config';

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
    <div className="auth-container">
      <div className="auth-card">
        <h2>Reset Password</h2>
        {error && <div className="auth-error" role="alert">{error}</div>}
        {info && <div className="auth-success" style={{ color: 'green', marginBottom: '15px' }}>{info}</div>}

        {step === 'request' && (
          <form onSubmit={requestCode}>
            <p>Enter your account email and we will send you a reset code.</p>
            <div className="form-group">
              <label htmlFor="reset-email">Email</label>
              <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <button type="submit" className="auth-button" disabled={loading}>{loading ? 'Sending...' : 'Send reset code'}</button>
          </form>
        )}

        {step === 'confirm' && (
          <form onSubmit={confirmReset}>
            <div className="form-group">
              <label htmlFor="reset-code">Reset code</label>
              <input id="reset-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength="6" value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
            </div>
            <div className="form-group">
              <label htmlFor="reset-password">New password</label>
              <input id="reset-password" type="password" autoComplete="new-password" minLength="8" maxLength="72" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="form-group">
              <label htmlFor="reset-confirm">Confirm new password</label>
              <input id="reset-confirm" type="password" autoComplete="new-password" minLength="8" maxLength="72" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            <button type="submit" className="auth-button" disabled={loading || code.length < 6}>{loading ? 'Saving...' : 'Set new password'}</button>
          </form>
        )}

        <div className="auth-switch">
          <button type="button" className="text-button" onClick={onSwitchToLogin}>Back to Login</button>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
