import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppLayout, { PageHeader } from '../../layouts/AppLayout';
import Icon from '../../components/common/Icon';
import ToolArt from '../../components/illustrations/ToolArt';
import { Alert, ConfirmDialog, EmptyState, Field, PageLoader, Pagination, Spinner, StatusBadge } from '../../components/common/ui';
import PasswordField from '../../components/auth/PasswordField';
import { ThemeSegmented, LanguageSelect } from '../../components/navigation/Controls';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { Link, useLocation, useNavigate } from '../../lib/router';
import { postJson } from '../../services/api';
import { secureDownload } from '../../services/download';
import { getTool, POPULAR_TOOL_IDS, toolPath, TOOLS, TOOLS_BY_JOB_SLUG } from '../../config/tools';
import { fileTypeLabel, formatDateTime, formatFileSize, formatNumber, formatRelative, parseServerDate } from '../../utils/format';
import { useI18n, useT } from '../../i18n';
import { operationText, toolText } from '../../i18n/tools';
import NotFoundPage from '../NotFound/NotFoundPage';

const SECTIONS = {
  overview: { titleKey: 'dash.overview', icon: 'grid' },
  files: { titleKey: 'dash.files.title', icon: 'folder' },
  history: { titleKey: 'dash.history.title', icon: 'history' },
  notifications: { titleKey: 'nav.notifications', icon: 'bell' },
  profile: { titleKey: 'dash.account', icon: 'user' },
};

const NOTIF_ICON = { success: 'check-circle', error: 'alert-circle', warning: 'alert-triangle', info: 'info' };

function ToolBadge({ slug, name }) {
  const t = useT();
  const tool = TOOLS_BY_JOB_SLUG[slug];
  return (
    <span className="tool-badge">
      <span className="tool-badge-art" aria-hidden="true">{tool ? <ToolArt toolId={tool.id} size={30} /> : <Icon name="file" size={16} />}</span>
      <span>{tool ? toolText(t, tool) : name || slug || t('dash.tool')}</span>
    </span>
  );
}

function LoadState({ loading, error, onRetry, children }) {
  const { t, te } = useI18n();
  if (loading) return <PageLoader />;
  if (error) {
    return (
      <Alert tone="error" title={t('dash.loadError')} action={onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>{t('error.retry')}</button>}>
        {te(error)}
      </Alert>
    );
  }
  return children;
}

// ------------------------------------------------------------------ Paging helpers (Task 4 Phase 3)
// History and My Files are paged on the server: search, filters, sorting and counts cover every
// record, not only the rows on screen. The page number lives in the URL (?page=N).
const PER_PAGE = 20;

function usePageParam() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const page = Math.max(1, Number.parseInt(new URLSearchParams(search).get('page') || '1', 10) || 1);
  const setPage = useCallback((n) => {
    const params = new URLSearchParams(window.location.search);
    if (n <= 1) params.delete('page'); else params.set('page', String(n));
    const qs = params.toString();
    navigate(`${pathname}${qs ? `?${qs}` : ''}`, { replace: true, scroll: false });
  }, [navigate, pathname]);
  return [page, setPage];
}

function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** After a delete/keep the current page may no longer exist: go to the last page that does. */
function useClampPage(data, page, setPage) {
  useEffect(() => {
    if (data && data.total_pages && page > data.total_pages) setPage(data.total_pages);
  }, [data, page, setPage]);
}

function ListPager({ data, page, onChange, loading, anchorRef }) {
  if (!data || !data.total_pages || data.total_pages <= 1) return null;
  return (
    <Pagination
      page={Math.min(page, data.total_pages)}
      totalPages={data.total_pages}
      disabled={loading}
      onChange={(n) => { onChange(n); anchorRef.current?.scrollIntoView({ block: 'start' }); }}
    />
  );
}

// ------------------------------------------------------------------ Overview
const OVERVIEW_NOTIF_PARAMS = { page: 1, per_page: 5 };

