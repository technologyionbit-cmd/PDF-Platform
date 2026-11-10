import { useState } from 'react';
import { API_BASE, apiFetch } from '../config';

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
const Register = ({ onSwitchToLogin, initialVerificationEmail = '' }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialVerificationEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState(initialVerificationEmail ? 'Please verify your email address. Use "Resend code" if you need a new code.' : '');
  const [loading, setLoading] = useState(false);
  const [verificationStep, setVerificationStep] = useState(Boolean(initialVerificationEmail));
  const [verificationCode, setVerificationCode] = useState('');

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
      setSuccessMsg('Email verified successfully! You can now log in.');
      setTimeout(() => onSwitchToLogin(), 1500);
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
      <div className="auth-container">
        <div className="auth-card">
          <h2>Verify Your Email</h2>
          <p>Enter the 6-digit code sent to <strong>{email}</strong>.</p>

          {error && <div className="auth-error" role="alert">{error}</div>}
          {successMsg && <div className="auth-success" style={{ color: 'green', marginBottom: '15px' }}>{successMsg}</div>}

          <form onSubmit={handleVerify}>
            <div className="form-group">
              <label htmlFor="code">Verification Code</label>
              <input
                type="text"
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength="6"
                placeholder="123456"
                required
                style={{ letterSpacing: '4px', textAlign: 'center', fontSize: '1.2rem' }}
              />
            </div>
            <button type="submit" className="auth-button" disabled={loading || verificationCode.length < 6}>
              {loading ? 'Verifying...' : 'Verify Email'}
            </button>
          </form>

          <div className="auth-switch" style={{ marginTop: '20px' }}>
            Didn&apos;t receive the code?{' '}
            <button type="button" onClick={handleResend} className="text-button" disabled={loading}>Resend code</button>
          </div>
          <div className="auth-switch">
            <button type="button" onClick={onSwitchToLogin} className="text-button">Back to Login</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h2>Create an Account</h2>
        <p>Sign up to manage your files and processing history</p>

        {error && <div className="auth-error" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="name">Name</label>
            <input type="text" id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength="100" />
          </div>
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input type="email" id="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input type="password" id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength="8" maxLength="72" />
            <small>At least 8 characters.</small>
          </div>
          <button type="submit" className="auth-button" disabled={loading}>
            {loading ? 'Creating account...' : 'Sign Up'}
          </button>
        </form>

        <div className="auth-switch">
          Already have an account?{' '}
          <button type="button" onClick={onSwitchToLogin} className="text-button">Log in</button>
        </div>
      </div>
    </div>
  );
};

export default Register;
