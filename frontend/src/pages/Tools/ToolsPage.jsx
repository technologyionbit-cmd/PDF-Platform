import '../../styles/home.css';
import ToolGallery from '../../components/tools/ToolGallery';
import { Breadcrumbs } from '../../components/common/ui';
import { TOOL_COUNT } from '../../config/tools';
import { useLocation, useNavigate, useSearchParams } from '../../lib/router';
import useDocumentTitle from '../../hooks/useDocumentTitle';

export default function ToolsPage() {
  useDocumentTitle('All PDF tools');
  const params = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <div className="page">
      <div className="page-hero">
        <div className="container">
          <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'All tools' }]} />
          <h1>All PDF tools</h1>
          <p className="page-lead">{TOOL_COUNT} tools to organize, optimize, convert, edit and secure your documents.</p>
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
