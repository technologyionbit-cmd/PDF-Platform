import Icon from '../common/Icon';
import SpotArt from '../illustrations/SpotArt';
import { Link } from '../../lib/router';
import { useI18n } from '../../i18n';
import { toolText } from '../../i18n/tools';

// Backend wording for a missing dependency ("Ghostscript was not found.",
// "Conversion service is not configured.", "PDF conversion is not available."…).
// Matched on the original English server text, before translation.
const UNAVAILABLE = /ghostscript|not configured|conversion service|not installed|api key|convert_?api|unavailable|is not available/i;

/**
 * Failure screen. Tools that depend on Ghostscript or the external conversion
 * service show an explicit "unavailable on this server" state when the server
 * reports that the dependency is missing – they are never silently hidden.
 */
export default function ErrorPanel({ tool, error, onRetry, onBack }) {
  const { t, te, lang } = useI18n();
  const external = tool.engine === 'ghostscript' || tool.engine === 'convertapi';
  const engineCode = error.code === 'engine_unavailable' || error.code === 'engine_not_configured';
  const unavailable = external && (engineCode || (!error.code && (UNAVAILABLE.test(error.message || '') || error.status === 503)));
  const sessionExpired = error.status === 401;
  const name = toolText(t, tool);
  const message = error.message || error.code ? te(error) : t('error.generic');
  const untranslated = lang !== 'en' && error.message && message === error.message;
  return (
    <div className="error-panel" role="alert">
      <SpotArt name={unavailable ? 'locked' : 'error'} size={150} />
      <h2>{unavailable ? t('error.unavailableTitle', { tool: name }) : sessionExpired ? t('error.loginAgain') : t('error.title')}</h2>
      <p className="error-panel-message" lang={untranslated ? 'en' : undefined} dir={untranslated ? 'ltr' : undefined}>{message}</p>
      {unavailable && (
        <p className="error-panel-note">
          {tool.engine === 'ghostscript' ? t('error.needsGhostscript') : t('error.needsConverter')}
        </p>
      )}
      <div className="error-panel-actions">
        {sessionExpired ? (
          <Link to={`/login?next=${encodeURIComponent(`/tools/${tool.id}`)}`} className="btn btn-primary"><Icon name="log-in" size={18} /> {t('nav.login')}</Link>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onRetry}><Icon name="refresh" size={18} /> {t('error.retry')}</button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onBack}><Icon name="arrow-left" size={18} /> {t('error.back')}</button>
        <Link to="/tools" className="btn btn-ghost">{t('result.allTools')}</Link>
      </div>
    </div>
  );
}
