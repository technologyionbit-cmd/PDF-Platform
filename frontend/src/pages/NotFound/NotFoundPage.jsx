import SpotArt from '../../components/illustrations/SpotArt';
import Icon from '../../components/common/Icon';
import { Link } from '../../lib/router';
import { getTool, POPULAR_TOOL_IDS, toolPath } from '../../config/tools';
import useDocumentTitle from '../../hooks/useDocumentTitle';

/** 404 page (also used as 403 for non-admins opening /admin). */
export default function NotFoundPage({ forbidden = false }) {
  useDocumentTitle(forbidden ? 'Access denied' : 'Page not found');
  return (
    <div className="container status-page">
      <SpotArt name={forbidden ? 'locked' : 'lost'} size={200} />
      <p className="status-code">{forbidden ? '403' : '404'}</p>
      <h1>{forbidden ? 'This area is for administrators' : 'We couldn’t find that page'}</h1>
      <p className="page-lead">
        {forbidden
          ? 'Your account does not have access to the admin panel.'
          : 'The link may be broken or the page may have moved. Try one of these instead.'}
      </p>
      <div className="status-actions">
        <Link to="/" className="btn btn-primary"><Icon name="home" size={18} /> Back to home</Link>
        <Link to="/tools" className="btn btn-secondary">Browse all tools</Link>
      </div>
      {!forbidden && (
        <ul className="status-links" aria-label="Popular tools">
          {POPULAR_TOOL_IDS.map((id) => (
            <li key={id}><Link to={toolPath(id)}>{getTool(id).name}</Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
