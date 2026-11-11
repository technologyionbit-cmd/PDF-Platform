import '../../styles/home.css';
import ToolGallery from '../../components/tools/ToolGallery';
import { Breadcrumbs } from '../../components/common/ui';
import { TOOL_COUNT } from '../../config/tools';
import { useLocation, useNavigate, useSearchParams } from '../../lib/router';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { useT } from '../../i18n';

export default function ToolsPage() {
  const t = useT();
  useDocumentTitle(t('toolsPage.title'), t('meta.desc.tools'));
  const params = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <div className="page">
      <div className="page-hero">
        <div className="container">
          <Breadcrumbs items={[{ label: t('nav.home'), to: '/' }, { label: t('gallery.all') }]} />
          <h1>{t('toolsPage.title')}</h1>
          <p className="page-lead">{t('toolsPage.lead', { count: TOOL_COUNT })}</p>
        </div>
      </div>
      <div className="container section-tight">
        <ToolGallery
          initialCategory={params.get('category') || 'all'}
          onCategoryChange={(id) => navigate(id === 'all' ? pathname : `${pathname}?category=${id}`, { replace: true, scroll: false })}
        />
      </div>
    </div>
  );
}
