import ToolArt from '../illustrations/ToolArt';
import { formatFileSize } from '../../utils/format';

/**
 * Honest processing feedback: a real percentage while the browser uploads
 * (XHR upload progress), then an indeterminate state while the server works –
 * the backend does not report processing progress, so none is invented.
 */
export default function ProcessingPanel({ tool, progress }) {
  const uploading = progress?.phase === 'uploading';
  const pct = uploading && progress.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : null;
  return (
    <div className="process-panel" role="status" aria-live="polite" aria-busy="true">
      <div className="process-art is-working"><ToolArt toolId={tool.id} size={168} /></div>
      <h2 className="process-title">{uploading ? 'Uploading your files' : `${tool.processing || 'Processing'}…`}</h2>
      <p className="process-text">
        {uploading
          ? (progress.total ? `${formatFileSize(progress.loaded)} of ${formatFileSize(progress.total)} sent` : 'Sending your files to the server')
          : 'The server is working on your document. Large files can take a little longer.'}
      </p>
      {pct !== null ? (
        <div className="progress" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span className="progress-bar" style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div className="progress is-indeterminate" role="progressbar" aria-label="Processing" aria-valuetext="Processing">
          <span className="progress-bar" />
        </div>
      )}
      <p className="process-step">
        <span className={`process-dot ${uploading ? 'is-active' : 'is-done'}`} /> Upload
        <span className="process-line" />
        <span className={`process-dot ${uploading ? '' : 'is-active'}`} /> Process
        <span className="process-line" />
        <span className="process-dot" /> Download
      </p>
    </div>
  );
}
