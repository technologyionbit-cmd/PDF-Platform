import { useMemo, useState } from 'react';
import AppLayout, { PageHeader } from '../../layouts/AppLayout';
import Icon from '../../components/common/Icon';
import ToolArt from '../../components/illustrations/ToolArt';
import { Alert, ConfirmDialog, EmptyState, Field, PageLoader, Spinner, StatusBadge } from '../../components/common/ui';
import { ThemeSegmented, LanguageSelect } from '../../components/navigation/Controls';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { Link, useNavigate } from '../../lib/router';
import { postJson } from '../../services/api';
import { secureDownload } from '../../services/download';
import { getTool, POPULAR_TOOL_IDS, toolPath, TOOLS_BY_JOB_SLUG } from '../../config/tools';
import { fileTypeLabel, formatDateTime, formatFileSize, formatRelative, parseServerDate, pluralise } from '../../utils/format';
import NotFoundPage from '../NotFound/NotFoundPage';

const SECTIONS = {
  overview: { title: 'Overview', icon: 'grid' },
  files: { title: 'My files', icon: 'folder' },
  history: { title: 'Processing history', icon: 'history' },
  notifications: { title: 'Notifications', icon: 'bell' },
  profile: { title: 'Account', icon: 'user' },
};

const NOTIF_ICON = { success: 'check-circle', error: 'alert-circle', warning: 'alert-triangle', info: 'info' };

function ToolBadge({ slug, name }) {
  const tool = TOOLS_BY_JOB_SLUG[slug];
  return (
    <span className="tool-badge">
      <span className="tool-badge-art" aria-hidden="true">{tool ? <ToolArt toolId={tool.id} size={30} /> : <Icon name="file" size={16} />}</span>
      <span>{tool ? tool.name : name || slug || 'Tool'}</span>
    </span>
  );
}

function LoadState({ loading, error, onRetry, children }) {
  if (loading) return <PageLoader />;
  if (error) {
    return (
      <Alert tone="error" title="Couldn’t load this page" action={onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>Try again</button>}>
        {error.message}
      </Alert>
    );
  }
  return children;
}

