import AuthShell from './AuthShell';
import Register from '../../components/auth/Register';
import { safeNextPath, useNavigate, useSearchParams } from '../../lib/router';
import useDocumentTitle from '../../hooks/useDocumentTitle';

/** /register (sign-up then verification) and /verify-email?email=… (verification only). */
export default function RegisterPage({ verify = false }) {
  const params = useSearchParams();
  const email = verify ? params.get('email') || '' : '';
  useDocumentTitle(email ? 'Verify your email' : 'Sign up');
  const navigate = useNavigate();
  const nextParam = params.get('next');
  const keep = nextParam ? `?next=${encodeURIComponent(safeNextPath(nextParam))}` : '';
  return (
    <AuthShell art="jpg-to-pdf">
      <Register
        key={email || 'new'}
        initialVerificationEmail={email}
        onSwitchToLogin={() => navigate(`/login${keep}`)}
      />
    </AuthShell>
  );
}
