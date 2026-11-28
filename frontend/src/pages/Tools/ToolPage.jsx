import '../../styles/tool.css';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, getTool, toolDefaults, toolPath, toolsInCategory } from '../../config/tools';
import { fileKind } from '../../config/fileTypes';
import { useAuth } from '../../context/AuthContext';
import { Link, useNavigate } from '../../lib/router';
import { uploadForm } from '../../services/api';
import { engineState, uploadLimit, useCapabilities } from '../../services/capabilities';
import { runBrowserTool } from '../../services/browserTools';
import { formatFileSize } from '../../utils/format';
import { clearPending, loadPending, savePending } from '../../services/pendingFiles';
import { usePdfInfo } from '../../hooks/usePdf';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import Icon from '../../components/common/Icon';
import { Alert, Breadcrumbs, PageLoader, Spinner } from '../../components/common/ui';
import ToolArt from '../../components/illustrations/ToolArt';
import UploadZone from '../../components/upload/UploadZone';
import FileList from '../../components/upload/FileList';
import ToolOptions, { WIDE_PANELS } from '../../components/tools/ToolOptions';
import ToolCard from '../../components/tools/ToolCard';
import ProcessingPanel from '../../components/processing/ProcessingPanel';
import ResultPanel from '../../components/results/ResultPanel';
import ErrorPanel from '../../components/results/ErrorPanel';
import SearchResults from '../../components/results/SearchResults';
import { useI18n } from '../../i18n';
import { categoryText, toolText } from '../../i18n/tools';

// Heavy editors (pdf.js, pdf-lib, fabric) load only on their own tool pages.
const PdfEditor = lazy(() => import('../../components/editors/PdfEditor'));
const EditPdfText = lazy(() => import('../../components/editors/EditPdfText'));

const emptyFiles = (tool) => Object.fromEntries(tool.inputs.map((s) => [s.id, []]));

function inputSummary(t, tool) {
  return tool.inputs.map((s) => {
    const kind = t(`kind.${s.kind}`);
    if (!s.multiple) return t('tool.facts.one', { kind });
    return s.min > 1 ? t('tool.facts.atLeast', { n: s.min, kind }) : t('tool.facts.oneOrMore', { kind });
  }).join(' + ');
}

export default function ToolPage({ toolId }) {
  const tool = getTool(toolId);
  const { t, tm } = useI18n();
  const toolName = toolText(t, tool, 'name');
  useDocumentTitle(toolName, toolText(t, tool, 'description'));
  const { user, status: authStatus } = useAuth();
  const navigate = useNavigate();

  const pending = useMemo(() => loadPending(tool.id), [tool.id]);
  const [files, setFiles] = useState(() => pending?.files || emptyFiles(tool));
  const [options, setOptions] = useState(() => pending?.options || toolDefaults(tool));
  const [phase, setPhase] = useState('edit'); // edit | processing | done | error | editing
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [rejected, setRejected] = useState('');
  const headingRef = useRef(null);
  const noticeRef = useRef(null);
  const abortRef = useRef(null);

  const primarySlot = tool.inputs.find((s) => s.kind === 'pdf');
  const primaryFile = primarySlot ? files[primarySlot.id]?.[0] || null : null;
  const info = usePdfInfo(primaryFile);
  const fileCount = Object.values(files).reduce((n, l) => n + l.length, 0);
  const inputSize = Object.values(files).flat().reduce((n, f) => n + f.size, 0);
  // External engine (Ghostscript / ConvertAPI) not set up on this server: say so before any upload.
  const caps = useCapabilities();
  const engine = engineState(caps, tool);
  const engineMissing = engine === 'missing';
  // In-browser engine (Task 6): nothing is uploaded, so no account is needed.
  const onDevice = engine === 'browser' || tool.engine === 'browser';
  const needsLogin = !user && tool.mode !== 'editor' && !onDevice;

  useEffect(() => { savePending(tool.id, files, options); }, [tool.id, files, options]);
  useEffect(() => () => abortRef.current?.abort(), []);

  // Move focus to the outcome so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (phase === 'done' || phase === 'error') {
      requestAnimationFrame(() => document.getElementById('result-title')?.focus() || headingRef.current?.focus());
    }
  }, [phase]);

  const setOption = useCallback((key, value) => { setOptions((o) => ({ ...o, [key]: value })); setNotice(''); }, []);

  
