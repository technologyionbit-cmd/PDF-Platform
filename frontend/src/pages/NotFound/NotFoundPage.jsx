import SpotArt from '../../components/illustrations/SpotArt';
import Icon from '../../components/common/Icon';
import { Link } from '../../lib/router';
import { getTool, POPULAR_TOOL_IDS, toolPath } from '../../config/tools';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { useT } from '../../i18n';
import { toolText } from '../../i18n/tools';

/** 404 page (also used as 403 for non-admins opening /admin). */
export default function NotFoundPage({ forbidden = false }) {
  const t = useT();
  useDocumentTitle(forbidden ? t('notFound.forbiddenTitle') : t('notFound.title'), t('meta.desc.notFound'));
  return (
    <div className="container status-page">
      <SpotArt name={forbidden ? 'locked' : 'lost'} size={200} />
      <p className="status-code">{forbidden ? '403' : '404'}</p>
      <h1>{forbidden ? t('notFound.forbiddenHeading') : t('notFound.heading')}</h1>
      <p className="page-lead">{forbidden ? t('notFound.forbiddenText') : t('notFound.text')}</p>
      <div className="status-actions">
        <Link to="/" className="btn btn-primary"><Icon name="home" size={18} /> {t('notFound.home')}</Link>
        <Link to="/tools" className="btn btn-secondary">{t('notFound.browse')}</Link>
      </div>
      {!forbidden && (
        <ul className="status-links" aria-label={t('home.popularLabel')}>
          {POPULAR_TOOL_IDS.map((id) => (
            <li key={id}><Link to={toolPath(id)}>{toolText(t, getTool(id))}</Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
