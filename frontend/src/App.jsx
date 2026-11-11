/*
 * Application shell: providers, route table and code splitting.
 * Every page except the home page is a lazy chunk, and the heavy PDF editing
 * libraries (pdf.js, pdf-lib, fabric) load only on the pages that use them.
 */
import { lazy, Suspense, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { I18nProvider, useT } from './i18n';
import { matchPath, RouterProvider, useLocation, useNavigate } from './lib/router';
import SiteLayout from './layouts/SiteLayout';
import HomePage from './pages/Home/HomePage';
import { PageLoader } from './components/common/ui';
import { getTool } from './config/tools';

const ToolsPage = lazy(() => import('./pages/Tools/ToolsPage'));
const ToolPage = lazy(() => import('./pages/Tools/ToolPage'));
const LoginPage = lazy(() => import('./pages/Auth/LoginPage'));
const RegisterPage = lazy(() => import('./pages/Auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/Auth/ForgotPasswordPage'));
const DashboardPage = lazy(() => import('./pages/Dashboard/DashboardPage'));
const AdminPage = lazy(() => import('./pages/Admin/AdminPage'));
const NotFoundPage = lazy(() => import('./pages/NotFound/NotFoundPage'));

/** Route table. First match wins. */
const ROUTES = [
  { path: '/', render: () => <HomePage /> },
  { path: '/tools', render: () => <ToolsPage /> },
  { path: '/tools/:slug', render: ({ slug }) => (getTool(slug) ? <ToolPage key={slug} toolId={slug} /> : <NotFoundPage />) },
  { path: '/login', render: () => <LoginPage />, guestOnly: true },
  { path: '/register', render: () => <RegisterPage />, guestOnly: true },
  { path: '/verify-email', render: () => <RegisterPage verify /> },
  { path: '/forgot-password', render: () => <ForgotPasswordPage /> },
  { path: '/dashboard', render: () => <DashboardPage section="overview" />, auth: true },
  { path: '/dashboard/:section', render: ({ section }) => <DashboardPage section={section} />, auth: true },
  { path: '/admin', render: () => <AdminPage section="overview" />, auth: true, admin: true },
  { path: '/admin/:section', render: ({ section }) => <AdminPage section={section} />, auth: true, admin: true },
];

function resolveRoute(pathname) {
  for (const route of ROUTES) {
    const params = matchPath(route.path, pathname);
    if (params) return { route, params };
  }
  return null;
}

/** Sends logged-out visitors of protected pages to /login?next=…, and logged-in users away from /login. */
function Redirect({ to }) {
  const t = useT();
  const navigate = useNavigate();
  useEffect(() => { navigate(to, { replace: true }); }, [navigate, to]);
  return <PageLoader label={t('common.redirecting')} />;
}

function Routes() {
  const t = useT();
  const { pathname, search } = useLocation();
  const { user, status, isAdmin } = useAuth();
  const match = resolveRoute(pathname);
  if (!match) return <NotFoundPage />;
  const { route, params } = match;
  if ((route.auth || route.guestOnly) && status === 'loading') return <PageLoader label={t('common.checkingSession')} />;
  if (route.auth && !user) return <Redirect to={`/login?next=${encodeURIComponent(pathname + search)}`} />;
  if (route.admin && !isAdmin) return <NotFoundPage forbidden />;
  if (route.guestOnly && user) {
    const next = new URLSearchParams(search).get('next');
    return <Redirect to={next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard'} />;
  }
  return route.render(params);
}

function Shell() {
  const { pathname } = useLocation();
  const inApp = pathname.startsWith('/dashboard') || pathname.startsWith('/admin');
  return (
    <SiteLayout footer={!inApp}>
      <Suspense fallback={<PageLoader />}>
        <Routes />
      </Suspense>
    </SiteLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <RouterProvider>
          <AuthProvider>
            <Shell />
          </AuthProvider>
        </RouterProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
