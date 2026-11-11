/*
 * Admin panel. Every request goes to the existing admin_*.php endpoints, which
 * enforce requireAdmin() on the server; the UI checks are for navigation only.
 */
import { useEffect, useState } from 'react';
import AppLayout, { PageHeader } from '../../layouts/AppLayout';
import Icon from '../../components/common/Icon';
import { Alert, ConfirmDialog, EmptyState, Field, Modal, PageLoader, Pagination, Spinner, StatusBadge } from '../../components/common/ui';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import useDocumentTitle from '../../hooks/useDocumentTitle';
import { getJson, postJson } from '../../services/api';
import { Link } from '../../lib/router';
import { fileTypeLabel, formatDateTime, formatFileSize } from '../../utils/format';
import NotFoundPage from '../NotFound/NotFoundPage';

const SECTIONS = {
  overview: 'Admin overview',
  users: 'Users',
  'audit-logs': 'Audit logs',
  notifications: 'Notifications',
};

const isActive = (u) => Number(u.is_active ?? 1) === 1;

function ErrorBox({ error, onRetry }) {
  return (
    <Alert tone="error" title={error.status === 403 ? 'Access denied' : 'Couldn’t load data'} action={onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>Try again</button>}>
      {error.status === 403 ? 'Access denied. Admin privileges required.' : error.message}
    </Alert>
  );
}

