import { useState } from 'react';
import { API_BASE, apiFetch } from '../config';
import { googleSignInEnabled, getFirebaseAuth } from '../firebase';

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return { success: false, message: 'Server returned an invalid response.' };
  }
}

const Login = ({ onLoginSuccess, onSwitchToRegister, onForgotPassword, onNeedsVerification }) => {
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
        throw new Error(data.message || 'Login failed.');
      }
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Unable to connect to the server.' : err.message);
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
        body: JSON.stringify({ idToken }),
      });
      const data = await readJson(response);
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Google sign-in failed on the server.');
      }
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message || 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h2>Welcome Back</h2>
        <p>Log in to access your dashboard</p>

        {error && <div className="auth-error" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="login-email">Email</label>
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="form-group">
            <label htmlFor="login-password">Password</label>
            <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <button type="submit" className="auth-button" disabled={loading}>
            {loading ? 'Logging in...' : 'Log In'}
          </button>
        </form>

        <div className="auth-switch">
          <button type="button" className="text-button" onClick={onForgotPassword}>Forgot your password?</button>
        </div>

        {googleSignInEnabled && (
          <button type="button" className="auth-button" onClick={handleGoogleSignIn} disabled={loading}
            style={{ backgroundColor: '#4285F4', marginTop: '15px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
            Sign in with Google
          </button>
        )}

        <div className="auth-switch">
          Don&apos;t have an account?{' '}
          <button type="button" className="text-button" onClick={onSwitchToRegister}>Sign up</button>
        </div>
      </div>
    </div>
  );
};

export default Login;
