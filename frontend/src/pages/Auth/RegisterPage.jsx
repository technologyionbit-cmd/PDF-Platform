import AuthShell from './AuthShell';
import Register from '../../components/auth/Register';
import { safeNextPath, useNavigate, useSearchParams } from '../../lib/router';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { useT } from '../../i18n';

/** /register (sign-up then verification) and /verify-email?email=… (verification only). */
export default function RegisterPage({ verify = false }) {
  const t = useT();
  const params = useSearchParams();
  const email = verify ? params.get('email') || '' : '';
  useDocumentTitle(email ? t('auth.verify.title') : t('nav.signup'), email ? t('meta.desc.verify') : t('meta.desc.register'));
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
