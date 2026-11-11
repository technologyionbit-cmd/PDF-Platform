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

const friendly = (err) => (err?.message === 'Failed to fetch' ? 'Unable to connect to the server.' : err?.message || 'Something went wrong.');

/**
 * Sign-up form plus the e-mail verification step.
 * `initialVerificationEmail` opens the verification step directly (used when an
 * unverified user tries to log in).
 */
const Register = ({ onSwitchToLogin, onVerified, initialVerificationEmail = '' }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialVerificationEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState(initialVerificationEmail ? 'Please verify your email address. Use "Resend code" if you need a new code.' : '');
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
      const { response, data } = await post('register.php', { name, email, password });
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Registration failed.');
      }
      setVerificationStep(true);
      if (data.email_sent === false) {
        setError(data.message);
      } else {
        setSuccessMsg(data.message);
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
        throw new Error(data.message || 'Verification failed.');
      }
      setVerified(true);
      setSuccessMsg('Email verified successfully! You can now log in.');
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
      const { response, data } = await post('resend_verification.php', { email });
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to resend code.');
      }
      setSuccessMsg(data.message);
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
        <h1>Verify your email</h1>
        <p className="auth-sub">Enter the 6-digit code sent to <strong>{email}</strong>.</p>

        {error && <Alert tone="error">{error}</Alert>}
        {successMsg && <Alert tone="success">{successMsg}</Alert>}

        <form onSubmit={handleVerify}>
          <div className="field">
            <label className="field-label" htmlFor="code">Verification code</label>
            <input
              className="input input-code"
              type="text"
              id="code"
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
            {loading ? <><Spinner size={18} /> Verifying...</> : 'Verify email'}
          </button>
        </form>

        <p className="auth-switch">
          Didn&apos;t receive the code?{' '}
          <button type="button" onClick={handleResend} className="text-button" disabled={loading}>Resend code</button>
        </p>
        <p className="auth-switch">
          <button type="button" onClick={() => onSwitchToLogin()} className="text-button">Back to Login</button>
        </p>
      </div>
    );
  }

  return (
    <div className="auth-form">
      <h1>Create an account</h1>
      <p className="auth-sub">Save results to My Files and keep a history of everything you process.</p>

      {error && <Alert tone="error">{error}</Alert>}

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label className="field-label" htmlFor="name">Name</label>
          <input className="input" type="text" id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength="100" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="email">Email</label>
          <input className="input" type="email" id="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="new-password" minLength="8" maxLength="72" hint="At least 8 characters." />
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
          {loading ? <><Spinner size={18} /> Creating account...</> : 'Create account'}
        </button>
      </form>

      <p className="auth-switch">
        Already have an account?{' '}
        <button type="button" onClick={() => onSwitchToLogin()} className="text-button">Log in</button>
      </p>
    </div>
  );
};

export default Register;
