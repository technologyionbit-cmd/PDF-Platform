import AuthShell from './AuthShell';
import Login from '../../components/auth/Login';
import { useAuth } from '../../context/AuthContext';
import { safeNextPath, useNavigate, useSearchParams } from '../../lib/router';
import { getTool } from '../../config/tools';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { useT } from '../../i18n';
import { toolText } from '../../i18n/tools';

export default function LoginPage() {
  const t = useT();
  useDocumentTitle(t('nav.login'), t('meta.desc.login'));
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
        notice={tool ? t('auth.login.toolNotice', { tool: toolText(t, tool) }) : params.get('next') ? t('auth.login.continueNotice') : ''}
        onLoginSuccess={(user) => { setUser(user); navigate(next, { replace: true }); }}
        onSwitchToRegister={() => navigate(`/register${keep}`)}
        onForgotPassword={() => navigate('/forgot-password')}
        onNeedsVerification={(email) => navigate(`/verify-email?email=${encodeURIComponent(email)}${keep ? `&next=${encodeURIComponent(next)}` : ''}`)}
      />
    </AuthShell>
  );
}