// ------------------------------------------------------------------ Overview
function Overview({ user, files, history, notifications }) {
  const fileList = files.data?.files || [];
  const jobs = history.data?.jobs || [];
  const notes = notifications.data?.notifications || [];
  const storage = fileList.reduce((n, f) => n + Number(f.file_size || 0), 0);
  const completed = jobs.filter((j) => j.status === 'completed').length;
  const failed = jobs.filter((j) => j.status === 'failed').length;
  const unread = notes.filter((n) => Number(n.is_read) !== 1).length;
  const first = (user.name || '').split(/\s+/)[0] || 'there';
  const loading = files.loading || history.loading || notifications.loading;
  return (
    <>
      <PageHeader title={`Hello, ${first}`} description="Here’s what’s happening with your documents." actions={<Link to="/tools" className="btn btn-primary"><Icon name="plus" size={18} /> New task</Link>} />
      {loading && !files.data ? <PageLoader /> : (
        <>
          <div className="stat-grid">
            <Link to="/dashboard/files" className="stat-card">
              <span className="stat-icon"><Icon name="folder" size={20} /></span>
              <span className="stat-value">{fileList.length}</span>
              <span className="stat-label">Files · {formatFileSize(storage)}</span>
            </Link>
            <Link to="/dashboard/history" className="stat-card">
              <span className="stat-icon is-success"><Icon name="check-circle" size={20} /></span>
              <span className="stat-value">{completed}</span>
              <span className="stat-label">Completed jobs</span>
            </Link>
            <Link to="/dashboard/history?status=failed" className="stat-card">
              <span className="stat-icon is-error"><Icon name="alert-circle" size={20} /></span>
              <span className="stat-value">{failed}</span>
              <span className="stat-label">Failed jobs</span>
            </Link>
            <Link to="/dashboard/notifications" className="stat-card">
              <span className="stat-icon is-info"><Icon name="bell" size={20} /></span>
              <span className="stat-value">{unread}</span>
              <span className="stat-label">Unread notifications</span>
            </Link>
          </div>
          <p className="stat-footnote">Job counts cover your most recent processing history.</p>

          <div className="overview-grid">
            <section className="card" aria-labelledby="recent-files">
              <div className="card-head">
                <h2 id="recent-files" className="card-title">Recent files</h2>
                <Link to="/dashboard/files" className="link-arrow">All files <Icon name="arrow-right" size={15} /></Link>
              </div>
              {fileList.length === 0 ? (
                <EmptyState art="files" title="No files yet" action={<Link to="/tools" className="btn btn-secondary btn-sm">Open a tool</Link>}>Processed files appear here.</EmptyState>
              ) : (
                <ul className="mini-list">
                  {fileList.slice(0, 5).map((f) => (
                    <li key={f.id}>
                      <span className="file-chip">{fileTypeLabel(f.mime_type, f.original_name)}</span>
                      <span className="mini-list-main"><span className="truncate">{f.original_name}</span><small>{formatFileSize(f.file_size)} · {formatRelative(f.created_at)}</small></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card" aria-labelledby="recent-activity">
              <div className="card-head">
                <h2 id="recent-activity" className="card-title">Recent activity</h2>
                <Link to="/dashboard/history" className="link-arrow">History <Icon name="arrow-right" size={15} /></Link>
              </div>
              {jobs.length === 0 ? (
                <EmptyState art="history" title="No activity yet">Your processing jobs will be listed here.</EmptyState>
              ) : (
                <ul className="mini-list">
                  {jobs.slice(0, 5).map((j) => (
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
            <h2 id="quick-tools" className="card-title">Quick start</h2>
            <ul className="quick-tools">
              {POPULAR_TOOL_IDS.map((id) => {
                const t = getTool(id);
                return <li key={id}><Link to={toolPath(t)} className="quick-tool"><ToolArt toolId={id} size={56} /><span>{t.name}</span></Link></li>;
              })}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Files
function Files({ files }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [sort, setSort] = useState('newest');
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState(null);
  const [downloading, setDownloading] = useState(null);
  const list = useMemo(() => files.data?.files || [], [files.data]);
  const types = useMemo(() => [...new Set(list.map((f) => fileTypeLabel(f.mime_type, f.original_name)))].sort(), [list]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = list.filter((f) => (!q || String(f.original_name).toLowerCase().includes(q)) && (type === 'all' || fileTypeLabel(f.mime_type, f.original_name) === type));
    const by = {
      newest: (a, b) => (parseServerDate(b.created_at) || 0) - (parseServerDate(a.created_at) || 0),
      oldest: (a, b) => (parseServerDate(a.created_at) || 0) - (parseServerDate(b.created_at) || 0),
      name: (a, b) => String(a.original_name).localeCompare(String(b.original_name)),
      size: (a, b) => Number(b.file_size) - Number(a.file_size),
    }[sort];
    return [...out].sort(by);
  }, [list, query, type, sort]);

  const doDelete = async () => {
    setDeleting(true);
    try {
      await postJson('delete_file.php', { file_id: confirm.id });
      setMessage({ tone: 'success', text: `“${confirm.original_name}” was deleted.` });
      setConfirm(null);
      files.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message || 'Failed to delete file' });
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
      setMessage({ tone: 'error', text: `Download failed: ${err.message}` });
    } finally {
      setDownloading(null);
    }
  };

  return (
    <>
      <PageHeader title="My files" description="Every result you’ve processed. Only you can download these files." />
      {message && <Alert tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <LoadState loading={files.loading && !files.data} error={!files.data && files.error} onRetry={files.reload}>
        {list.length === 0 ? (
          <EmptyState art="files" title="No files uploaded yet" action={<Link to="/tools" className="btn btn-primary">Process your first file</Link>}>
            Files you create with any tool are saved here automatically.
          </EmptyState>
        ) : (
          <>
            <div className="table-toolbar">
              <div className="search-field search-field-sm">
                <Icon name="search" size={17} className="search-field-icon" />
                <label htmlFor="files-search" className="visually-hidden">Search files</label>
                <input id="files-search" type="search" placeholder="Search by file name" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <div className="select-wrap">
                <label htmlFor="files-type" className="visually-hidden">File type</label>
                <select id="files-type" className="select" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="all">All types</option>
                  {types.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="select-wrap">
                <label htmlFor="files-sort" className="visually-hidden">Sort</label>
                <select id="files-sort" className="select" value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="size">Largest first</option>
                </select>
              </div>
            </div>
            <p className="table-count" aria-live="polite">{pluralise(shown.length, 'file')}{shown.length !== list.length ? ` of ${list.length}` : ''}</p>
            {shown.length === 0 ? (
              <EmptyState art="search" title="No files match">Try another name or file type.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="data-table responsive-table">
                  <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col">Created</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
                  <tbody>
                    {shown.map((f) => (
                      <tr key={f.id}>
                        <td data-label="Name"><span className="cell-file"><span className="file-chip">{fileTypeLabel(f.mime_type, f.original_name)}</span><span className="truncate" title={f.original_name}>{f.original_name}</span></span></td>
                        <td data-label="Type">{fileTypeLabel(f.mime_type, f.original_name)}</td>
                        <td data-label="Size">{formatFileSize(f.file_size)}</td>
                        <td data-label="Created">{formatDateTime(f.created_at)}</td>
                        <td className="cell-actions">
                          {f.download_url && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(f)} disabled={downloading === f.id}>
                              {downloading === f.id ? <Spinner size={15} /> : <Icon name="download" size={16} />} Download
                            </button>
                          )}
                          <button type="button" className="icon-btn icon-btn-sm icon-btn-danger" onClick={() => setConfirm(f)} aria-label={`Delete ${f.original_name}`}>
                            <Icon name="trash" size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </LoadState>
      <ConfirmDialog open={Boolean(confirm)} title="Delete this file?" confirmLabel="Delete file" busy={deleting} onConfirm={doDelete} onCancel={() => setConfirm(null)}>
        <p><strong className="break-all">{confirm?.original_name}</strong> will be permanently deleted. This action cannot be undone.</p>
      </ConfirmDialog>
    </>
  );
}

// ------------------------------------------------------------------ History
function History({ history }) {
  const initial = new URLSearchParams(window.location.search).get('status') || 'all';
  const [status, setStatus] = useState(initial);
  const [query, setQuery] = useState('');
  const jobs = history.data?.jobs || [];
  const shown = jobs.filter((j) => (status === 'all' || j.status === status) && (!query.trim() || `${j.tool_name} ${j.operation_type}`.toLowerCase().includes(query.trim().toLowerCase())));
  const duration = (j) => {
    const a = parseServerDate(j.started_at || j.created_at); const b = parseServerDate(j.completed_at);
    if (!a || !b) return '–';
    const s = Math.max(0, Math.round((b - a) / 1000));
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  };
  return (
    <>
      <PageHeader title="Processing history" description="Every job you’ve run, newest first." />
      <LoadState loading={history.loading && !history.data} error={!history.data && history.error} onRetry={history.reload}>
        {jobs.length === 0 ? (
          <EmptyState art="history" title="No processing jobs found" action={<Link to="/tools" className="btn btn-primary">Browse tools</Link>}>Run any tool and the job will show up here.</EmptyState>
        ) : (
          <>
            <div className="table-toolbar">
              <div className="search-field search-field-sm">
                <Icon name="search" size={17} className="search-field-icon" />
                <label htmlFor="history-search" className="visually-hidden">Search history</label>
                <input id="history-search" type="search" placeholder="Search by tool or file" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <div className="chip-row" role="group" aria-label="Filter by status">
                {['all', 'completed', 'failed', 'processing'].map((s) => (
                  <button key={s} type="button" className={`chip ${status === s ? 'is-active' : ''}`} aria-pressed={status === s} onClick={() => setStatus(s)}>
                    {s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <p className="table-count" aria-live="polite">{pluralise(shown.length, 'job')}</p>
            {shown.length === 0 ? <EmptyState art="search" title="No jobs match these filters" /> : (
              <div className="table-wrap">
                <table className="data-table responsive-table">
                  <thead><tr><th scope="col">Tool</th><th scope="col">File</th><th scope="col">Status</th><th scope="col">Started</th><th scope="col">Duration</th></tr></thead>
                  <tbody>
                    {shown.map((j) => (
                      <tr key={j.job_id}>
                        <td data-label="Tool"><ToolBadge slug={j.tool_slug} name={j.tool_name} /></td>
                        <td data-label="File"><span className="truncate" title={j.operation_type}>{j.operation_type || '–'}</span>{j.status === 'failed' && j.error_message && <small className="cell-error">{j.error_message}</small>}</td>
                        <td data-label="Status"><StatusBadge status={j.status} /></td>
                        <td data-label="Started">{formatDateTime(j.created_at)}</td>
                        <td data-label="Duration">{duration(j)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </LoadState>
    </>
  );
}

// ------------------------------------------------------------------ Notifications
function Notifications({ notifications }) {
  const [filter, setFilter] = useState('all');
  const list = notifications.data?.notifications || [];
  const shown = list.filter((n) => filter === 'all' || (filter === 'unread' ? Number(n.is_read) !== 1 : n.type === filter));
  return (
    <>
      <PageHeader title="Notifications" description="Updates about your jobs and messages from the Fileaholic team (latest 50)." />
      <LoadState loading={notifications.loading && !notifications.data} error={!notifications.data && notifications.error} onRetry={notifications.reload}>
        {list.length === 0 ? (
          <EmptyState art="notifications" title="You have no notifications">We’ll let you know here when something needs your attention.</EmptyState>
        ) : (
          <>
            <div className="chip-row" role="group" aria-label="Filter notifications">
              {[['all', 'All'], ['unread', 'Unread'], ['success', 'Success'], ['error', 'Errors'], ['warning', 'Warnings'], ['info', 'Info']].map(([v, l]) => (
                <button key={v} type="button" className={`chip ${filter === v ? 'is-active' : ''}`} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>
              ))}
            </div>
            {shown.length === 0 ? <EmptyState art="notifications" title="Nothing here" /> : (
              <ul className="notif-list">
                {shown.map((n) => (
                  <li key={n.id} className={`notif notif-${n.type} ${Number(n.is_read) === 1 ? '' : 'is-unread'}`}>
                    <span className="notif-icon"><Icon name={NOTIF_ICON[n.type] || 'info'} size={20} /></span>
                    <div className="notif-body">
                      <h3>{n.title}{Number(n.is_read) !== 1 && <span className="visually-hidden"> (unread)</span>}</h3>
                      <p>{n.message}</p>
                      <time dateTime={parseServerDate(n.created_at)?.toISOString()}>{formatRelative(n.created_at)}</time>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </LoadState>
    </>
  );
}

// ------------------------------------------------------------------ Profile
function Profile({ user }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="Account" description="Your profile and preferences." />
      <div className="settings-grid">
        <section className="card" aria-labelledby="profile-title">
          <h2 id="profile-title" className="card-title">Profile</h2>
          <div className="profile-head">
            <span className="avatar avatar-lg" aria-hidden="true">{(user.name || user.email || '?').trim()[0].toUpperCase()}</span>
            <div>
              <p className="profile-name">{user.name}</p>
              <p className="profile-email">{user.email}</p>
            </div>
          </div>
          <dl className="detail-list">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd className="break-all">{user.email}</dd></div>
            <div><dt>Role</dt><dd><span className={`badge ${user.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>{user.role}</span></dd></div>
          </dl>
        </section>
        <section className="card" aria-labelledby="prefs-title">
          <h2 id="prefs-title" className="card-title">Preferences</h2>
          <ThemeSegmented name="theme-settings" />
          <p className="option-hint">Saved in this browser.</p>
          <Field label="Language"><LanguageSelect /></Field>
          <p className="option-hint">Arabic, French and Spanish are coming soon.</p>
        </section>
        <section className="card" aria-labelledby="security-title">
          <h2 id="security-title" className="card-title">Security</h2>
          <p className="card-text">To change your password, we’ll email you a reset code.</p>
          <Link to="/forgot-password" className="btn btn-secondary"><Icon name="key" size={17} /> Reset password</Link>
          <div className="divider" />
          <p className="card-text">Signed in on this browser.</p>
          <button type="button" className="btn btn-ghost" onClick={async () => { await logout(); navigate('/'); }}><Icon name="log-out" size={17} /> Log out</button>
        </section>
      </div>
    </>
  );
}

export default function DashboardPage({ section = 'overview' }) {
  const { user, isAdmin } = useAuth();
  const meta = SECTIONS[section];
  useDocumentTitle(meta ? meta.title : 'Dashboard');
  const needFiles = section === 'overview' || section === 'files';
  const needHistory = section === 'overview' || section === 'history';
  const files = useApi('my_files.php', null, { enabled: Boolean(meta) && needFiles });
  const history = useApi('history.php', null, { enabled: Boolean(meta) && needHistory });
  const notifications = useApi('notifications.php', null, { enabled: Boolean(meta) });
  if (!meta) return <NotFoundPage />;
  const unread = (notifications.data?.notifications || []).filter((n) => Number(n.is_read) !== 1).length;
  const nav = [
    { to: '/dashboard', label: 'Overview', icon: 'grid', end: true },
    { to: '/dashboard/files', label: 'My files', icon: 'folder' },
    { to: '/dashboard/history', label: 'History', icon: 'history' },
    { to: '/dashboard/notifications', label: 'Notifications', icon: 'bell', badge: unread },
    { to: '/dashboard/profile', label: 'Account', icon: 'user' },
  ];
  const footerNav = isAdmin ? [{ to: '/admin', label: 'Admin panel', icon: 'shield' }] : null;
  return (
    <AppLayout label="Dashboard" nav={nav} footerNav={footerNav}>
      {section === 'overview' && <Overview user={user} files={files} history={history} notifications={notifications} />}
      {section === 'files' && <Files files={files} />}
      {section === 'history' && <History history={history} />}
      {section === 'notifications' && <Notifications notifications={notifications} />}
      {section === 'profile' && <Profile user={user} />}
    </AppLayout>
  );
}
