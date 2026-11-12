/*
 * Admin panel. Every request goes to the existing admin_*.php endpoints, which
 * enforce requireAdmin() on the server; the UI checks are for navigation only.
 * Audit-log action codes (role_change…) are shown as codes with a translated label.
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
import { fileTypeLabel, formatDateTime, formatFileSize, formatNumber } from '../../utils/format';
import { useI18n, useT } from '../../i18n';
import { operationText } from '../../i18n/tools';
import NotFoundPage from '../NotFound/NotFoundPage';

const SECTIONS = {
  overview: 'admin.overview.title',
  users: 'admin.users.title',
  'audit-logs': 'admin.audit.title',
  notifications: 'nav.notifications',
};

const isActive = (u) => Number(u.is_active ?? 1) === 1;
// Deleted (anonymised) accounts are kept for audit integrity and can no longer be changed (T5-19).
const isDeleted = (u) => Boolean(u?.deleted_at);
function StatusPill({ user: u }) {
  const t = useT();
  if (isDeleted(u)) return <span className="badge badge-neutral">{t('admin.users.deletedBadge')}</span>;
  return <span className={`badge ${isActive(u) ? 'badge-success' : 'badge-error'}`}>{isActive(u) ? t('admin.active') : t('admin.disabled')}</span>;
}

function ErrorBox({ error, onRetry }) {
  const { t, te } = useI18n();
  return (
    <Alert tone="error" title={error.status === 403 ? t('admin.denied') : t('dash.loadError')} action={onRetry && <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>{t('error.retry')}</button>}>
      {error.status === 403 ? t('admin.deniedText') : te(error)}
    </Alert>
  );
}

// ------------------------------------------------------------------ Overview
function Overview() {
  const t = useT();
  const stats = useApi('admin_stats.php');
  const s = stats.data?.stats;
  const cards = s ? [
    { label: t('admin.stat.users'), value: s.users_count, icon: 'users', to: '/admin/users' },
    { label: t('admin.stat.admins'), value: s.admin_count, icon: 'shield', to: '/admin/users' },
    { label: t('admin.stat.regular'), value: s.regular_users_count, icon: 'user', to: '/admin/users' },
    { label: t('admin.stat.files'), value: s.files_count, icon: 'folder' },
    { label: t('admin.stat.jobs'), value: s.processing_jobs_count, icon: 'history' },
  ] : [];
  return (
    <>
      <PageHeader title={t('admin.overview.title')} description={t('admin.overview.sub')} />
      {stats.loading && !s ? <PageLoader /> : stats.error ? <ErrorBox error={stats.error} onRetry={stats.reload} /> : (
        <>
          <div className="stat-grid stat-grid-5">
            {cards.map((c) => {
              const inner = (
                <>
                  <span className="stat-icon"><Icon name={c.icon} size={20} /></span>
                  <span className="stat-value">{c.value !== undefined && c.value !== null ? formatNumber(c.value) : '–'}</span>
                  <span className="stat-label">{c.label}</span>
                </>
              );
              return c.to ? <Link key={c.label} to={c.to} className="stat-card">{inner}</Link> : <div key={c.label} className="stat-card">{inner}</div>;
            })}
          </div>
          <div className="admin-links">
            <Link to="/admin/users" className="card admin-link"><Icon name="users" size={22} /><span><strong>{t('admin.link.users')}</strong><small>{t('admin.link.usersText')}</small></span><Icon name="chevron-right" size={18} /></Link>
            <Link to="/admin/audit-logs" className="card admin-link"><Icon name="file-text" size={22} /><span><strong>{t('admin.audit.title')}</strong><small>{t('admin.link.auditText')}</small></span><Icon name="chevron-right" size={18} /></Link>
            <Link to="/admin/notifications" className="card admin-link"><Icon name="bell" size={22} /><span><strong>{t('nav.notifications')}</strong><small>{t('admin.link.notifText')}</small></span><Icon name="chevron-right" size={18} /></Link>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ User details modal
function UserDetails({ userId, currentUserId, onClose, onChanged }) {
  const { t, tm, te } = useI18n();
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
      setError(te(err) || t('admin.details.loadFailed'));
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
      const res = await postJson('admin_update_user.php', { user_id: details.user.id, ...form });
      setEditing(false);
      // T5-08: a changed address is pending until the user confirms it.
      setSaved(res.email_sent === true ? t('admin.details.emailPendingSaved') : res.email_sent === false ? t('admin.details.emailPendingFailed') : t('admin.details.updated'));
      await load();
      onChanged();
    } catch (err) {
      setError(te(err) || t('admin.details.updateFailed'));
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
      title={editing ? t('admin.details.editTitle') : t('admin.details.title')}
      onClose={saving ? undefined : onClose}
      footer={u && (editing ? (
        <>
          <button type="button" className="btn btn-secondary" onClick={() => { setEditing(false); setError(''); }} disabled={saving}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner size={16} />} {t('admin.details.save')}</button>
        </>
      ) : (
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('common.close')}</button>
          {!isDeleted(u) && <button type="button" className="btn btn-primary" onClick={startEdit}><Icon name="pen" size={16} /> {t('admin.details.edit')}</button>}
        </>
      ))}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">{saved}</Alert>}
      {!details && !error && <PageLoader label={t('admin.details.loading')} />}
      {u && editing && (
        <div className="form-grid">
          <Field label={t('auth.name')} htmlFor="eu-name"><input id="eu-name" className="input" dir="auto" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label={t('auth.email')} htmlFor="eu-email" hint={t('admin.details.emailHint')}><input id="eu-email" type="email" dir="ltr" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-describedby="eu-email-hint" /></Field>
          <Field label={t('dash.profile.role')} htmlFor="eu-role" hint={self ? t('admin.details.selfRole') : undefined}>
            <select id="eu-role" className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="user">{t('role.user')}</option>
              <option value="admin">{t('role.admin')}</option>
            </select>
          </Field>
          <Field label={t('dash.col.status')} htmlFor="eu-status">
            <select id="eu-status" className="select" value={form.is_active} onChange={(e) => setForm({ ...form, is_active: parseInt(e.target.value, 10) })}>
              <option value={1}>{t('admin.active')}</option>
              <option value={0}>{t('admin.disabled')}</option>
            </select>
          </Field>
        </div>
      )}
      {u && !editing && (
        <>
          {isDeleted(u) && <Alert tone="info">{t('admin.details.deletedNote')}</Alert>}
          <dl className="detail-list detail-list-2">
            <div><dt>{t('auth.name')}</dt><dd dir="auto">{u.name}</dd></div>
            <div><dt>{t('auth.email')}</dt><dd className="break-all" dir="ltr">{u.email}</dd></div>
            {u.pending_email && <div data-testid="admin-pending-email"><dt>{t('admin.details.pendingEmail')}</dt><dd className="break-all" dir="ltr">{u.pending_email}</dd></div>}
            <div><dt>{t('dash.profile.role')}</dt><dd><span className={`badge ${u.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>{t(`role.${u.role}`)}</span></dd></div>
            <div><dt>{t('dash.col.status')}</dt><dd><StatusPill user={u} /></dd></div>
            <div><dt>{t('dash.col.created')}</dt><dd>{formatDateTime(u.created_at)}</dd></div>
            <div><dt>{t('admin.details.verified')}</dt><dd>{Number(u.email_verified) === 1 ? t('common.yes') : t('common.no')}</dd></div>
          </dl>
          <div className="stat-grid stat-grid-3 stat-grid-sm">
            <div className="stat-card"><span className="stat-value">{formatNumber(details.stats?.files_count ?? 0)}</span><span className="stat-label">{t('admin.stat.files')}</span></div>
            <div className="stat-card"><span className="stat-value">{formatNumber(details.stats?.jobs_count ?? 0)}</span><span className="stat-label">{t('admin.stat.jobs')}</span></div>
            <div className="stat-card"><span className="stat-value">{formatNumber(details.stats?.notifications_count ?? 0)}</span><span className="stat-label">{t('nav.notifications')}</span></div>
          </div>
          <h3 className="modal-subtitle">{t('admin.details.recentFiles')}</h3>
          {details.files?.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">{t('dash.col.name')}</th><th scope="col">{t('dash.col.type')}</th><th scope="col">{t('dash.col.size')}</th><th scope="col">{t('dash.col.date')}</th></tr></thead>
                <tbody>{details.files.map((f) => <tr key={f.id}><td className="break-all" dir="auto">{f.original_name}</td><td>{fileTypeLabel(f.mime_type, f.original_name)}</td><td>{formatFileSize(f.file_size)}</td><td>{formatDateTime(f.created_at)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="muted">{t('admin.details.noFiles')}</p>}
          <h3 className="modal-subtitle">{t('admin.details.recentJobs')}</h3>
          {details.jobs?.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">{t('admin.details.operation')}</th><th scope="col">{t('dash.col.status')}</th><th scope="col">{t('dash.col.date')}</th><th scope="col">{t('admin.details.error')}</th></tr></thead>
                <tbody>{details.jobs.map((j) => <tr key={j.id}><td className="break-all" dir="auto">{operationText(t, j.operation_type)}</td><td><StatusBadge status={j.status} /></td><td>{formatDateTime(j.created_at)}</td><td>{j.error_message ? tm(j.error_message) : '–'}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="muted">{t('admin.details.noJobs')}</p>}
        </>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ Users
function Users({ currentUser }) {
  const { t, te } = useI18n();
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
        setMessage({ tone: 'success', text: t('admin.users.roleUpdated') });
      } else {
        const next = !isActive(u);
        await postJson('admin_toggle_user.php', { user_id: u.id, is_active: next });
        setMessage({ tone: 'success', text: next ? t('admin.users.enabled') : t('admin.users.disabledMsg') });
      }
      users.reload();
    } catch (err) {
      setMessage({ tone: 'error', text: err.status === 403 ? t('admin.noPermission') : te(err) });
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const confirmTitle = !confirm ? '' : confirm.type === 'role'
    ? (confirm.user.role === 'admin' ? t('admin.confirm.removeAdmin') : t('admin.confirm.makeAdmin'))
    : (isActive(confirm.user) ? t('admin.confirm.disable') : t('admin.confirm.enable'));
  const confirmLabel = !confirm ? '' : confirm.type === 'role'
    ? (confirm.user.role === 'admin' ? t('admin.users.makeUser') : t('admin.users.makeAdmin'))
    : (isActive(confirm.user) ? t('admin.users.disable') : t('admin.users.enable'));
  const confirmText = !confirm ? '' : confirm.type === 'role'
    ? (confirm.user.role === 'admin' ? t('admin.confirm.removeAdminText') : t('admin.confirm.makeAdminText'))
    : (isActive(confirm.user) ? t('admin.confirm.disableText') : t('admin.confirm.enableText'));

  return (
    <>
      <PageHeader title={t('admin.users.title')} description={pg ? t('count.registeredUsers', { count: pg.total }) : t('admin.users.sub')} />
      {message && <Alert tone={message.tone} onClose={() => setMessage(null)}>{message.text}</Alert>}
      <form className="table-toolbar" role="search" onSubmit={(e) => { e.preventDefault(); setSearch(input.trim()); setPage(1); }}>
        <div className="search-field search-field-sm">
          <Icon name="search" size={17} className="search-field-icon" />
          <label htmlFor="user-search" className="visually-hidden">{t('admin.users.search')}</label>
          <input id="user-search" type="search" placeholder={t('admin.users.searchPlaceholder')} value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-sm">{t('admin.users.searchButton')}</button>
        {search && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setInput(''); setSearch(''); setPage(1); }}>{t('admin.users.clear')}</button>}
      </form>
      {users.error ? <ErrorBox error={users.error} onRetry={users.reload} /> : users.loading && !users.data ? <PageLoader /> : list.length === 0 ? (
        <EmptyState art="users" title={t('admin.users.empty')}>{search ? t('admin.users.noMatch', { q: search }) : ''}</EmptyState>
      ) : (
        <div className={`table-wrap ${users.loading ? 'is-loading' : ''}`}>
          <table className="data-table responsive-table stack-lg">
            <thead><tr><th scope="col">{t('admin.col.user')}</th><th scope="col">{t('dash.profile.role')}</th><th scope="col">{t('dash.col.status')}</th><th scope="col">{t('admin.col.joined')}</th><th scope="col"><span className="visually-hidden">{t('dash.col.actions')}</span></th></tr></thead>
            <tbody>
              {list.map((u) => {
                const self = String(currentUser?.id) === String(u.id);
                return (
                  <tr key={u.id}>
                    <td data-label={t('admin.col.user')}>
                      <span className="cell-user">
                        <span className="avatar avatar-sm" aria-hidden="true">{(u.name || u.email || '?').trim()[0].toUpperCase()}</span>
                        <span className="cell-user-text"><strong dir="auto">{u.name}{self && <span className="badge badge-neutral badge-xs">{t('admin.you')}</span>}</strong><small className="break-all"><bdi dir="ltr">{u.email}</bdi> · {t('admin.id', { id: u.id })}</small></span>
                      </span>
                    </td>
                    <td data-label={t('dash.profile.role')}><span className={`badge ${u.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>{t(`role.${u.role}`)}</span></td>
                    <td data-label={t('dash.col.status')}><StatusPill user={u} /></td>
                    <td data-label={t('admin.col.joined')}>{formatDateTime(u.created_at)}</td>
                    <td className="cell-actions">
                      {!self && !isDeleted(u) && (
                        <>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busy === u.id} onClick={() => setConfirm({ type: 'role', user: u })}>
                            {busy === u.id ? t('admin.users.updating') : u.role === 'admin' ? t('admin.users.makeUser') : t('admin.users.makeAdmin')}
                          </button>
                          <button type="button" className={`btn btn-sm ${isActive(u) ? 'btn-danger-soft' : 'btn-success-soft'}`} disabled={busy === u.id} onClick={() => setConfirm({ type: 'toggle', user: u })}>
                            {isActive(u) ? t('admin.users.disable') : t('admin.users.enable')}
                          </button>
                        </>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetailsId(u.id)}>{t('admin.users.details')}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {pg && list.length > 0 && <Pagination page={pg.page} totalPages={pg.total_pages} total={pg.total} countKey="count.users" onChange={setPage} disabled={users.loading} />}
      <ConfirmDialog
        open={Boolean(confirm)}
        busy={Boolean(busy)}
        tone={confirm?.type === 'toggle' && isActive(confirm.user) ? 'danger' : 'primary'}
        title={confirmTitle}
        confirmLabel={confirmLabel}
        onConfirm={act}
        onCancel={() => setConfirm(null)}
      >
        {confirm && (
          <p>
            <strong className="break-all"><bdi>{confirm.user.name}</bdi> (<bdi dir="ltr">{confirm.user.email}</bdi>)</strong>{' '}
            {confirmText} {t('admin.confirm.audited')}
          </p>
        )}
      </ConfirmDialog>
      {detailsId && <UserDetails userId={detailsId} currentUserId={currentUser?.id} onClose={() => setDetailsId(null)} onChanged={users.reload} />}
    </>
  );
}

// ------------------------------------------------------------------ Audit logs
const ACTIONS = ['role_change', 'disable_user', 'enable_user', 'update_user_name', 'update_user_email', 'send_notification'];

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
  const t = useT();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const logs = useApi('admin_audit_logs.php', { page, limit: 10, action });
  const list = logs.data?.logs || [];
  const pg = logs.data?.pagination;
  const actionLabel = (a) => (ACTIONS.includes(a) ? t(`admin.action.${a}`) : a);
  return (
    <>
      <PageHeader title={t('admin.audit.title')} description={t('admin.audit.sub')} />
      <div className="table-toolbar">
        <div className="select-wrap">
          <label htmlFor="audit-action" className="field-label-inline">{t('admin.audit.action')}</label>
          <select id="audit-action" className="select" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">{t('admin.audit.allActions')}</option>
            {ACTIONS.map((a) => <option key={a} value={a}>{actionLabel(a)} ({a})</option>)}
          </select>
        </div>
      </div>
      {logs.error ? <ErrorBox error={logs.error} onRetry={logs.reload} /> : logs.loading && !logs.data ? <PageLoader label={t('admin.audit.loading')} /> : list.length === 0 ? (
        <EmptyState art="history" title={t('admin.audit.empty')} />
      ) : (
        <div className={`table-wrap ${logs.loading ? 'is-loading' : ''}`}>
          <table className="data-table responsive-table stack-lg">
            <thead><tr><th scope="col">{t('admin.col.when')}</th><th scope="col">{t('admin.col.admin')}</th><th scope="col">{t('admin.audit.action')}</th><th scope="col">{t('admin.col.target')}</th><th scope="col">{t('admin.col.details')}</th></tr></thead>
            <tbody>
              {list.map((log) => (
                <tr key={log.id}>
                  <td data-label={t('admin.col.when')}>{formatDateTime(log.created_at)}</td>
                  <td data-label={t('admin.col.admin')}><bdi>{log.admin_name || log.admin_email || t('admin.id', { id: log.admin_id })}</bdi></td>
                  <td data-label={t('admin.audit.action')}><span className="badge badge-neutral mono" title={actionLabel(log.action)}>{log.action}</span></td>
                  <td data-label={t('admin.col.target')}><bdi>{log.target_user_name || log.target_user_email || (log.target_user_id ? t('admin.id', { id: log.target_user_id }) : t('admin.system'))}</bdi></td>
                  <td data-label={t('admin.col.details')}><pre className="details-pre" dir="ltr">{prettyDetails(log.details)}</pre></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pg && list.length > 0 && <Pagination page={pg.page} totalPages={pg.total_pages} total={pg.total} countKey="count.logEntries" onChange={setPage} disabled={logs.loading} />}
    </>
  );
}

// ------------------------------------------------------------------ Notifications
function AdminNotifications() {
  const { t, tm, te } = useI18n();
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
  const typeLabel = (x) => t(`admin.notif.type.${x}`);

  const send = async (e) => {
    e.preventDefault();
    setSendError('');
    setSendOk('');
    if (!form.user_id || parseInt(form.user_id, 10) <= 0) return setSendError(t('admin.notif.errUser'));
    if (!form.title.trim()) return setSendError(t('admin.notif.errTitle'));
    if (form.title.length > 150) return setSendError(t('admin.notif.errTitleLong'));
    if (!form.message.trim()) return setSendError(t('admin.notif.errMessage'));
    setSending(true);
    try {
      await postJson('admin_create_notification.php', { user_id: parseInt(form.user_id, 10), title: form.title, message: form.message, type: form.type });
      setSendOk(t('admin.notif.sent'));
      setForm({ user_id: '', title: '', message: '', type: 'info' });
      notes.reload();
    } catch (err) {
      setSendError(err.status === 404 ? t('admin.notif.userNotFound') : te(err) || t('admin.notif.sendFailed'));
    } finally {
      setSending(false);
    }
    return undefined;
  };

  return (
    <>
      <PageHeader title={t('nav.notifications')} description={t('admin.notif.sub')} />
      <section className="card" aria-labelledby="send-title">
        <h2 id="send-title" className="card-title"><Icon name="send" size={18} /> {t('admin.notif.sendTitle')}</h2>
        {sendError && <Alert tone="error">{sendError}</Alert>}
        {sendOk && <Alert tone="success">{sendOk}</Alert>}
        <form onSubmit={send} className="form-grid form-grid-3">
          <Field label={t('admin.notif.userId')} htmlFor="sn-user"><input id="sn-user" type="number" min="1" className="input" value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })} required /></Field>
          <Field label={t('admin.notif.title')} htmlFor="sn-title" hint={`${formatNumber(form.title.length)}/${formatNumber(150)}`}><input id="sn-title" className="input" dir="auto" maxLength={150} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <Field label={t('admin.notif.type')} htmlFor="sn-type">
            <select id="sn-type" className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {['info', 'success', 'warning', 'error'].map((x) => <option key={x} value={x}>{typeLabel(x)}</option>)}
            </select>
          </Field>
          <Field label={t('admin.notif.message')} htmlFor="sn-message" className="span-all"><textarea id="sn-message" className="input textarea" dir="auto" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required /></Field>
          <div className="span-all"><button type="submit" className="btn btn-primary" disabled={sending}>{sending ? <Spinner size={16} /> : <Icon name="send" size={16} />} {sending ? t('admin.notif.sending') : t('admin.notif.send')}</button></div>
        </form>
      </section>

      <div className="table-toolbar">
        <div className="select-wrap">
          <label htmlFor="an-type" className="field-label-inline">{t('admin.notif.type')}</label>
          <select id="an-type" className="select" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">{t('admin.notif.allTypes')}</option>
            {['success', 'error', 'info', 'warning'].map((x) => <option key={x} value={x}>{typeLabel(x)}</option>)}
          </select>
        </div>
        <div className="select-wrap">
          <label htmlFor="an-user" className="field-label-inline">{t('admin.notif.userId')}</label>
          <input id="an-user" type="number" min="1" className="input input-narrow" placeholder={t('admin.notif.any')} value={userId} onChange={(e) => { setUserId(e.target.value); setPage(1); }} />
        </div>
      </div>
      {notes.error ? <ErrorBox error={notes.error} onRetry={notes.reload} /> : notes.loading && !notes.data ? <PageLoader label={t('admin.notif.loading')} /> : list.length === 0 ? (
        <EmptyState art="notifications" title={t('admin.notif.empty')} />
      ) : (
        <div className={`table-wrap ${notes.loading ? 'is-loading' : ''}`}>
          <table className="data-table responsive-table stack-lg">
            <thead><tr><th scope="col">{t('admin.col.when')}</th><th scope="col">{t('admin.col.user')}</th><th scope="col">{t('admin.col.notification')}</th><th scope="col">{t('admin.notif.type')}</th><th scope="col">{t('dash.col.status')}</th></tr></thead>
            <tbody>
              {list.map((n) => (
                <tr key={n.id}>
                  <td data-label={t('admin.col.when')}>{formatDateTime(n.created_at)}</td>
                  <td data-label={t('admin.col.user')}><bdi>{n.user_name || n.user_email || (n.user_id ? t('admin.id', { id: n.user_id }) : t('admin.unknownUser'))}</bdi></td>
                  <td data-label={t('admin.col.notification')}><strong dir="auto">{tm(n.title)}</strong><small className="cell-sub" dir="auto">{tm(n.message)}</small></td>
                  <td data-label={t('admin.notif.type')}><span className={`badge badge-${n.type === 'info' ? 'primary' : n.type}`}>{typeLabel(n.type)}</span></td>
                  <td data-label={t('dash.col.status')}>{Number(n.is_read ?? 0) === 1 ? <span className="badge badge-neutral">{t('admin.notif.read')}</span> : <span className="badge badge-warning">{t('dash.notif.unread')}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pg && list.length > 0 && <Pagination page={pg.page} totalPages={pg.total_pages} total={pg.total} countKey="count.notifications" onChange={setPage} disabled={notes.loading} />}
    </>
  );
}

export default function AdminPage({ section = 'overview' }) {
  const t = useT();
  const { user } = useAuth();
  const titleKey = SECTIONS[section];
  useDocumentTitle(titleKey ? t(titleKey) : t('nav.adminPanel'), t('meta.desc.admin'));
  if (!titleKey) return <NotFoundPage />;
  const nav = [
    { to: '/admin', label: t('dash.overview'), icon: 'grid', end: true },
    { to: '/admin/users', label: t('admin.users.title'), icon: 'users' },
    { to: '/admin/audit-logs', label: t('admin.audit.title'), icon: 'file-text' },
    { to: '/admin/notifications', label: t('nav.notifications'), icon: 'bell' },
  ];
  return (
    <AppLayout label={t('admin.label')} nav={nav} footerNav={[{ to: '/dashboard', label: t('admin.backToDashboard'), icon: 'arrow-left' }]}>
      {section === 'overview' && <Overview />}
      {section === 'users' && <Users currentUser={user} />}
      {section === 'audit-logs' && <AuditLogs />}
      {section === 'notifications' && <AdminNotifications />}
    </AppLayout>
  );
}
