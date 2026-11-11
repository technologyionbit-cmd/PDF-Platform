import AuthShell from './AuthShell';
import ForgotPassword from '../../components/auth/ForgotPassword';
import { useNavigate } from '../../lib/router';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { useT } from '../../i18n';

export default function ForgotPasswordPage() {
  const t = useT();
  useDocumentTitle(t('auth.reset.title'), t('meta.desc.reset'));
  const navigate = useNavigate();
  return (
    <AuthShell art="unlock-pdf">
      <ForgotPassword onSwitchToLogin={() => navigate('/login')} />
    </AuthShell>
  );
}
