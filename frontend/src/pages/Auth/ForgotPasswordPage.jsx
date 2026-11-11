import AuthShell from './AuthShell';
import ForgotPassword from '../../components/auth/ForgotPassword';
import { useNavigate } from '../../lib/router';
import useDocumentTitle from '../../hooks/useDocumentTitle';

export default function ForgotPasswordPage() {
  useDocumentTitle('Reset password');
  const navigate = useNavigate();
  return (
    <AuthShell art="unlock-pdf">
      <ForgotPassword onSwitchToLogin={() => navigate('/login')} />
    </AuthShell>
  );
}