function Overview({ user, notifications, unread }) {
  const t = useT();
  // Only the 5 newest rows plus server-side counts (never the whole history).
  const files = useApi('my_files.php', { page: 1, per_page: 5 });
  const history = useApi('history.php', { page: 1, per_page: 5 });
  const fileList = files.data?.files || [];
  const jobs = history.data?.jobs || [];
  const fileCount = Number(files.data?.total_all ?? 0);
  const storage = Number(files.data?.storage?.used_bytes ?? 0);
  const completed = Number(history.data?.counts?.completed ?? 0);
  const failed = Number(history.data?.counts?.failed ?? 0);
  const first = (user.name || '').split(/\s+/)[0] || '';
  const loading = files.loading || history.loading || notifications.loading;
  return (
    <>
      <PageHeader title={first ? t('dash.hello', { name: first }) : t('dash.helloNoName')} description={t('dash.helloSub')} actions={<Link to="/tools" className="btn btn-primary"><Icon name="plus" size={18} /> {t('dash.newTask')}</Link>} />
      {loading && !files.data ? <PageLoader /> : (
        <>
          <div className="stat-grid">
            <Link to="/dashboard/files" className="stat-card">
              <span className="stat-icon"><Icon name="folder" size={20} /></span>
              <span className="stat-value">{formatNumber(fileCount)}</span>
              <span className="stat-label">{t('dash.stat.files', { size: formatFileSize(storage) })}</span>
            </Link>
            <Link to="/dashboard/history" className="stat-card">
              <span className="stat-icon is-success"><Icon name="check-circle" size={20} /></span>
              <span className="stat-value">{formatNumber(completed)}</span>
              <span className="stat-label">{t('dash.stat.completed')}</span>
            </Link>
            <Link to="/dashboard/history?status=failed" className="stat-card">
              <span className="stat-icon is-error"><Icon name="alert-circle" size={20} /></span>
              <span className="stat-value">{formatNumber(failed)}</span>
              <span className="stat-label">{t('dash.stat.failed')}</span>
            </Link>
            <Link to="/dashboard/notifications" className="stat-card">
              <span className="stat-icon is-info"><Icon name="bell" size={20} /></span>
              <span className="stat-value">{formatNumber(unread)}</span>
              <span className="stat-label">{t('dash.stat.unread')}</span>
            </Link>
          </div>
          <p className="stat-footnote">{t('dash.stat.footnote')}</p>

          <div className="overview-grid">
            <section className="card" aria-labelledby="recent-files">
              <div className="card-head">
                <h2 id="recent-files" className="card-title">{t('dash.recentFiles')}</h2>
                <Link to="/dashboard/files" className="link-arrow">{t('dash.allFiles')} <Icon name="arrow-right" size={15} /></Link>
              </div>
              {fileList.length === 0 ? (
                <EmptyState art="files" title={t('dash.noFilesYet')} action={<Link to="/tools" className="btn btn-secondary btn-sm">{t('dash.openTool')}</Link>}>{t('dash.noFilesYetText')}</EmptyState>
              ) : (
                <ul className="mini-list">
                  {fileList.map((f) => (
                    <li key={f.id}>
                      <span className="file-chip">{fileTypeLabel(f.mime_type, f.original_name)}</span>
                      <span className="mini-list-main"><span className="truncate" dir="auto">{f.original_name}</span><small>{formatFileSize(f.file_size)} · {formatRelative(f.created_at)}</small></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card" aria-labelledby="recent-activity">
              <div className="card-head">
                <h2 id="recent-activity" className="card-title">{t('dash.recentActivity')}</h2>
                <Link to="/dashboard/history" className="link-arrow">{t('nav.history')} <Icon name="arrow-right" size={15} /></Link>
              </div>
              {jobs.length === 0 ? (
                <EmptyState art="history" title={t('dash.noActivity')}>{t('dash.noActivityText')}</EmptyState>
              ) : (
                <ul className="mini-list">
                  {jobs.map((j) => (
                    <li key={j.job_id}>
                      <ToolBadge slug={j.tool_slug} name={j.tool_name} />
                      <span className="mini-list-end"><StatusBadge status={j.status} /><small>{formatRelative(j.created_at)}</small></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="card" aria-labelledby="quick-tools">
            <h2 id="quick-tools" className="card-title">{t('dash.quickStart')}</h2>
            <ul className="quick-tools">
              {POPULAR_TOOL_IDS.map((id) => {
                const tool = getTool(id);
                return <li key={id}><Link to={toolPath(tool)} className="quick-tool"><ToolArt toolId={id} size={56} /><span>{toolText(t, tool)}</span></Link></li>;
              })}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Files
function Files() {
  const { t, te } = useI18n();
  const [page, setPage] = usePageParam();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());
  const [type, setType] = useState('all');
  const [sort, setSort] = useState('newest');
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState(null);
  const [downloading, setDownloading] = useState(null);
  const [keeping, setKeeping] = useState(null);
  const anchor = useRef(null);
  // Server-side search / type / sort / paging: the results cover every stored file.
  const params = useMemo(() => ({ page, per_page: PER_PAGE, q, type: type === 'all' ? '' : type, sort }), [page, q, type, sort]);
  const files = useApi('my_files.php', params);
  const data = files.data;
  useClampPage(data, page, setPage);
  const shown = data?.files || [];
  // Retention (Task 4): results expire after N days unless kept; kept files stay until deleted.
  const storage = data?.storage || null;
  const retentionDays = Number(storage?.output_retention_days) || 0;
  const canKeep = Boolean(storage?.expiry_supported) && retentionDays > 0;
  const quota = Number(storage?.quota_bytes) || 0;
  const used = Number(storage?.used_bytes) || 0;
  const usedPct = quota ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const expiringSoon = Number(data?.expiring_soon ?? 0);
  const types = data?.types || [];
  const total = Number(data?.total ?? 0);
  const totalAll = Number(data?.total_all ?? 0);
  const filtered = Boolean(q) || type !== 'all';
  // Any change of search, type or sort starts again at page 1.
  const onFilter = (setter) => (value) => { setter(value); if (page !== 1) setPage(1); };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await postJson('delete_file.php', { file_id: confirm.id });
      setMessage({ tone: 'success', text: t('dash.files.deleted', { name: confirm.original_name }) });
      setConfirm(null);
      files.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: te(err) || t('dash.files.deleteFailed') });
      setConfirm(null);
    } finally {
      setDeleting(false);
    }
  };
  const download = async (f) => {
    setDownloading(f.id);
    setMessage(null);
    try {
      await secureDownload(f.download_url, f.original_name);
    } catch (err) {
      setMessage({ tone: 'error', text: t('dash.files.downloadFailed', { error: te(err) }) });
    } finally {
      setDownloading(null);
    }
  };
  const toggleKeep = async (f) => {
    setKeeping(f.id);
    setMessage(null);
    try {
      const data = await postJson('file_keep.php', { file_id: f.id, keep: !f.kept });
      setMessage({
        tone: 'success',
        text: data.file?.kept ? t('dash.files.keptMsg', { name: f.original_name }) : t('dash.files.unkeptMsg', { name: f.original_name, date: formatDateTime(data.file?.expires_at) }),
      });
      files.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: te(err) || t('dash.files.keepFailed') });
    } finally {
      setKeeping(null);
    }
  };

  const countText = filtered ? t('dash.files.countOf', { shown: t('count.files', { count: total }), total: formatNumber(totalAll) }) : t('count.files', { count: totalAll });

  return (
    <>
      <PageHeader title={t('dash.files.title')} description={t('dash.files.sub')} />
      {storage && (quota > 0 || canKeep) && (
        <section className="storage-panel card" aria-label={t('dash.files.storageLabel')} data-testid="storage-panel">
          {quota > 0 && (
            <div className="storage-meter">
              <div className="storage-meter-head">
                <span className="storage-meter-label">{t('dash.files.storageLabel')}</span>
                <span className="storage-meter-value"><bdi>{t('dash.files.storage', { used: formatFileSize(used), quota: formatFileSize(quota) })}</bdi></span>
              </div>
              <div className={`storage-bar ${usedPct >= 90 ? 'is-full' : ''}`} role="progressbar" aria-label={t('dash.files.storageLabel')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPct}>
                <span style={{ inlineSize: `${usedPct}%` }} />
              </div>
            </div>
          )}
          {canKeep && <p className="storage-retention" data-testid="retention-note"><Icon name="info" size={16} /> {t('dash.files.retention', { count: retentionDays })}</p>}
        </section>
      )}
      {quota > 0 && usedPct >= 90 && <Alert tone="warning">{t('dash.files.quotaNear')}</Alert>}
      {canKeep && expiringSoon > 0 && <Alert tone="warning">{t('dash.files.expiringSoon', { count: expiringSoon })}</Alert>}
      {message && <Alert tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <LoadState loading={files.loading && !files.data} error={!files.data && files.error} onRetry={files.reload}>
        {totalAll === 0 ? (
          <EmptyState art="files" title={t('dash.files.empty')} action={<Link to="/tools" className="btn btn-primary">{t('dash.files.emptyAction')}</Link>}>
            {t('dash.files.emptyText')}
          </EmptyState>
        ) : (
          <>
            <div className="table-toolbar" ref={anchor}>
              <div className="search-field search-field-sm">
                <Icon name="search" size={17} className="search-field-icon" />
                <label htmlFor="files-search" className="visually-hidden">{t('dash.files.search')}</label>
                <input id="files-search" type="search" placeholder={t('dash.files.searchPlaceholder')} value={query} onChange={(e) => onFilter(setQuery)(e.target.value)} />
              </div>
              <div className="select-wrap">
                <label htmlFor="files-type" className="visually-hidden">{t('dash.files.type')}</label>
                <select id="files-type" className="select" value={type} onChange={(e) => onFilter(setType)(e.target.value)}>
                  <option value="all">{t('dash.files.allTypes')}</option>
                  {types.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
              <div className="select-wrap">
                <label htmlFor="files-sort" className="visually-hidden">{t('dash.files.sort')}</label>
                <select id="files-sort" className="select" value={sort} onChange={(e) => onFilter(setSort)(e.target.value)}>
                  <option value="newest">{t('dash.files.newest')}</option>
                  <option value="oldest">{t('dash.files.oldest')}</option>
                  <option value="name">{t('dash.files.byName')}</option>
                  <option value="size">{t('dash.files.bySize')}</option>
                </select>
              </div>
            </div>
            <p className="table-count" aria-live="polite">{countText}{files.loading && <> <Spinner size={13} /></>}</p>
            {shown.length === 0 ? (
              <EmptyState art="search" title={t('dash.files.noMatch')}>{t('dash.files.noMatchText')}</EmptyState>
            ) : (
              <div className="table-wrap" aria-busy={files.loading || undefined}>
                <table className="data-table responsive-table files-table">
                  <thead><tr><th scope="col">{t('dash.col.name')}</th><th scope="col" className="col-type">{t('dash.col.type')}</th><th scope="col">{t('dash.col.size')}</th><th scope="col">{t('dash.col.created')}</th>{canKeep && <th scope="col">{t('dash.col.expires')}</th>}<th scope="col"><span className="visually-hidden">{t('dash.col.actions')}</span></th></tr></thead>
                  <tbody>
                    {shown.map((f) => (
                      <tr key={f.id}>
                        <td data-label={t('dash.col.name')}><span className="cell-file"><span className="file-chip">{fileTypeLabel(f.mime_type, f.original_name)}</span><span className="truncate" dir="auto" title={f.original_name}>{f.original_name}</span></span></td>
                        <td data-label={t('dash.col.type')} className="col-type">{fileTypeLabel(f.mime_type, f.original_name)}</td>
                        <td data-label={t('dash.col.size')}>{formatFileSize(f.file_size)}</td>
                        <td data-label={t('dash.col.created')}>{formatDateTime(f.created_at)}</td>
                        {canKeep && (
                          <td data-label={t('dash.col.expires')}>
                            <span className="cell-expiry">
                              <span data-testid="file-expiry">{f.kept ? t('dash.files.keptForever') : formatDateTime(f.expires_at)}</span>
                              <button type="button" className="btn btn-ghost btn-sm keep-toggle" onClick={() => toggleKeep(f)} disabled={keeping === f.id} aria-pressed={Boolean(f.kept)} aria-label={f.kept ? t('dash.files.unkeepLabel', { name: f.original_name }) : t('dash.files.keepLabel', { name: f.original_name })} data-testid="keep-toggle">
                                {keeping === f.id ? <Spinner size={13} /> : <Icon name={f.kept ? 'check-circle' : 'shield'} size={14} />} {f.kept ? t('dash.files.unkeep') : t('dash.files.keep')}
                              </button>
                            </span>
                          </td>
                        )}
                        <td className="cell-actions">
                          {f.download_url && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(f)} disabled={downloading === f.id}>
                              {downloading === f.id ? <Spinner size={15} /> : <Icon name="download" size={16} />} {t('result.download')}
                            </button>
                          )}
                          <button type="button" className="icon-btn icon-btn-sm icon-btn-danger" onClick={() => setConfirm(f)} aria-label={t('dash.files.deleteLabel', { name: f.original_name })}>
                            <Icon name="trash" size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ListPager data={data} page={page} onChange={setPage} loading={files.loading} anchorRef={anchor} />
          </>
        )}
      </LoadState>
      <ConfirmDialog open={Boolean(confirm)} title={t('dash.files.confirmTitle')} confirmLabel={t('dash.files.confirmButton')} busy={deleting} onConfirm={doDelete} onCancel={() => setConfirm(null)}>
        <p><strong className="break-all" dir="auto">{confirm?.original_name}</strong> {t('dash.files.confirmText')}</p>
      </ConfirmDialog>
    </>
  );
}

// ------------------------------------------------------------------ History
function History() {
  const { t, tm } = useI18n();
  const initial = new URLSearchParams(window.location.search).get('status') || 'all';
  const [status, setStatus] = useState(initial);
  const [page, setPage] = usePageParam();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());
  const anchor = useRef(null);
  // The server matches file names / labels and English tool names; tools whose name matches in
  // the interface language are sent as slugs, so translated searches cover the whole history.
  const toolSlugs = useMemo(() => {
    const needle = q.toLocaleLowerCase();
    if (!needle) return '';
    return TOOLS.filter((tool) => toolText(t, tool).toLocaleLowerCase().includes(needle) || tool.name.toLocaleLowerCase().includes(needle))
      .map((tool) => tool.jobSlug).filter(Boolean).join(',');
  }, [q, t]);
  const params = useMemo(() => ({ page, per_page: PER_PAGE, status: status === 'all' ? '' : status, q, tools: toolSlugs }), [page, status, q, toolSlugs]);
  const history = useApi('history.php', params);
  const data = history.data;
  useClampPage(data, page, setPage);
  const shown = data?.jobs || [];
  const total = Number(data?.total ?? 0);
  const everything = Number(data?.counts?.all ?? 0);
  const setFilterStatus = (s) => { setStatus(s); if (page !== 1) setPage(1); };
  const duration = (j) => {
    const a = parseServerDate(j.started_at || j.created_at); const b = parseServerDate(j.completed_at);
    if (!a || !b) return '–';
    const s = Math.max(0, Math.round((b - a) / 1000));
    return s < 60 ? t('dash.history.seconds', { s: formatNumber(s) }) : t('dash.history.minutes', { m: formatNumber(Math.floor(s / 60)), s: formatNumber(s % 60) });
  };
  return (
    <>
      <PageHeader title={t('dash.history.title')} description={t('dash.history.sub')} />
      <LoadState loading={history.loading && !history.data} error={!history.data && history.error} onRetry={history.reload}>
        {everything === 0 && !q ? (
          <EmptyState art="history" title={t('dash.history.empty')} action={<Link to="/tools" className="btn btn-primary">{t('notFound.browse')}</Link>}>{t('dash.history.emptyText')}</EmptyState>
        ) : (
          <>
            <div className="table-toolbar" ref={anchor}>
              <div className="search-field search-field-sm">
                <Icon name="search" size={17} className="search-field-icon" />
                <label htmlFor="history-search" className="visually-hidden">{t('dash.history.search')}</label>
                <input id="history-search" type="search" placeholder={t('dash.history.searchPlaceholder')} value={query} onChange={(e) => { setQuery(e.target.value); if (page !== 1) setPage(1); }} />
              </div>
              <div className="chip-row" role="group" aria-label={t('dash.history.filter')}>
                {['all', 'completed', 'failed', 'processing'].map((s) => (
                  <button key={s} type="button" data-status={s} className={`chip ${status === s ? 'is-active' : ''}`} aria-pressed={status === s} onClick={() => setFilterStatus(s)}>
                    {s === 'all' ? t('dash.all') : t(`status.${s}`)}
                  </button>
                ))}
              </div>
            </div>
            <p className="table-count" aria-live="polite">{t('count.jobs', { count: total })}{history.loading && <> <Spinner size={13} /></>}</p>
            {shown.length === 0 ? <EmptyState art="search" title={t('dash.history.noMatch')} /> : (
              <div className="table-wrap" aria-busy={history.loading || undefined}>
                <table className="data-table responsive-table">
                  <thead><tr><th scope="col">{t('dash.col.tool')}</th><th scope="col">{t('dash.col.file')}</th><th scope="col">{t('dash.col.status')}</th><th scope="col">{t('dash.col.started')}</th><th scope="col">{t('dash.col.duration')}</th></tr></thead>
                  <tbody>
                    {shown.map((j) => (
                      <tr key={j.job_id}>
                        <td data-label={t('dash.col.tool')}><ToolBadge slug={j.tool_slug} name={j.tool_name} /></td>
                        <td data-label={t('dash.col.file')}><span className="truncate" dir="auto" title={operationText(t, j.operation_type)}>{operationText(t, j.operation_type) || '–'}</span>{j.status === 'failed' && j.error_message && <small className="cell-error">{tm(j.error_message)}</small>}</td>
                        <td data-label={t('dash.col.status')}><StatusBadge status={j.status} /></td>
                        <td data-label={t('dash.col.started')}>{formatDateTime(j.created_at)}</td>
                        <td data-label={t('dash.col.duration')}>{duration(j)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ListPager data={data} page={page} onChange={setPage} loading={history.loading} anchorRef={anchor} />
          </>
        )}
      </LoadState>
    </>
  );
}

// ------------------------------------------------------------------ Notifications
// Server-side paging, filters and unread count (T5-03): every notification is reachable and the
// counts cover all of them, not only the rows on screen. Read state is stored on the server.
function Notifications({ unreadCount, onCountChange }) {
  const { t, tm, te } = useI18n();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = usePageParam();
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const anchor = useRef(null);
  const params = useMemo(() => ({ page, per_page: PER_PAGE, filter }), [page, filter]);
  const notifications = useApi('notifications.php', params);
  const data = notifications.data;
  useClampPage(data, page, setPage);
  const list = data?.notifications || [];
  const unread = Number(data?.unread_count ?? unreadCount ?? 0);
  const everEmpty = filter === 'all' && Number(data?.total ?? 0) === 0;
  const filters = [['all', t('dash.all')], ['unread', t('dash.notif.unread')], ['success', t('dash.notif.success')], ['error', t('dash.notif.errors')], ['warning', t('dash.notif.warnings')], ['info', t('dash.notif.info')]];
  const chooseFilter = (v) => { setFilter(v); if (page !== 1) setPage(1); };

  const act = async (body, key) => {
    setBusy(key);
    setMessage(null);
    try {
      const res = await postJson('notifications.php', body);
      onCountChange?.(Number(res.unread_count ?? 0));
      if (body.action === 'read_all') setMessage({ tone: 'success', text: t('dash.notif.allRead') });
      notifications.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: te(err) || t('dash.notif.actionFailed') });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title={t('nav.notifications')}
        description={t('dash.notif.sub')}
        actions={unread > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => act({ action: 'read_all' }, 'all')} disabled={busy !== null} data-testid="notif-read-all">
            {busy === 'all' ? <Spinner size={15} /> : <Icon name="check-circle" size={16} />} {t('dash.notif.markAllRead')}
          </button>
        )}
      />
      {message && <Alert tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <LoadState loading={notifications.loading && !data} error={!data && notifications.error} onRetry={notifications.reload}>
        {everEmpty ? (
          <EmptyState art="notifications" title={t('dash.notif.empty')}>{t('dash.notif.emptyText')}</EmptyState>
        ) : (
          <>
            <div className="table-toolbar" ref={anchor}>
              <div className="chip-row" role="group" aria-label={t('dash.notif.filter')}>
                {filters.map(([v, l]) => (
                  <button key={v} type="button" data-filter={v} className={`chip ${filter === v ? 'is-active' : ''}`} aria-pressed={filter === v} onClick={() => chooseFilter(v)}>{l}</button>
                ))}
              </div>
            </div>
            <p className="table-count" aria-live="polite" data-testid="notif-unread-count">{t('dash.notif.unreadCount', { count: unread })}{notifications.loading && <> <Spinner size={13} /></>}</p>
            {list.length === 0 ? <EmptyState art="notifications" title={t('dash.notif.nothing')} /> : (
              <ul className="notif-list" aria-busy={notifications.loading || undefined}>
                {list.map((n) => {
                  const isRead = Number(n.is_read) === 1;
                  const title = tm(n.title);
                  return (
                    <li key={n.id} className={`notif notif-${n.type} ${isRead ? '' : 'is-unread'}`} data-testid="notif-item">
                      <span className="notif-icon"><Icon name={NOTIF_ICON[n.type] || 'info'} size={20} /></span>
                      <div className="notif-body">
                        <h3 dir="auto">{title}{!isRead && <span className="visually-hidden"> {t('dash.notif.unreadMarker')}</span>}</h3>
                        <p dir="auto">{tm(n.message)}</p>
                        <time dateTime={parseServerDate(n.created_at)?.toISOString()}>{formatRelative(n.created_at)}</time>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm notif-toggle"
                        onClick={() => act({ action: isRead ? 'unread' : 'read', id: n.id }, n.id)}
                        disabled={busy !== null}
                        aria-label={t(isRead ? 'dash.notif.markUnreadLabel' : 'dash.notif.markReadLabel', { title })}
                        data-testid="notif-toggle"
                      >
                        {busy === n.id ? <Spinner size={13} /> : <Icon name={isRead ? 'bell' : 'check'} size={15} />}
                        <span className="notif-toggle-text">{t(isRead ? 'dash.notif.markUnread' : 'dash.notif.markRead')}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <ListPager data={data} page={page} onChange={setPage} loading={notifications.loading} anchorRef={anchor} />
          </>
        )}
      </LoadState>
    </>
  );
}

// ------------------------------------------------------------------ Profile
// Account settings (T5-04): name, password, devices, deletion, plus the confirmation of an
// e-mail change made by an administrator (T5-08). All changes go through the account_* API.
function useNotice() {
  const [notice, setNotice] = useState(null);
  const node = notice && <Alert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Alert>;
  return [node, setNotice];
}

function PendingEmailCard({ user, onDone }) {
  const { t, te } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useNotice();
  const send = async (action) => {
    setBusy(action);
    setNotice(null);
    const pending = user.pending_email;
    try {
      await postJson('account_email.php', action === 'verify' ? { action, code } : { action });
      if (action === 'resend') setNotice({ tone: 'success', text: t('dash.profile.pendingResent', { email: pending }) });
      else onDone(action === 'verify' ? t('dash.profile.pendingConfirmed', { email: pending }) : t('dash.profile.pendingCancelled', { email: user.email }));
    } catch (err) {
      setNotice({ tone: 'error', text: te(err) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="card card-attention settings-wide" aria-labelledby="pending-title" data-testid="pending-email">
      <h2 id="pending-title" className="card-title"><Icon name="mail" size={18} /> {t('dash.profile.pendingTitle')}</h2>
      <p className="card-text">{t('dash.profile.pendingText', { email: user.pending_email, current: user.email })}</p>
      {notice}
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); send('verify'); }}>
        <Field label={t('dash.profile.pendingCode')} htmlFor="pending-code">
          <input id="pending-code" className="input input-code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <button type="submit" className="btn btn-primary" disabled={busy !== null || code.length !== 6}>{busy === 'verify' && <Spinner size={15} />} {t('dash.profile.pendingConfirm')}</button>
      </form>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => send('resend')} disabled={busy !== null}>{busy === 'resend' && <Spinner size={13} />} {t('dash.profile.pendingResend')}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => send('cancel')} disabled={busy !== null}>{busy === 'cancel' && <Spinner size={13} />} {t('dash.profile.pendingCancel')}</button>
      </div>
    </section>
  );
}

function NameForm({ user, onSaved }) {
  const { t, te } = useI18n();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!editing) {
    return <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setName(user.name || ''); setError(null); setEditing(true); }} data-testid="edit-name"><Icon name="pen" size={15} /> {t('dash.profile.editName')}</button>;
  }
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await postJson('account_profile.php', { name });
      setEditing(false);
      onSaved(t('dash.profile.nameSaved'));
    } catch (err) {
      setError(te(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="inline-form" onSubmit={submit}>
      <Field label={t('auth.name')} htmlFor="account-name" error={error}>
        <input id="account-name" className="input" dir="auto" autoComplete="name" maxLength={100} required value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(error) || undefined} />
      </Field>
      <div className="btn-row">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>{busy && <Spinner size={13} />} {t('dash.profile.saveName')}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)} disabled={busy}>{t('common.cancel')}</button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const { t, te } = useI18n();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useNotice();
  const submit = async (e) => {
    e.preventDefault();
    setNotice(null);
    if (next !== confirm) { setNotice({ tone: 'error', text: t('errc.passwords_mismatch') }); return; }
    setBusy(true);
    try {
      await postJson('account_password.php', { current_password: current, new_password: next });
      setCurrent(''); setNext(''); setConfirm('');
      setNotice({ tone: 'success', text: t('dash.profile.passwordChanged') });
    } catch (err) {
      setNotice({ tone: 'error', text: te(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} data-testid="password-form">
      {notice}
      <PasswordField id="pw-current" label={t('dash.profile.currentPassword')} value={current} onChange={setCurrent} autoComplete="current-password" maxLength={72}
        labelAction={<Link to="/forgot-password" className="field-label-link">{t('dash.profile.forgot')}</Link>} />
      <PasswordField id="pw-new" label={t('dash.profile.newPassword')} value={next} onChange={setNext} autoComplete="new-password" minLength={8} maxLength={72} hint={t('auth.passwordHint')} />
      <PasswordField id="pw-confirm" label={t('dash.profile.confirmPassword')} value={confirm} onChange={setConfirm} autoComplete="new-password" minLength={8} maxLength={72} />
      <button type="submit" className="btn btn-primary" disabled={busy || !current || next.length < 8 || !confirm}>{busy ? <Spinner size={15} /> : <Icon name="key" size={16} />} {t('dash.profile.passwordSave')}</button>
      <p className="option-hint option-hint-after">{t('dash.profile.resetText')}</p>
    </form>
  );
}

function Devices() {
  const { t, te } = useI18n();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const sessions = useApi('account_sessions.php');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useNotice();
  const others = Number(sessions.data?.other_sessions ?? 0);
  const signOutOthers = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await postJson('account_sessions.php', {});
      setNotice({ tone: 'success', text: t('dash.profile.signedOutOthers', { count: Number(res.signed_out ?? 0) }) });
      sessions.reload();
    } catch (err) {
      setNotice({ tone: 'error', text: te(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {notice}
      <p className="card-text" data-testid="devices-count">{sessions.data ? t('dash.profile.devicesOther', { count: others }) : <Spinner size={14} />}</p>
      <div className="btn-row">
        <button type="button" className="btn btn-secondary btn-sm" onClick={signOutOthers} disabled={busy || !sessions.data || others === 0} data-testid="sign-out-others">
          {busy ? <Spinner size={13} /> : <Icon name="shield" size={15} />} {t('dash.profile.signOutOthers')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await logout(); navigate('/'); }}><Icon name="log-out" size={15} /> {t('nav.logout')}</button>
      </div>
    </>
  );
}

function DeleteAccount({ user }) {
  const { t, te } = useI18n();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const close = () => { if (!busy) { setOpen(false); setPassword(''); setTyped(''); setError(null); } };
  const matches = typed.trim().toLowerCase() === String(user.email || '').toLowerCase();
  const submit = async () => {
    if (!password || !matches) { setError(t('dash.profile.deleteFields')); return; }
    setBusy(true);
    setError(null);
    try {
      await postJson('account_delete.php', { password, confirm: typed });
      setUser(null);
      navigate('/');
    } catch (err) {
      setError(te(err));
      setBusy(false);
    }
  };
  return (
    <>
      <p className="card-text">{t('dash.profile.deleteText')}</p>
      <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => setOpen(true)} data-testid="delete-account"><Icon name="trash" size={15} /> {t('dash.profile.deleteButton')}</button>
      <ConfirmDialog open={open} title={t('dash.profile.deleteConfirmTitle')} confirmLabel={t('dash.profile.deleteConfirmButton')} busy={busy} onConfirm={submit} onCancel={close}>
        <p>{t('dash.profile.deleteConfirmText')}</p>
        {error && <Alert tone="error">{error}</Alert>}
        <PasswordField id="delete-password" label={t('dash.profile.deletePassword')} value={password} onChange={setPassword} autoComplete="current-password" maxLength={72} />
        <Field label={t('dash.profile.deleteTypeEmail')} htmlFor="delete-email" hint={user.email}>
          <input id="delete-email" className="input" dir="ltr" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} aria-describedby="delete-email-hint" />
        </Field>
      </ConfirmDialog>
    </>
  );
}

function Profile({ user }) {
  const t = useT();
  const { refresh } = useAuth();
  const [notice, setNotice] = useNotice();
  const done = async (text) => { await refresh(); setNotice({ tone: 'success', text }); };
  return (
    <>
      <PageHeader title={t('dash.account')} description={t('dash.profile.sub')} />
      {notice}
      <div className="settings-grid">
        {user.pending_email && <PendingEmailCard user={user} onDone={done} />}
        <section className="card" aria-labelledby="profile-title">
          <h2 id="profile-title" className="card-title">{t('dash.profile.title')}</h2>
          <div className="profile-head">
            <span className="avatar avatar-lg" aria-hidden="true">{(user.name || user.email || '?').trim()[0].toUpperCase()}</span>
            <div className="min-w-0">
              <p className="profile-name" dir="auto">{user.name}</p>
              <p className="profile-email break-all" dir="ltr">{user.email}</p>
            </div>
          </div>
          <dl className="detail-list">
            <div><dt>{t('auth.name')}</dt><dd dir="auto">{user.name}</dd></div>
            <div><dt>{t('auth.email')}</dt><dd className="break-all" dir="ltr">{user.email}</dd></div>
            <div><dt>{t('dash.profile.role')}</dt><dd><span className={`badge ${user.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>{t(`role.${user.role}`)}</span></dd></div>
          </dl>
          <NameForm user={user} onSaved={done} />
        </section>
        <section className="card" aria-labelledby="prefs-title">
          <h2 id="prefs-title" className="card-title">{t('dash.profile.prefs')}</h2>
          <ThemeSegmented name="theme-settings" />
          <p className="option-hint" data-testid="theme-hint">{t('dash.profile.savedHere')}</p>
          <Field label={t('lang.label')}><LanguageSelect /></Field>
          <p className="option-hint" data-testid="language-hint">{t('dash.profile.langHint')}</p>
        </section>
        <section className="card" aria-labelledby="security-title">
          <h2 id="security-title" className="card-title">{t('dash.profile.passwordTitle')}</h2>
          <PasswordForm />
        </section>
        <section className="card" aria-labelledby="devices-title">
          <h2 id="devices-title" className="card-title">{t('dash.profile.devicesTitle')}</h2>
          <Devices />
        </section>
        <section className="card card-danger" aria-labelledby="delete-title">
          <h2 id="delete-title" className="card-title">{t('dash.profile.deleteTitle')}</h2>
          <DeleteAccount user={user} />
        </section>
      </div>
    </>
  );
}

export default function DashboardPage({ section = 'overview' }) {
  const t = useT();
  const { user, isAdmin } = useAuth();
  const meta = SECTIONS[section];
  useDocumentTitle(meta ? t(meta.titleKey) : t('nav.dashboard'), t('meta.desc.dashboard'));
  // Overview, My Files, History and Notifications load their own (paged) data; see usePageParam
  // above. This request only provides the newest notifications for the overview and the server's
  // unread count (over ALL notifications) for the badge.
  const notifications = useApi('notifications.php', OVERVIEW_NOTIF_PARAMS, { enabled: Boolean(meta) });
  const [unreadOverride, setUnreadOverride] = useState(null);
  const serverUnread = notifications.data?.unread_count;
  useEffect(() => { setUnreadOverride(null); }, [serverUnread]); // eslint-disable-line react-hooks/set-state-in-effect
  if (!meta) return <NotFoundPage />;
  const unread = Number(unreadOverride ?? serverUnread ?? 0);
  const nav = [
    { to: '/dashboard', label: t('dash.overview'), icon: 'grid', end: true },
    { to: '/dashboard/files', label: t('nav.myFiles'), icon: 'folder' },
    { to: '/dashboard/history', label: t('nav.history'), icon: 'history' },
    { to: '/dashboard/notifications', label: t('nav.notifications'), icon: 'bell', badge: unread },
    { to: '/dashboard/profile', label: t('dash.account'), icon: 'user' },
  ];
  const footerNav = isAdmin ? [{ to: '/admin', label: t('nav.adminPanel'), icon: 'shield' }] : null;
  return (
    <AppLayout label={t('nav.dashboard')} nav={nav} footerNav={footerNav}>
      {section === 'overview' && <Overview user={user} notifications={notifications} unread={unread} />}
      {section === 'files' && <Files />}
      {section === 'history' && <History />}
      {section === 'notifications' && <Notifications unreadCount={unread} onCountChange={setUnreadOverride} />}
      {section === 'profile' && <Profile user={user} />}
    </AppLayout>
  );
}
