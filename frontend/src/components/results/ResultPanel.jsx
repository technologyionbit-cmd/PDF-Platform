import { useEffect, useState } from 'react';
import Icon from '../common/Icon';
import { Alert, Spinner } from '../common/ui';
import { Link } from '../../lib/router';
import { fetchDownload, saveBlob, secureDownload } from '../../services/download';
import { fileTypeLabel, formatFileSize, formatNumber } from '../../utils/format';
import { useI18n } from '../../i18n';
import { toolText } from '../../i18n/tools';
import { useCapabilities } from '../../services/capabilities';

/**
 * Result screen. The output is fetched once through the authenticated
 * download endpoint so the real file name (Content-Disposition), type and size
 * can be shown; "Download" then saves that same file. If the details cannot be
 * fetched, Download falls back to a direct authenticated download.
 */
export default function ResultPanel({ tool, result, inputSize, onAgain, onEditSettings }) {
  const { t, tm, te, lang } = useI18n();
  const retentionDays = Number(useCapabilities()?.storage?.output_retention_days) || 0;
  const [file, setFile] = useState(null); // { blob, filename, type, size }
  const [state, setState] = useState('loading'); // loading | ready | fallback
  const [downloadError, setDownloadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let alive = true;
    if (result.localFile) { setFile(result.localFile); setState('ready'); return undefined; } // eslint-disable-line react-hooks/set-state-in-effect
    if (!result.downloadUrl) return undefined;
    fetchDownload(result.downloadUrl, `${tool.id}-result`)
      .then((f) => { if (alive) { setFile(f); setState('ready'); } })
      .catch(() => { if (alive) setState('fallback'); });
    return () => { alive = false; };
  }, [result.downloadUrl, result.localFile, tool.id]);

  const download = async () => {
    setDownloadError('');
    if (file) {
      saveBlob(file.blob, file.filename);
      setSaved(true);
      return;
    }
    setBusy(true);
    try {
      await secureDownload(result.downloadUrl, 'download');
      setSaved(true);
    } catch (err) {
      setDownloadError(te(err) || t('result.downloadFailed'));
    } finally {
      setBusy(false);
    }
  };

  // Server text is English: keep it in English, translate known messages, else use our own wording.
  const localise = (text, fallback) => {
    if (!text) return fallback;
    if (lang === 'en') return text;
    const translated = tm(text);
    return translated === text ? fallback : translated;
  };
  const title = result.localFile && result.removed !== undefined
    ? t('result.blankRemoved', { count: result.removed, kept: result.kept })
    : localise(result.message, t('result.ready'));
  const downloadLabel = localise(result.downloadText, t('result.download'));
  const delta = tool.showSizeChange && file && inputSize ? Math.round((1 - file.size / inputSize) * 100) : null;

  return (
    <div className="result-panel" aria-live="polite">
      <div className="result-check" aria-hidden="true"><Icon name="check" size={34} strokeWidth={2.4} /></div>
      <h2 className="result-title" tabIndex={-1} id="result-title">{title}</h2>

      <div className="result-file">
        <span className="result-file-type">{file ? fileTypeLabel(file.type, file.filename) : state === 'loading' ? <Spinner size={18} /> : <Icon name="file" size={22} />}</span>
        <span className="result-file-text">
          {/* <bdi> isolates Latin names, types and sizes inside RTL text without changing the line's
              alignment (dir="auto" on the line made a Latin name align left in Arabic). */}
          <span className="result-file-name">{file ? <bdi>{file.filename}</bdi> : state === 'loading' ? t('result.preparing') : toolText(t, tool, 'output')}</span>
          <span className="result-file-meta">
            {file ? <><bdi>{fileTypeLabel(file.type, file.filename)}</bdi> · <bdi>{formatFileSize(file.size)}</bdi></> : state === 'loading' ? t('result.checking') : t('result.noDetails')}
          </span>
        </span>
        <button type="button" className="btn btn-primary btn-lg result-download" onClick={download} disabled={busy || state === 'loading'}>
          {busy ? <Spinner size={18} /> : <Icon name="download" size={20} />} {downloadLabel}
        </button>
      </div>

      {delta !== null && (
        <p className={`result-delta ${delta > 0 ? 'is-good' : ''}`}>
          <bdi>{formatFileSize(inputSize)}</bdi> <span className="arrow-flow" aria-hidden="true">→</span> <bdi>{formatFileSize(file.size)}</bdi>
          {' '}({delta > 0 ? t('result.smaller', { pct: formatNumber(delta) }) : delta < 0 ? t('result.larger', { pct: formatNumber(Math.abs(delta)) }) : t('result.same')})
        </p>
      )}
      {result.localFile && <p className="result-retention" data-testid="result-local"><Icon name="devices" size={16} /> {t('result.localNote')}</p>}
      {saved && !result.localFile && <p className="result-saved"><Icon name="check-circle" size={16} /> {t('result.saved')} <Link to="/dashboard/files">{t('nav.myFiles')}</Link>.</p>}
      {retentionDays > 0 && !result.localFile && <p className="result-retention" data-testid="result-retention"><Icon name="info" size={16} /> {t('result.retention', { count: retentionDays })}</p>}
      {downloadError && <Alert tone="error">{downloadError}</Alert>}

      <div className="result-actions">
        <button type="button" className="btn btn-secondary" onClick={onAgain}><Icon name="refresh" size={18} /> {t('result.again')}</button>
        {onEditSettings && <button type="button" className="btn btn-ghost" onClick={onEditSettings}><Icon name="settings" size={18} /> {t('result.changeSettings')}</button>}
        <Link to="/tools" className="btn btn-ghost"><Icon name="grid" size={18} /> {t('result.allTools')}</Link>
      </div>
    </div>
  );
}
