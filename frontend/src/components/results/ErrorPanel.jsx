import Icon from '../common/Icon';
import SpotArt from '../illustrations/SpotArt';
import { Link } from '../../lib/router';

// Backend wording for a missing dependency ("Ghostscript was not found.",
// "Conversion service is not configured.", "PDF conversion is not available."…).
const UNAVAILABLE = /ghostscript|not configured|conversion service|not installed|api key|convert_?api|unavailable|is not available/i;

/**
 * Failure screen. Tools that depend on Ghostscript or the external conversion
 * service show an explicit "unavailable on this server" state when the server
 * reports that the dependency is missing – they are never silently hidden.
 */
export default function ErrorPanel({ tool, error, onRetry, onBack }) {
  const external = tool.engine === 'ghostscript' || tool.engine === 'convertapi';
  const unavailable = external && (UNAVAILABLE.test(error.message || '') || error.status === 503);
  const sessionExpired = error.status === 401;
  return (
    <div className="error-panel" role="alert">
      <SpotArt name={unavailable ? 'locked' : 'error'} size={150} />
      <h2>{unavailable ? `${tool.name} is unavailable right now` : sessionExpired ? 'Please log in again' : 'Something went wrong'}</h2>
      <p className="error-panel-message">{error.message || 'The file could not be processed.'}</p>
      {unavailable && (
        <p className="error-panel-note">
          This tool needs {tool.engine === 'ghostscript' ? 'a PDF rendering component (Ghostscript)' : 'a document conversion service'} that
          is not set up on this server. Your files were not changed. Please try again later or contact the site administrator.
        </p>
      )}
      <div className="error-panel-actions">
        {sessionExpired ? (
          <Link to={`/login?next=${encodeURIComponent(`/tools/${tool.id}`)}`} className="btn btn-primary"><Icon name="log-in" size={18} /> Log in</Link>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onRetry}><Icon name="refresh" size={18} /> Try again</button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onBack}><Icon name="arrow-left" size={18} /> Back to files &amp; settings</button>
        <Link to="/tools" className="btn btn-ghost">All tools</Link>
      </div>
    </div>
  );
}