const addFiles = (slot, incoming) => {
  setRejected('');
  setNotice('');

  const limit = uploadLimit(caps, slot.kind);
  const tooBig = limit
    ? incoming.filter((f) => f.size > limit)
    : [];

  let list = tooBig.length
    ? incoming.filter((f) => !tooBig.includes(f))
    : incoming;

  if (tooBig.length) {
    setRejected(
      t('upload.tooLarge', {
        count: tooBig.length,
        names: tooBig.map((f) => `“${f.name}”`).join(', '),
        size: formatFileSize(limit),
      })
    );
  }

  if (!list.length) return;

  if (tool.id === 'merge-pdf') {
    const maxFiles = 20;
    const currentCount = (files[slot.id] || []).length;
    const available = Math.max(0, maxFiles - currentCount);

    if (list.length > available) {
  setRejected(
    t('upload.mergeMaxFiles', { max: 20 })
  );
  list = list.slice(0, available);
}

    if (!list.length) return;
  }

  setFiles((prev) => {
    const current = prev[slot.id] || [];
    const next = slot.multiple
      ? [...current, ...list]
      : [list[0]];

    return { ...prev, [slot.id]: next };
  });

  if (slot === primarySlot && !slot.multiple) {
    setOptions(toolDefaults(tool));
  }
};

  const removeFile = (slot, index) => {
    setNotice('');
    setFiles((prev) => ({ ...prev, [slot.id]: prev[slot.id].filter((_, i) => i !== index) }));
    if (slot === primarySlot && !slot.multiple) setOptions(toolDefaults(tool));
  };
  const moveFile = (slot, from, to) => {
    setFiles((prev) => {
      const list = [...prev[slot.id]];
      const [f] = list.splice(from, 1);
      list.splice(to, 0, f);
      return { ...prev, [slot.id]: list };
    });
  };

  const resetAll = () => {
    abortRef.current?.abort();
    clearPending(tool.id);
    setFiles(emptyFiles(tool));
    setOptions(toolDefaults(tool));
    setResult(null);
    setError(null);
    setNotice('');
    setRejected('');
    setPhase('edit');
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const backToEdit = () => {
    setPhase('edit');
    setError(null);
    setResult(null);
  };

  const validate = () => tool.validate({ files, options, info: info || {} });

  const run = async () => {
    const problem = validate();
    if (problem) {
      setNotice(problem);
      requestAnimationFrame(() => noticeRef.current?.focus());
      return;
    }
    if (needsLogin) {
      navigate(`/login?next=${encodeURIComponent(toolPath(tool))}`);
      return;
    }
    if (engineMissing) return;
    if (tool.mode === 'editor' || tool.mode === 'text-editor') {
      setPhase('editing');
      return;
    }
    if (engine === 'browser') {
      const controller = new AbortController();
      abortRef.current = controller;
      setNotice('');
      setError(null);
      setProgress({ phase: 'local', done: 0, total: info?.pageCount || 0 });
      setPhase('processing');
      try {
        const out = await runBrowserTool(tool, {
          file: primaryFile, options, signal: controller.signal,
          onProgress: (done, total) => setProgress({ phase: 'local', done, total }),
        });
        if (controller.signal.aborted) return;
        setResult(out.search ? { search: out.search } : { localFile: out.file, removed: out.removed, kept: out.kept, count: out.count });
        setPhase('done');
        clearPending(tool.id);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setError({ message: err.code ? '' : (err.message || t('error.toolFailed', { tool: toolName })), status: 0, code: err.code || 'processing_failed', params: err.params });
        setPhase('error');
      }
      return;
    }
    const fd = new FormData();
    tool.inputs.forEach((slot) => files[slot.id].forEach((f) => fd.append(slot.field, f)));
    tool.append?.(fd, { files, options, info: info || {} });

    const controller = new AbortController();
    abortRef.current = controller;
    setNotice('');
    setError(null);
    setProgress({ phase: 'uploading', loaded: 0, total: 0 });
    setPhase('processing');
    try {
      const { status, data } = await uploadForm(tool.endpoint, fd, {
        signal: controller.signal,
        onProgress: (p) => setProgress(p.uploaded ? { phase: 'processing' } : { phase: 'uploading', ...p }),
      });
      if (status >= 200 && status < 300 && data.success) {
        setResult(tool.mode === 'search' ? { search: data } : { message: data.message, downloadUrl: data.download_url, downloadText: data.download_text });
        setPhase('done');
        clearPending(tool.id);
      } else {
        setError({ message: data.message || t('error.toolFailed', { tool: toolName }), status, code: data.error_code, params: data.error_params });
        setPhase('error');
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError({ message: err.message || t('error.network'), status: 0 });
      setPhase('error');
    }
  };

  const ready = !validate();
  const related = toolsInCategory(tool.category).filter((other) => other.id !== tool.id).slice(0, 4);
  const category = CATEGORIES.find((c) => c.id === tool.category);
  const wide = WIDE_PANELS.has(tool.options);
  const hasAnyFile = fileCount > 0;

  // ---------------------------------------------------------------- render helpers
  const renderSlot = (slot, big) => {
    const list = files[slot.id] || [];
    const multiSlot = tool.inputs.length > 1;
    return (
      <div key={slot.id} className="slot">
        {(multiSlot || list.length > 0) && (
          <div className="slot-head">
            <h3 className="slot-title">{multiSlot && <span className="slot-step">{tool.inputs.indexOf(slot) + 1}</span>}{t(`slot.${slot.label}`)}</h3>
            {list.length > 1 && <span className="slot-count">{t('count.files', { count: list.length })}</span>}
            {slot.multiple && list.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFiles((p) => ({ ...p, [slot.id]: [] }))}>{t('tool.clearAll')}</button>
            )}
          </div>
        )}
        {list.length > 0 && (
          <FileList
            slot={slot}
            files={list}
            onRemove={(i) => removeFile(slot, i)}
            onMove={(a, b) => moveFile(slot, a, b)}
            onReplace={(fl) => { const f = Array.from(fl).filter(fileKind(slot.kind).test); if (f.length) addFiles(slot, f); else setRejected(t(`upload.${slot.kind}.reject`, { count: fl.length, names: Array.from(fl).map((x) => `“${x.name}”`).join(', ') })); }}
          />
        )}
        {(list.length === 0 || slot.multiple) && (
          <UploadZone
            slot={slot}
            compact={list.length > 0 || (!big && multiSlot)}
            onFiles={(f) => addFiles(slot, f)}
            onReject={setRejected}
            title={list.length === 0 && multiSlot && !big ? t(`upload.${slot.kind}.chooseOne`) : undefined}
          />
        )}
      </div>
    );
  };

  const loginGate = needsLogin && authStatus === 'ready' && (
    <div className="login-gate">
      <Icon name="user" size={18} />
      <p><strong>{t('tool.loginGateTitle')}</strong> {t('tool.loginGateText')}</p>
    </div>
  );

  const setupNotice = engineMissing && (
    <div className="alert alert-warning setup-notice" role="status" id="setup-notice" data-testid="engine-notice" data-engine={tool.engine}>
      <Icon name="alert-circle" size={20} className="alert-icon" />
      <div className="alert-body">
        <strong className="alert-title">{t(`tool.setup.${tool.engine}.title`, { tool: toolName })}</strong>
        {t(`tool.setup.${tool.engine}.text`)}
      </div>
    </div>
  );

  const actionButton = (
    <button type="button" className="btn btn-primary btn-lg btn-block tool-action" onClick={run} disabled={authStatus === 'loading' || (engineMissing && !needsLogin)} aria-describedby={notice ? 'tool-notice' : engineMissing ? 'setup-notice' : undefined}>
      {authStatus === 'loading' ? <Spinner size={18} /> : needsLogin ? <Icon name="log-in" size={20} /> : <Icon name="arrow-right" size={20} />}
      {needsLogin ? t('tool.loginToContinue') : toolText(t, tool, 'action')}
    </button>
  );

  let body;
  if (phase === 'processing') {
    body = <ProcessingPanel tool={tool} progress={progress} />;
  } else if (phase === 'done' && result?.search) {
    body = <SearchResults data={result.search} file={primaryFile} onAgain={resetAll} onNewSearch={backToEdit} />;
  } else if (phase === 'done') {
    body = <ResultPanel tool={tool} result={result} inputSize={inputSize} onAgain={resetAll} onEditSettings={tool.options ? backToEdit : undefined} />;
  } else if (phase === 'error') {
    body = <ErrorPanel tool={tool} error={error} onRetry={run} onBack={backToEdit} />;
  } else if (phase === 'editing' && tool.mode === 'editor') {
    body = (
      <Suspense fallback={<PageLoader label={t('tool.loadingEditor')} />}>
        <div className="editor-shell"><PdfEditor file={primaryFile} onCancel={resetAll} /></div>
      </Suspense>
    );
  } else if (phase === 'editing' && tool.mode === 'text-editor') {
    body = (
      <Suspense fallback={<PageLoader label={t('tool.loadingTextEditor')} />}>
        <div className="editor-shell">
          <EditPdfText
            file={primaryFile}
            onBack={resetAll}
            onComplete={(data) => { setResult({ message: data.message, downloadUrl: data.download_url, downloadText: data.download_text }); setPhase('done'); clearPending(tool.id); }}
          />
        </div>
      </Suspense>
    );
  } else if (!hasAnyFile) {
    body = (
      <div className={`start ${tool.inputs.length > 1 ? 'start-multi' : ''}`}>
        {tool.inputs.length > 1 ? (
          <div className="start-slots">{tool.inputs.map((s) => renderSlot(s, true))}</div>
        ) : (
          renderSlot(tool.inputs[0], true)
        )}
        {rejected && <Alert tone="error" onClose={() => setRejected('')}>{rejected}</Alert>}
        {setupNotice}
        {loginGate}
      </div>
    );
  } else {
    body = (
      <div className={`workspace ${wide ? 'is-wide' : ''}`}>
        <section className="workspace-files card" aria-labelledby="files-heading">
          <h2 id="files-heading" className="card-title"><Icon name="files" size={18} /> {t('tool.yourFiles')}</h2>
          {tool.inputs.map((s) => renderSlot(s, false))}
          {rejected && <Alert tone="error" onClose={() => setRejected('')}>{rejected}</Alert>}
        </section>
        <section className="workspace-settings card" aria-labelledby="settings-heading">
          <h2 id="settings-heading" className="card-title"><Icon name="settings" size={18} /> {tool.options ? t('tool.settings') : t('tool.readyToGo')}</h2>
          {tool.options ? (
            <div className="options">
              <ToolOptions tool={tool} options={options} set={setOption} info={info} files={files} primaryFile={primaryFile} />
            </div>
          ) : (
            <p className="option-note"><Icon name="info" size={16} /> {t('tool.noSettings')} <strong>{toolText(t, tool, 'output')}</strong></p>
          )}
          <div className="workspace-action">
            {notice && (
              <div id="tool-notice" ref={noticeRef} tabIndex={-1} className="alert alert-error alert-compact" role="alert">
                <Icon name="alert-circle" size={18} /> <span>{tm(notice)}</span>
              </div>
            )}
            {setupNotice}
            {loginGate}
            {actionButton}
            {!ready && !notice && <p className="option-hint center">{t('tool.completeSteps')}</p>}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="tool-page" data-tool={tool.id}>
      <section className="tool-hero">
        <div className="container tool-hero-inner">
          <div className="tool-hero-text">
            <Breadcrumbs items={[{ label: t('nav.home'), to: '/' }, { label: t('nav.tools'), to: '/tools' }, { label: categoryText(t, category.id), to: `/tools?category=${category.id}` }, { label: toolName }]} />
            <h1 ref={headingRef} tabIndex={-1}>{toolName}</h1>
            <p className="tool-hero-lead">{toolText(t, tool, 'description')}</p>
            <ul className="tool-facts" aria-label={t('tool.facts.label')}>
              <li><Icon name="upload" size={15} /> {inputSummary(t, tool)}</li>
              <li><Icon name="download" size={15} /> {toolText(t, tool, 'output')}</li>
              {onDevice && <li data-testid="on-device"><Icon name="devices" size={15} /> {t(engine === 'browser' ? 'tool.facts.onDevice' : 'tool.facts.browser')}</li>}
            </ul>
          </div>
          <div className="tool-hero-art" aria-hidden="true"><ToolArt toolId={tool.id} size={220} /></div>
        </div>
      </section>

      <div className="container tool-body">{body}</div>

      {related.length > 0 && (phase === 'edit' || phase === 'done') && (
        <section className="container related" aria-labelledby="related-title">
          <h2 id="related-title">{t('tool.related', { category: categoryText(t, category.id) })}</h2>
          <div className="tool-grid tool-grid-compact">
            {related.map((other) => <ToolCard key={other.id} tool={other} headingLevel={3} />)}
          </div>
          <p><Link to="/tools" className="link-arrow">{t('tool.seeAll')} <Icon name="arrow-right" size={16} /></Link></p>
        </section>
      )}
    </div>
  );
}