// ------------------------------------------------------------------ Overview
function Overview() {
  const stats = useApi('admin_stats.php');
  const s = stats.data?.stats;
  const cards = s ? [
    { label: 'Total users', value: s.users_count, icon: 'users', to: '/admin/users' },
    { label: 'Admins', value: s.admin_count, icon: 'shield', to: '/admin/users' },
    { label: 'Regular users', value: s.regular_users_count, icon: 'user', to: '/admin/users' },
    { label: 'Files', value: s.files_count, icon: 'folder' },
    { label: 'Processing jobs', value: s.processing_jobs_count, icon: 'history' },
  ] : [];
  return (
    <>
      <PageHeader title="Admin overview" description="Platform totals from the database." />
      {stats.loading && !s ? <PageLoader /> : stats.error ? <ErrorBox error={stats.error} onRetry={stats.reload} /> : (
        <>
          <div className="stat-grid stat-grid-5">
            {cards.map((c) => {
              const inner = (
                <>
                  <span className="stat-icon"><Icon name={c.icon} size={20} /></span>
                  <span className="stat-value">{c.value ?? '–'}</span>
                  <span className="stat-label">{c.label}</span>
                </>
              );
              return c.to ? <Link key={c.label} to={c.to} className="stat-card">{inner}</Link> : <div key={c.label} className="stat-card">{inner}</div>;
            })}
          </div>
          <div className="admin-links">
            <Link to="/admin/users" className="card admin-link"><Icon name="users" size={22} /><span><strong>Manage users</strong><small>Search, roles, access and details</small></span><Icon name="chevron-right" size={18} /></Link>
            <Link to="/admin/audit-logs" className="card admin-link"><Icon name="file-text" size={22} /><span><strong>Audit logs</strong><small>Every administrative change</small></span><Icon name="chevron-right" size={18} /></Link>
            <Link to="/admin/notifications" className="card admin-link"><Icon name="bell" size={22} /><span><strong>Notifications</strong><small>Send and review user notifications</small></span><Icon name="chevron-right" size={18} /></Link>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ User details modal
function UserDetails({ userId, currentUserId, onClose, onChanged }) {
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', role: 'user', is_active: 1 });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  const load = async () => {
    setError('');
    try {
      setDetails(await getJson('admin_user_details.php', { user_id: userId }));
    } catch (err) {
      setError(err.message || 'Failed to fetch user details');
    }
  };
  // Fetch on open / when the user changes; state is set after the response.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [userId]);

  const startEdit = () => {
    const u = details.user;
    setForm({ name: u.name || '', email: u.email || '', role: u.role || 'user', is_active: isActive(u) ? 1 : 0 });
    setEditing(true);
    setError('');
    setSaved('');
  };
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await postJson('admin_update_user.php', { user_id: details.user.id, ...form });
      setEditing(false);
      setSaved('User updated successfully.');
      await load();
      onChanged();
    } catch (err) {
      setError(err.message || 'Failed to update user.');
    } finally {
      setSaving(false);
    }
  };
  const u = details?.user;
  const self = u && String(u.id) === String(currentUserId);
  return (
    <Modal
      open
      size="lg"
      title={editing ? 'Edit user' : 'User details'}
      onClose={saving ? undefined : onClose}
      footer={u && (editing ? (
        <>
          <button type="button" className="btn btn-secondary" onClick={() => { setEditing(false); setError(''); }} disabled={saving}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={16} />} Save changes</button>
        </>
      ) : (
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" onClick={startEdit}><Icon name="pen" size={16} /> Edit user</button>
        </>
      ))}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">{saved}</Alert>}
      {!details && !error && <PageLoader label="Loading user details…" />}
      {u && editing && (
        <div className="form-grid">
          <Field label="Name" htmlFor="eu-name"><input id="eu-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email" htmlFor="eu-email"><input id="eu-email" type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Role" htmlFor="eu-role" hint={self ? 'The server may refuse changes to your own role.' : undefined}>
            <select id="eu-role" className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
          <Field label="Status" htmlFor="eu-status">
            <select id="eu-status" className="select" value={form.is_active} onChange={(e) => setForm({ ...form, is_active: parseInt(e.target.value, 10) })}>
              <option value={1}>Active</option>
              <option value={0}>Disabled</option>
            </select>
          </Field>
        </div>
      )}
      {u && !editing && (
        <>
          <dl className="detail-list detail-list-2">
            <div><dt>Name</dt><dd>{u.name}</dd></div>
            <div><dt>Email</dt><dd className="break-all">{u.email}</dd></div>
            <div><dt>Role</dt><dd><span className={`badge ${u.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>{u.role}</span></dd></div>
            <div><dt>Status</dt><dd><span className={`badge ${isActive(u) ? 'badge-success' : 'badge-error'}`}>{isActive(u) ? 'Active' : 'Disabled'}</span></dd></div>
            <div><dt>Created</dt><dd>{formatDateTime(u.created_at)}</dd></div>
            <div><dt>Email verified</dt><dd>{Number(u.email_verified) === 1 ? 'Yes' : 'No'}</dd></div>
          </dl>
          <div className="stat-grid stat-grid-3 stat-grid-sm">
            <div className="stat-card"><span className="stat-value">{details.stats?.files_count ?? 0}</span><span className="stat-label">Files</span></div>
            <div className="stat-card"><span className="stat-value">{details.stats?.jobs_count ?? 0}</span><span className="stat-label">Processing jobs</span></div>
            <div className="stat-card"><span className="stat-value">{details.stats?.notifications_count ?? 0}</span><span className="stat-label">Notifications</span></div>
          </div>
          <h3 className="modal-subtitle">Recent files</h3>
          {details.files?.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">File name</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col">Date</th></tr></thead>
                <tbody>{details.files.map((f) => <tr key={f.id}><td className="break-all">{f.original_name}</td><td>{fileTypeLabel(f.mime_type, f.original_name)}</td><td>{formatFileSize(f.file_size)}</td><td>{formatDateTime(f.created_at)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="muted">No files found.</p>}
          <h3 className="modal-subtitle">Recent processing</h3>
          {details.jobs?.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">Operation</th><th scope="col">Status</th><th scope="col">Date</th><th scope="col">Error</th></tr></thead>
                <tbody>{details.jobs.map((j) => <tr key={j.id}><td className="break-all">{j.operation_type}</td><td><StatusBadge status={j.status} /></td><td>{formatDateTime(j.created_at)}</td><td>{j.error_message || '–'}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="muted">No processing jobs found.</p>}
        </>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ Users
function Users({ currentUser }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [input, setInput] = useState('');
  const users = useApi('admin_users.php', { page, limit: 10, search });
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [confirm, setConfirm] = useState(null); // { type: 'role'|'toggle', user }
  const [detailsId, setDetailsId] = useState(null);
  const list = users.data?.users || [];
  const pg = users.data?.pagination;

  const act = async () => {
    const { type, user: u } = confirm;
    setBusy(u.id);
    setMessage(null);
    try {
      if (type === 'role') {
        await postJson('admin_update_role.php', { user_id: u.id, role: u.role === 'admin' ? 'user' : 'admin' });
        setMessage({ tone: 'success', text: 'User role updated successfully.' });
      } else {
        const next = !isActive(u);
        await postJson('admin_toggle_user.php', { user_id: u.id, is_active: next });
        setMessage({ tone: 'success', text: `User ${next ? 'enabled' : 'disabled'} successfully.` });
      }
      users.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: err.status === 403 ? 'You do not have permission to perform this action.' : err.message });
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  return (
    <>
      <PageHeader title="Users" description={pg ? `${pg.total} registered ${pg.total === 1 ? 'user' : 'users'}` : 'Registered users'} />
      {message && <Alert tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <form className="table-toolbar" role="search" onSubmit={(e) => { e.preventDefault(); setSearch(input.trim()); setPage(1); }}>
        <div className="search-field search-field-sm">
          <Icon name="search" size={17} className="search-field-icon" />
          <label htmlFor="user-search" className="visually-hidden">Search users</label>
          <input id="user-search" type="search" placeholder="Search by name or email" value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-sm">Search</button>
        {search && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setInput(''); setSearch(''); setPage(1); }}>Clear</button>}
      </form>
      {users.error ? <ErrorBox error={users.error} onRetry={users.reload} /> : users.loading && !users.data ? <PageLoader /> : list.length === 0 ? (
        <EmptyState art="users" title="No users found">{search ? `Nothing matches “${search}”.` : ''}</EmptyState>
      ) : (
        <div className={`table-wrap ${users.loading ? 'is-loading' : ''}`}>
          <table className="data-table responsive-table">
            <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {list.map((u) => {
                const self = String(currentUser?.id) === String(u.id);
                return (
                  <tr key={u.id}>
                    <td data-label="User">
                      <span className="cell-user">
                        <span className="avatar avatar-sm" aria-hidden="true">{(u.name || u.email || '?').trim()[0].toUpperCase()}</span>
                        <span className="cell-user-text"><strong>{u.name}{self && <span className="badge badge-neutral badge-xs">You</span>}</strong><small className="break-all">{u.email} · ID {u.id}</small></span>
                      </span>
                    </td>
                    <td data-label="Role"><span className={`badge ${u.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>{u.role}</span></td>
                    <td data-label="Status"><span className={`badge ${isActive(u) ? 'badge-success' : 'badge-error'}`}>{isActive(u) ? 'Active' : 'Disabled'}</span></td>
                    <td data-label="Joined">{formatDateTime(u.created_at)}</td>
                    <td className="cell-actions">
                      {!self && (
                        <>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busy === u.id} onClick={() => setConfirm({ type: 'role', user: u })}>
                            {busy === u.id ? 'Updating...' : u.role === 'admin' ? 'Make User' : 'Make Admin'}
                          </button>
                          <button type="button" className={`btn btn-sm ${isActive(u) ? 'btn-danger-soft' : 'btn-success-soft'}`} disabled={busy === u.id} onClick={() => setConfirm({ type: 'toggle', user: u })}>
                            {isActive(u) ? 'Disable' : 'Enable'}
                          </button>
                        </>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetailsId(u.id)}>View Details</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pg && list.length > 0 && <Pagination page={pg.page} totalPages={pg.total_pages} total={pg.total} noun="users" onChange={setPage} disabled={users.loading} />}
      <ConfirmDialog
        open={Boolean(confirm)}
        busy={Boolean(busy)}
        tone={confirm?.type === 'toggle' && isActive(confirm.user) ? 'danger' : 'primary'}
        title={confirm?.type === 'role' ? (confirm.user.role === 'admin' ? 'Remove admin rights?' : 'Make this user an admin?') : confirm && isActive(confirm.user) ? 'Disable this account?' : 'Enable this account?'}
        confirmLabel={confirm?.type === 'role' ? (confirm.user.role === 'admin' ? 'Make User' : 'Make Admin') : confirm && isActive(confirm.user) ? 'Disable' : 'Enable'}
        onConfirm={act}
        onCancel={() => setConfirm(null)}
      >
        {confirm && (
          <p>
            <strong className="break-all">{confirm.user.name} ({confirm.user.email})</strong>{' '}
            {confirm.type === 'role'
              ? (confirm.user.role === 'admin' ? 'will lose access to the admin panel.' : 'will get full access to the admin panel.')
              : isActive(confirm.user) ? 'will be signed out and can no longer log in.' : 'will be able to log in again.'}
            {' '}This change is recorded in the audit log.
          </p>
        )}
      </ConfirmDialog>
      {detailsId && <UserDetails userId={detailsId} currentUserId={currentUser?.id} onClose={() => setDetailsId(null)} onChanged={users.reload} />}
    </>
  );
}

// ------------------------------------------------------------------ Audit logs
const ACTIONS = ['role_change', 'disable_user', 'enable_user', 'update_user_name', 'update_user_email'];

function prettyDetails(raw) {
  if (!raw) return '–';
  try {
    const obj = JSON.parse(raw);
    return Object.entries(obj).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n');
  } catch {
    return String(raw);
  }
}

function AuditLogs() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const logs = useApi('admin_audit_logs.php', { page, limit: 10, action });
  const list = logs.data?.logs || [];
  const pg = logs.data?.pagination;
  return (
    <>
      <PageHeader title="Audit logs" description="A record of every administrative change." />
      <div className="table-toolbar">
        <div className="select-wrap">
          <label htmlFor="audit-action" className="field-label-inline">Action</label>
          <select id="audit-action" className="select" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">All actions</option>
            {ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>
      {logs.error ? <ErrorBox error={logs.error} onRetry={logs.reload} /> : logs.loading && !logs.data ? <PageLoader label="Loading audit logs…" /> : list.length === 0 ? (
        <EmptyState art="history" title="No audit logs found" />
      ) : (
        <div className={`table-wrap ${logs.loading ? 'is-loading' : ''}`}>
          <table className="data-table responsive-table">
            <thead><tr><th scope="col">When</th><th scope="col">Admin</th><th scope="col">Action</th><th scope="col">Target user</th><th scope="col">Details</th></tr></thead>
            <tbody>
              {list.map((log) => (
                <tr key={log.id}>
                  <td data-label="When">{formatDateTime(log.created_at)}</td>
                  <td data-label="Admin">{log.admin_name || log.admin_email || `ID: ${log.admin_id}`}</td>
                  <td data-label="Action"><span className="badge badge-neutral mono">{log.action}</span></td>
                  <td data-label="Target user">{log.target_user_name || log.target_user_email || (log.target_user_id ? `ID: ${log.target_user_id}` : 'System')}</td>
                  <td data-label="Details"><pre className="details-pre">{prettyDetails(log.details)}</pre></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pg && list.length > 0 && <Pagination page={pg.page} totalPages={pg.total_pages} total={pg.total} noun="log entries" onChange={setPage} disabled={logs.loading} />}
    </>
  );
}

// ------------------------------------------------------------------ Notifications
function AdminNotifications() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const [userId, setUserId] = useState('');
  const notes = useApi('admin_notifications.php', { page, limit: 20, type, user_id: userId });
  const list = notes.data?.notifications || [];
  const pg = notes.data?.pagination;
  const [form, setForm] = useState({ user_id: '', title: '', message: '', type: 'info' });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sendOk, setSendOk] = useState('');

  const send = async (e) => {
    e.preventDefault();
    setSendError('');
    setSendOk('');
    if (!form.user_id || parseInt(form.user_id, 10) <= 0) return setSendError('User ID must be a positive integer.');
    if (!form.title.trim()) return setSendError('Title cannot be empty.');
    if (form.title.length > 150) return setSendError('Title cannot exceed 150 characters.');
    if (!form.message.trim()) return setSendError('Message cannot be empty.');
    setSending(true);
    try {
      await postJson('admin_create_notification.php', { user_id: parseInt(form.user_id, 10), title: form.title, message: form.message, type: form.type });
      setSendOk('Notification sent successfully.');
      setForm({ user_id: '', title: '', message: '', type: 'info' });
      notes.reload();
    } catch (err) {
      setSendError(err.status === 404 ? 'User not found.' : err.message || 'Failed to send notification.');
    } finally {
      setSending(false);
    }
    return undefined;
  };

  return (
    <>
      <PageHeader title="Notifications" description="Send a notification to a user and review everything that has been sent." />
      <section className="card" aria-labelledby="send-title">
        <h2 id="send-title" className="card-title"><Icon name="send" size={18} /> Send notification</h2>
        {sendError && <Alert tone="error">{sendError}</Alert>}
        {sendOk && <Alert tone="success">{sendOk}</Alert>}
        <form onSubmit={send} className="form-grid form-grid-3">
          <Field label="User ID" htmlFor="sn-user"><input id="sn-user" type="number" min="1" className="input" value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })} required /></Field>
          <Field label="Title" htmlFor="sn-title" hint={`${form.title.length}/150`}><input id="sn-title" className="input" maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <Field label="Type" htmlFor="sn-type">
            <select id="sn-type" className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="info">Info</option><option value="success">Success</option><option value="warning">Warning</option><option value="error">Error</option>
            </select>
          </Field>
          <Field label="Message" htmlFor="sn-message" className="span-all"><textarea id="sn-message" className="input textarea" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required /></Field>
          <div className="span-all"><button type="submit" className="btn btn-primary" disabled={sending}>{sending ? <Spinner size={16} /> : <Icon name="send" size={16} />} {sending ? 'Sending...' : 'Send Notification'}</button></div>
        </form>
      </section>

      <div className="table-toolbar">
        <div className="select-wrap">
          <label htmlFor="an-type" className="field-label-inline">Type</label>
          <select id="an-type" className="select" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option><option value="success">Success</option><option value="error">Error</option><option value="info">Info</option><option value="warning">Warning</option>
          </select>
        </div>
        <div className="select-wrap">
          <label htmlFor="an-user" className="field-label-inline">User ID</label>
          <input id="an-user" type="number" min="1" className="input input-narrow" placeholder="Any" value={userId} onChange={(e) => { setUserId(e.target.value); setPage(1); }} />
        </div>
      </div>
      {notes.error ? <ErrorBox error={notes.error} onRetry={notes.reload} /> : notes.loading && !notes.data ? <PageLoader label="Loading notifications…" /> : list.length === 0 ? (
        <EmptyState art="notifications" title="No notifications found" />
      ) : (
        <div className={`table-wrap ${notes.loading ? 'is-loading' : ''}`}>
          <table className="data-table responsive-table">
            <thead><tr><th scope="col">When</th><th scope="col">User</th><th scope="col">Notification</th><th scope="col">Type</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {list.map((n) => (
                <tr key={n.id}>
                  <td data-label="When">{formatDateTime(n.created_at)}</td>
                  <td data-label="User">{n.user_name || n.user_email || (n.user_id ? `ID: ${n.user_id}` : 'Unknown User')}</td>
                  <td data-label="Notification"><strong>{n.title}</strong><small className="cell-sub">{n.message}</small></td>
                  <td data-label="Type"><span className={`badge badge-${n.type === 'info' ? 'primary' : n.type}`}>{n.type}</span></td>
                  <td data-label="Status">{Number(n.is_read ?? 0) === 1 ? <span className="badge badge-neutral">Read</span> : <span className="badge badge-warning">Unread</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pg && list.length > 0 && <Pagination page={pg.page} totalPages={pg.total_pages} total={pg.total} noun="notifications" onChange={setPage} disabled={notes.loading} />}
    </>
  );
}

export default function AdminPage({ section = 'overview' }) {
  const { user } = useAuth();
  const title = SECTIONS[section];
  useDocumentTitle(title || 'Admin');
  if (!title) return <NotFoundPage />;
  const nav = [
    { to: '/admin', label: 'Overview', icon: 'grid', end: true },
    { to: '/admin/users', label: 'Users', icon: 'users' },
    { to: '/admin/audit-logs', label: 'Audit logs', icon: 'file-text' },
    { to: '/admin/notifications', label: 'Notifications', icon: 'bell' },
  ];
  return (
    <AppLayout label="Admin" nav={nav} footerNav={[{ to: '/dashboard', label: 'Back to dashboard', icon: 'arrow-left' }]}>
      {section === 'overview' && <Overview />}
      {section === 'users' && <Users currentUser={user} />}
      {section === 'audit-logs' && <AuditLogs />}
      {section === 'notifications' && <AdminNotifications />}
    </AppLayout>
  );
}
