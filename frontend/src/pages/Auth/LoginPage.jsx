import AuthShell from './AuthShell';
import Login from '../../components/auth/Login';
import { useAuth } from '../../context/AuthContext';
import { safeNextPath, useNavigate, useSearchParams } from '../../lib/router';
import { getTool } from '../../config/tools';
import useDocumentTitle from '../../hooks/useDocumentTitle';

export default function LoginPage() {
  useDocumentTitle('Log in');
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const params = useSearchParams();
  const next = safeNextPath(params.get('next'), '/dashboard');
  const toolMatch = /^\/tools\/([^/?#]+)/.exec(next);
  const tool = toolMatch ? getTool(toolMatch[1]) : null;
  const keep = next !== '/dashboard' ? `?next=${encodeURIComponent(next)}` : '';
  return (
    <AuthShell art={tool ? tool.id : 'sign-pdf'}>
      <Login
        notice={tool ? `Log in to use ${tool.name}. Your selected files are still waiting on the tool page.` : params.get('next') ? 'Please log in to continue.' : ''}
        onLoginSuccess={(user) => { setUser(user); navigate(next, { replace: true }); }}
        onSwitchToRegister={() => navigate(`/register${keep}`)}
        onForgotPassword={() => navigate('/forgot-password')}
        onNeedsVerification={(email) => navigate(`/verify-email?email=${encodeURIComponent(email)}${keep ? `&next=${encodeURIComponent(next)}` : ''}`)}
      />
    </AuthShell>
  );
}
