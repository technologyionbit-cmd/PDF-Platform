import ToolArt from '../illustrations/ToolArt';
import { formatFileSize, formatNumber } from '../../utils/format';
import { useT } from '../../i18n';
import { toolText } from '../../i18n/tools';

/**
 * Honest processing feedback: a real percentage while the browser uploads
 * (XHR upload progress), then an indeterminate state while the server works –
 * the backend does not report processing progress, so none is invented.
 */
export default function ProcessingPanel({ tool, progress }) {
  const t = useT();
  const uploading = progress?.phase === 'uploading';
  const local = progress?.phase === 'local'; // in-browser engine: real page progress
  const pct = uploading && progress.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
    : local && progress.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;
  return (
    <div className="process-panel" role="status" aria-live="polite" aria-busy="true">
      <div className="process-art is-working"><ToolArt toolId={tool.id} size={168} /></div>
      <h2 className="process-title">{uploading ? t('process.uploading') : `${toolText(t, tool, 'processing')}…`}</h2>
      <p className="process-text">
        {uploading
          ? (progress.total ? t('process.sent', { loaded: formatFileSize(progress.loaded), total: formatFileSize(progress.total) }) : t('process.sending'))
          : local ? t('process.localPages', { done: formatNumber(progress.done || 0), total: formatNumber(progress.total || 0) }) : t('process.working')}
      </p>
      {pct !== null ? (
        <div className="progress" role="progressbar" aria-label={local ? t('process.processing') : t('process.uploadProgress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${formatNumber(pct)}%`}>
          <span className="progress-bar" style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div className="progress is-indeterminate" role="progressbar" aria-label={t('process.processing')} aria-valuetext={t('process.processing')}>
          <span className="progress-bar" />
        </div>
      )}
      {!local && <p className="process-step">
        <span className={`process-dot ${uploading ? 'is-active' : 'is-done'}`} /> {t('process.stepUpload')}
        <span className="process-line" />
        <span className={`process-dot ${uploading ? '' : 'is-active'}`} /> {t('process.stepProcess')}
        <span className="process-line" />
        <span className="process-dot" /> {t('process.stepDownload')}
      </p>}
    </div>
  );
}
