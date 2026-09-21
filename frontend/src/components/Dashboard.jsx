import React, { useState, useEffect } from 'react';
import { handleSecureDownload } from "../App";

const API_BASE = "http://localhost/OnlinePDFPlatform/backend/api";

const Dashboard = ({ user, token }) => {
  const [activeTab, setActiveTab] = useState('profile');
  const [files, setFiles] = useState([]);
  const [history, setHistory] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminStats, setAdminStats] = useState(null);
  const [usersPage, setUsersPage] = useState(1);
  const [usersSearch, setUsersSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [usersPagination, setUsersPagination] = useState({ page: 1, limit: 10, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updatingUser, setUpdatingUser] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [selectedUserDetails, setSelectedUserDetails] = useState(null);
  const [loadingUserDetails, setLoadingUserDetails] = useState(false);
  const [showUserDetailsModal, setShowUserDetailsModal] = useState(false);
  const [isEditingUserDetails, setIsEditingUserDetails] = useState(false);
  const [editUserForm, setEditUserForm] = useState({ name: '', email: '', role: 'user', is_active: 1 });
  const [savingUserDetails, setSavingUserDetails] = useState(false);
  const [editUserError, setEditUserError] = useState('');
  
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLogsPage, setAuditLogsPage] = useState(1);
  const [auditLogsActionFilter, setAuditLogsActionFilter] = useState('');
  const [auditLogsPagination, setAuditLogsPagination] = useState({ page: 1, limit: 10, total: 0, total_pages: 1 });
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);

  const [adminNotifications, setAdminNotifications] = useState([]);
  const [adminNotificationsPage, setAdminNotificationsPage] = useState(1);
  const [adminNotificationsTypeFilter, setAdminNotificationsTypeFilter] = useState('');
  const [adminNotificationsUserIdFilter, setAdminNotificationsUserIdFilter] = useState('');
  const [adminNotificationsPagination, setAdminNotificationsPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [loadingAdminNotifications, setLoadingAdminNotifications] = useState(false);

  const [sendNotifForm, setSendNotifForm] = useState({ user_id: '', title: '', message: '', type: 'info' });
  const [sendingNotif, setSendingNotif] = useState(false);
  const [sendNotifError, setSendNotifError] = useState('');
  const [sendNotifSuccess, setSendNotifSuccess] = useState('');

  const fetchFiles = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/my_files.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch files');
      setFiles(data.files || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFile = async (fileId) => {
    if (!window.confirm("Are you sure you want to delete this file? This action cannot be undone.")) {
      return;
    }
    
    try {
      const response = await fetch(`${API_BASE}/delete_file.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ file_id: fileId })
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to delete file');
      }
      setSuccessMessage('File deleted successfully.');
      fetchFiles(); // Refresh the list
    } catch (err) {
      setError(err.message);
    }
  };

  const fetchHistory = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/history.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch history');
      setHistory(data.jobs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchNotifications = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/notifications.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch notifications');
      setNotifications(data.notifications || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchAdminUsers = async () => {
    setLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const url = new URL(`${API_BASE}/admin_users.php`);
      url.searchParams.append('page', usersPage);
      url.searchParams.append('limit', 10);
      if (usersSearch) {
        url.searchParams.append('search', usersSearch);
      }
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch users');
      
      setAdminUsers(data.users || []);
      if (data.pagination) {
        setUsersPagination(data.pagination);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchAdminStats = async () => {
    try {
      const response = await fetch(`${API_BASE}/admin_stats.php`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch stats');
      
      setAdminStats(data.stats);
    } catch (err) {
      setError(err.message);
    }
  };

  const fetchAdminUserDetails = async (userId) => {
    setLoadingUserDetails(true);
    setError('');
    setShowUserDetailsModal(true);
    try {
      const response = await fetch(`${API_BASE}/admin_user_details.php?user_id=${userId}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to fetch user details');
      }
      setSelectedUserDetails(data);
    } catch (err) {
      setError(err.message);
      setShowUserDetailsModal(false);
    } finally {
      setLoadingUserDetails(false);
    }
  };

  const handleEditUserClick = () => {
    if (selectedUserDetails && selectedUserDetails.user) {
      setEditUserForm({
        name: selectedUserDetails.user.name || '',
        email: selectedUserDetails.user.email || '',
        role: selectedUserDetails.user.role || 'user',
        is_active: (selectedUserDetails.user.is_active ?? 1) == 1 ? 1 : 0
      });
      setIsEditingUserDetails(true);
      setEditUserError('');
    }
  };

  const handleSaveUserDetails = async () => {
    setSavingUserDetails(true);
    setEditUserError('');
    
    try {
      const response = await fetch(`${API_BASE}/admin_update_user.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          user_id: selectedUserDetails.user.id,
          name: editUserForm.name,
          email: editUserForm.email,
          role: editUserForm.role,
          is_active: editUserForm.is_active
        })
      });
      const data = await response.json();
      
      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to update user.');
      }
      
      setSuccessMessage('User updated successfully.');
      setIsEditingUserDetails(false);
      
      // Refresh the modal data
      fetchAdminUserDetails(selectedUserDetails.user.id);
      // Refresh the background table data
      fetchAdminUsers();
      
    } catch (err) {
      setEditUserError(err.message);
    } finally {
      setSavingUserDetails(false);
    }
  };

  const handleUpdateRole = async (userId, currentRole) => {
    setUpdatingUser(userId);
    setError('');
    setSuccessMessage('');
    const newRole = currentRole === 'admin' ? 'user' : 'admin';
    
    try {
      const response = await fetch(`${API_BASE}/admin_update_role.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ user_id: userId, role: newRole })
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to update user role');
      }
      
      setSuccessMessage('User role updated successfully.');
      fetchAdminUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingUser(null);
    }
  };

  const handleToggleUser = async (userId, currentIsActive) => {
    setUpdatingUser(userId);
    setError('');
    setSuccessMessage('');
    const newIsActive = !currentIsActive;
    
    try {
      const response = await fetch(`${API_BASE}/admin_toggle_user.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ user_id: userId, is_active: newIsActive })
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('You do not have permission to perform this action.');
      }
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to update user status');
      }
      
      setSuccessMessage(`User ${newIsActive ? 'enabled' : 'disabled'} successfully.`);
      fetchAdminUsers();
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingUser(null);
    }
  };


  const fetchAuditLogs = async () => {
    setLoadingAuditLogs(true);
    setError('');
    try {
      const url = new URL(`${API_BASE}/admin_audit_logs.php`);
      url.searchParams.append('page', auditLogsPage);
      url.searchParams.append('limit', 10);
      if (auditLogsActionFilter) {
        url.searchParams.append('action', auditLogsActionFilter);
      }
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch audit logs');
      
      setAuditLogs(data.logs || []);
      if (data.pagination) {
        setAuditLogsPagination(data.pagination);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingAuditLogs(false);
    }
  };

  const fetchAdminNotifications = async () => {
    setLoadingAdminNotifications(true);
    setError('');
    try {
      const url = new URL(`${API_BASE}/admin_notifications.php`);
      url.searchParams.append('page', adminNotificationsPage);
      url.searchParams.append('limit', 20);
      if (adminNotificationsTypeFilter) {
        url.searchParams.append('type', adminNotificationsTypeFilter);
      }
      if (adminNotificationsUserIdFilter) {
        url.searchParams.append('user_id', adminNotificationsUserIdFilter);
      }
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (!response.ok || !data.success) throw new Error(data.message || 'Failed to fetch admin notifications');
      
      setAdminNotifications(data.notifications || []);
      if (data.pagination) {
        setAdminNotificationsPagination(data.pagination);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingAdminNotifications(false);
    }
  };

  const handleSendNotification = async (e) => {
    e.preventDefault();
    setSendNotifError('');
    setSendNotifSuccess('');

    if (!sendNotifForm.user_id || parseInt(sendNotifForm.user_id) <= 0) {
      setSendNotifError('User ID must be a positive integer.');
      return;
    }
    if (!sendNotifForm.title.trim()) {
      setSendNotifError('Title cannot be empty.');
      return;
    }
    if (sendNotifForm.title.length > 150) {
      setSendNotifError('Title cannot exceed 150 characters.');
      return;
    }
    if (!sendNotifForm.message.trim()) {
      setSendNotifError('Message cannot be empty.');
      return;
    }

    setSendingNotif(true);
    try {
      const response = await fetch(`${API_BASE}/admin_create_notification.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          user_id: parseInt(sendNotifForm.user_id),
          title: sendNotifForm.title,
          message: sendNotifForm.message,
          type: sendNotifForm.type
        })
      });
      const data = await response.json();

      if (response.status === 401) {
        throw new Error('Unauthorized or session expired.');
      }
      if (response.status === 403) {
        throw new Error('Access denied. Admin privileges required.');
      }
      if (response.status === 404) {
        throw new Error('User not found.');
      }
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to send notification.');
      }

      setSendNotifSuccess('Notification sent successfully.');
      setSendNotifForm({ user_id: '', title: '', message: '', type: 'info' });
      fetchAdminNotifications();
    } catch (err) {
      setSendNotifError(err.message);
    } finally {
      setSendingNotif(false);
    }
  };


  useEffect(() => {
    if (activeTab === 'files') fetchFiles();
    else if (activeTab === 'history') fetchHistory();
    else if (activeTab === 'notifications') fetchNotifications();
    else if (activeTab === 'admin') {
      fetchAdminStats();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'admin' && user?.role === 'admin') {
      fetchAdminUsers();
    }
  }, [activeTab, usersPage, usersSearch]);

  useEffect(() => {
    if (activeTab === 'admin' && user?.role === 'admin') {
      fetchAuditLogs();
    }
  }, [activeTab, auditLogsPage, auditLogsActionFilter]);

  useEffect(() => {
    if (activeTab === 'admin' && user?.role === 'admin') {
      fetchAdminNotifications();
    }
  }, [activeTab, adminNotificationsPage, adminNotificationsTypeFilter, adminNotificationsUserIdFilter]);

  const formatSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleString();
  };

  return (
    <div className="dashboard-container">
      <div className="dashboard-sidebar">
        <h3>Dashboard</h3>
        <ul>
          <li className={activeTab === 'profile' ? 'active' : ''} onClick={() => setActiveTab('profile')}>
            User Profile
          </li>
          <li className={activeTab === 'files' ? 'active' : ''} onClick={() => setActiveTab('files')}>
            My Files
          </li>
          <li className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>
            Processing History
          </li>
          <li className={activeTab === 'notifications' ? 'active' : ''} onClick={() => setActiveTab('notifications')}>
            Notifications
          </li>
          {user?.role === 'admin' && (
            <li className={activeTab === 'admin' ? 'active' : ''} onClick={() => setActiveTab('admin')}>
              Admin Panel
            </li>
          )}
        </ul>
      </div>

      <div className="dashboard-content">
        {error && <div className="dashboard-error">{error}</div>}
        {successMessage && <div className="dashboard-success" style={{ padding: '10px', backgroundColor: '#d4edda', color: '#155724', borderRadius: '4px', marginBottom: '15px' }}>{successMessage}</div>}
        {loading && <div className="dashboard-loading">Loading...</div>}

        {!loading && activeTab === 'profile' && (
          <div className="dashboard-section">
            <h2>User Profile</h2>
            <div className="profile-card">
              <div className="profile-row">
                <strong>Name:</strong> <span>{user.name}</span>
              </div>
              <div className="profile-row">
                <strong>Email:</strong> <span>{user.email}</span>
              </div>
              <div className="profile-row">
                <strong>Role:</strong> <span className={`role-badge ${user.role}`}>{user.role}</span>
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === 'files' && (
          <div className="dashboard-section">
            <h2>My Files</h2>
            {files.length === 0 ? (
              <div className="empty-state">No files uploaded yet.</div>
            ) : (
              <div className="table-responsive">
                <table className="dashboard-table">
                  <thead>
                    <tr>
                      <th>Filename</th>
                      <th>Type</th>
                      <th>Size</th>
                      <th>Created Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {files.map(file => (
                      <tr key={file.id}>
                        <td>{file.original_name}</td>
                        <td>{file.mime_type || file.file_type}</td>
                        <td>{formatSize(file.file_size)}</td>
                        <td>{formatDate(file.created_at)}</td>
                        <td>
                          {file.download_url && (
                            <button
                              type="button"
                              onClick={() => handleSecureDownload(file.download_url, file.original_name)}
                              style={{ marginRight: '10px', background: 'none', border: 'none', color: '#007bff', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                            >
                              Download
                            </button>
                          )}
                          <button 
                            onClick={() => handleDeleteFile(file.id)}
                            style={{ padding: '4px 8px', cursor: 'pointer', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px' }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {!loading && activeTab === 'history' && (
          <div className="dashboard-section">
            <h2>Processing History</h2>
            {history.length === 0 ? (
              <div className="empty-state">No processing jobs found.</div>
            ) : (
              <div className="table-responsive">
                <table className="dashboard-table">
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Tool</th>
                      <th>Status</th>
                      <th>Created Date</th>
                      <th>Completed Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map(job => (
                      <tr key={job.job_id}>
                        <td>#{job.job_id}</td>
                        <td>{job.tool_name}</td>
                        <td>
                          <span className={`status-badge status-${job.status}`}>
                            {job.status}
                          </span>
                        </td>
                        <td>{formatDate(job.created_at)}</td>
                        <td>{formatDate(job.completed_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {!loading && activeTab === 'notifications' && (
          <div className="dashboard-section">
            <h2>Notifications</h2>
            {notifications.length === 0 ? (
              <div className="empty-state">You have no notifications.</div>
            ) : (
              <div className="notifications-list">
                {notifications.map(notif => (
                  <div key={notif.id} className={`notification-card type-${notif.type} ${notif.is_read ? 'read' : 'unread'}`}>
                    <h4>{notif.title}</h4>
                    <p>{notif.message}</p>
                    <small>{formatDate(notif.created_at)}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && activeTab === 'admin' && user?.role === 'admin' && (
          <div className="dashboard-section">
            <h2>Admin Panel - Overview</h2>
            {adminStats && (
              <div className="stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '15px', marginBottom: '30px' }}>
                <div className="stat-card" style={{ padding: '15px', backgroundColor: '#f8f9fa', border: '1px solid #ddd', borderRadius: '8px', textAlign: 'center' }}>
                  <h3>Total Users</h3>
                  <p style={{ fontSize: '24px', fontWeight: 'bold', margin: '10px 0 0' }}>{adminStats.users_count}</p>
                </div>
                <div className="stat-card" style={{ padding: '15px', backgroundColor: '#f8f9fa', border: '1px solid #ddd', borderRadius: '8px', textAlign: 'center' }}>
                  <h3>Admins</h3>
                  <p style={{ fontSize: '24px', fontWeight: 'bold', margin: '10px 0 0' }}>{adminStats.admin_count}</p>
                </div>
                <div className="stat-card" style={{ padding: '15px', backgroundColor: '#f8f9fa', border: '1px solid #ddd', borderRadius: '8px', textAlign: 'center' }}>
                  <h3>Regular Users</h3>
                  <p style={{ fontSize: '24px', fontWeight: 'bold', margin: '10px 0 0' }}>{adminStats.regular_users_count}</p>
                </div>
                <div className="stat-card" style={{ padding: '15px', backgroundColor: '#f8f9fa', border: '1px solid #ddd', borderRadius: '8px', textAlign: 'center' }}>
                  <h3>Files</h3>
                  <p style={{ fontSize: '24px', fontWeight: 'bold', margin: '10px 0 0' }}>{adminStats.files_count}</p>
                </div>
                <div className="stat-card" style={{ padding: '15px', backgroundColor: '#f8f9fa', border: '1px solid #ddd', borderRadius: '8px', textAlign: 'center' }}>
                  <h3>Processing Jobs</h3>
                  <p style={{ fontSize: '24px', fontWeight: 'bold', margin: '10px 0 0' }}>{adminStats.processing_jobs_count}</p>
                </div>
              </div>
            )}

            <h2>Admin Panel - Users</h2>
            <div style={{ marginBottom: '15px' }}>
              <form onSubmit={(e) => { e.preventDefault(); setUsersSearch(searchInput); setUsersPage(1); }} style={{ display: 'flex', gap: '10px' }}>
                <input 
                  type="text" 
                  placeholder="Search by name or email..." 
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  style={{ padding: '8px', flex: 1, borderRadius: '4px', border: '1px solid #ccc' }}
                />
                <button type="submit" style={{ padding: '8px 16px', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Search</button>
              </form>
            </div>
            {adminUsers.length === 0 ? (
              <div className="empty-state">No users found.</div>
            ) : (
              <div className="table-responsive">
                <table className="dashboard-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Created At</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminUsers.map(u => (
                      <tr key={u.id}>
                        <td>{u.id}</td>
                        <td>{u.name}</td>
                        <td>{u.email}</td>
                        <td><span className={`role-badge ${u.role}`}>{u.role}</span></td>
                        <td>
                          <span style={{ color: (u.is_active ?? 1) == 1 ? 'green' : 'red', fontWeight: 'bold' }}>
                            {(u.is_active ?? 1) == 1 ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td>{formatDate(u.created_at)}</td>
                        <td>
                          {user?.id == u.id ? (
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                              <span className="current-admin-text" style={{ color: '#666', fontStyle: 'italic' }}>Current Admin</span>
                              <button 
                                onClick={() => fetchAdminUserDetails(u.id)}
                                style={{ padding: '4px 8px', cursor: 'pointer', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '4px' }}
                              >
                                View Details
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button 
                                onClick={() => handleUpdateRole(u.id, u.role)}
                                disabled={updatingUser === u.id}
                                style={{ padding: '4px 8px', cursor: updatingUser === u.id ? 'not-allowed' : 'pointer' }}
                              >
                                {updatingUser === u.id ? 'Updating...' : (u.role === 'admin' ? 'Make User' : 'Make Admin')}
                              </button>
                              <button 
                                onClick={() => handleToggleUser(u.id, (u.is_active ?? 1) == 1)}
                                disabled={updatingUser === u.id}
                                style={{ padding: '4px 8px', cursor: updatingUser === u.id ? 'not-allowed' : 'pointer', backgroundColor: (u.is_active ?? 1) == 1 ? '#dc3545' : '#28a745', color: 'white', border: 'none', borderRadius: '4px' }}
                              >
                                {updatingUser === u.id ? 'Updating...' : ((u.is_active ?? 1) == 1 ? 'Disable' : 'Enable')}
                              </button>
                              <button 
                                onClick={() => fetchAdminUserDetails(u.id)}
                                style={{ padding: '4px 8px', cursor: 'pointer', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '4px' }}
                              >
                                View Details
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            
            {adminUsers.length > 0 && usersPagination && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px' }}>
                <div>
                  Showing page {usersPagination.page} of {usersPagination.total_pages} (Total: {usersPagination.total} users)
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button 
                    disabled={usersPagination.page <= 1}
                    onClick={() => setUsersPage(usersPagination.page - 1)}
                    style={{ padding: '6px 12px', cursor: usersPagination.page <= 1 ? 'not-allowed' : 'pointer' }}
                  >
                    Previous
                  </button>
                  <button 
                    disabled={usersPagination.page >= usersPagination.total_pages}
                    onClick={() => setUsersPage(usersPagination.page + 1)}
                    style={{ padding: '6px 12px', cursor: usersPagination.page >= usersPagination.total_pages ? 'not-allowed' : 'pointer' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            
            <h2 style={{ marginTop: '30px' }}>Admin Panel - Audit Logs</h2>
            <div style={{ marginBottom: '15px', display: 'flex', gap: '10px', alignItems: 'center' }}>
              <label><strong>Filter by Action:</strong></label>
              <select 
                value={auditLogsActionFilter} 
                onChange={(e) => { setAuditLogsActionFilter(e.target.value); setAuditLogsPage(1); }}
                style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}
              >
                <option value="">All Actions</option>
                <option value="role_change">role_change</option>
                <option value="disable_user">disable_user</option>
                <option value="enable_user">enable_user</option>
                <option value="update_user_name">update_user_name</option>
                <option value="update_user_email">update_user_email</option>
              </select>
            </div>
            
            {loadingAuditLogs ? (
              <div className="dashboard-loading">Loading audit logs...</div>
            ) : auditLogs.length === 0 ? (
              <div className="empty-state">No audit logs found.</div>
            ) : (
              <div className="table-responsive">
                <table className="dashboard-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Admin</th>
                      <th>Action</th>
                      <th>Target User</th>
                      <th>Details</th>
                      <th>Date/Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map(log => (
                      <tr key={log.id}>
                        <td>{log.id}</td>
                        <td>{log.admin_name || log.admin_email || `ID: ${log.admin_id}`}</td>
                        <td>{log.action}</td>
                        <td>{log.target_user_name || log.target_user_email || (log.target_user_id ? `ID: ${log.target_user_id}` : 'System')}</td>
                        <td><pre style={{ margin: 0, fontSize: '0.85em', whiteSpace: 'pre-wrap' }}>{log.details ? JSON.stringify(JSON.parse(log.details), null, 2) : '-'}</pre></td>
                        <td>{formatDate(log.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            
            {auditLogs.length > 0 && auditLogsPagination && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px' }}>
                <div>
                  Showing page {auditLogsPagination.page} of {auditLogsPagination.total_pages} (Total: {auditLogsPagination.total} logs)
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button 
                    disabled={auditLogsPagination.page <= 1}
                    onClick={() => setAuditLogsPage(auditLogsPagination.page - 1)}
                    style={{ padding: '6px 12px', cursor: auditLogsPagination.page <= 1 ? 'not-allowed' : 'pointer' }}
                  >
                    Previous
                  </button>
                  <button 
                    disabled={auditLogsPagination.page >= auditLogsPagination.total_pages}
                    onClick={() => setAuditLogsPage(auditLogsPagination.page + 1)}
                    style={{ padding: '6px 12px', cursor: auditLogsPagination.page >= auditLogsPagination.total_pages ? 'not-allowed' : 'pointer' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            
            <h2 style={{ marginTop: '30px' }}>Send Notification</h2>
            <div style={{ backgroundColor: '#f8f9fa', padding: '20px', borderRadius: '8px', border: '1px solid #ddd', marginBottom: '20px' }}>
              {sendNotifError && <div style={{ padding: '10px', backgroundColor: '#f8d7da', color: '#721c24', borderRadius: '4px', marginBottom: '15px' }}>{sendNotifError}</div>}
              {sendNotifSuccess && <div style={{ padding: '10px', backgroundColor: '#d4edda', color: '#155724', borderRadius: '4px', marginBottom: '15px' }}>{sendNotifSuccess}</div>}
              <form onSubmit={handleSendNotification} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: '150px' }}>
                    <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>User ID *</label>
                    <input 
                      type="number" 
                      value={sendNotifForm.user_id}
                      onChange={(e) => setSendNotifForm({...sendNotifForm, user_id: e.target.value})}
                      style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                      required
                    />
                  </div>
                  <div style={{ flex: 2, minWidth: '200px' }}>
                    <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Title *</label>
                    <input 
                      type="text" 
                      maxLength="150"
                      value={sendNotifForm.title}
                      onChange={(e) => setSendNotifForm({...sendNotifForm, title: e.target.value})}
                      style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                      required
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: '150px' }}>
                    <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Type</label>
                    <select 
                      value={sendNotifForm.type}
                      onChange={(e) => setSendNotifForm({...sendNotifForm, type: e.target.value})}
                      style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                    >
                      <option value="info">Info</option>
                      <option value="success">Success</option>
                      <option value="warning">Warning</option>
                      <option value="error">Error</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Message *</label>
                  <textarea 
                    value={sendNotifForm.message}
                    onChange={(e) => setSendNotifForm({...sendNotifForm, message: e.target.value})}
                    style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px', minHeight: '80px', resize: 'vertical' }}
                    required
                  />
                </div>
                <div>
                  <button 
                    type="submit" 
                    disabled={sendingNotif}
                    style={{ padding: '8px 16px', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px', cursor: sendingNotif ? 'not-allowed' : 'pointer' }}
                  >
                    {sendingNotif ? 'Sending...' : 'Send Notification'}
                  </button>
                </div>
              </form>
            </div>

            <h2 style={{ marginTop: '30px' }}>Admin Panel - Notifications</h2>
            <div style={{ marginBottom: '15px', display: 'flex', gap: '15px', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <label><strong>Filter by Type:</strong></label>
                <select 
                  value={adminNotificationsTypeFilter} 
                  onChange={(e) => { setAdminNotificationsTypeFilter(e.target.value); setAdminNotificationsPage(1); }}
                  style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}
                >
                  <option value="">All Types</option>
                  <option value="success">Success</option>
                  <option value="error">Error</option>
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <label><strong>Filter by User ID:</strong></label>
                <input 
                  type="number"
                  placeholder="User ID"
                  value={adminNotificationsUserIdFilter}
                  onChange={(e) => { setAdminNotificationsUserIdFilter(e.target.value); setAdminNotificationsPage(1); }}
                  style={{ padding: '8px', borderRadius: '4px', border: '1px solid #ccc', width: '100px' }}
                />
              </div>
            </div>
            
            {loadingAdminNotifications ? (
              <div className="dashboard-loading">Loading notifications...</div>
            ) : adminNotifications.length === 0 ? (
              <div className="empty-state">No notifications found.</div>
            ) : (
              <div className="table-responsive">
                <table className="dashboard-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>User</th>
                      <th>Title</th>
                      <th>Message</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Date/Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminNotifications.map(notif => (
                      <tr key={notif.id}>
                        <td>{notif.id}</td>
                        <td>{notif.user_name || notif.user_email || (notif.user_id ? `ID: ${notif.user_id}` : 'Unknown User')}</td>
                        <td>{notif.title}</td>
                        <td>{notif.message}</td>
                        <td>
                          <span className={`type-${notif.type}`} style={{ fontWeight: 'bold' }}>
                            {notif.type}
                          </span>
                        </td>
                        <td>
                          <span style={{ color: (notif.is_read ?? 0) == 1 ? 'green' : '#ff9800', fontWeight: 'bold' }}>
                            {(notif.is_read ?? 0) == 1 ? 'Read' : 'Unread'}
                          </span>
                        </td>
                        <td>{formatDate(notif.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            
            {adminNotifications.length > 0 && adminNotificationsPagination && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px' }}>
                <div>
                  Showing page {adminNotificationsPagination.page} of {adminNotificationsPagination.total_pages} (Total: {adminNotificationsPagination.total} notifications)
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button 
                    disabled={adminNotificationsPagination.page <= 1}
                    onClick={() => setAdminNotificationsPage(adminNotificationsPagination.page - 1)}
                    style={{ padding: '6px 12px', cursor: adminNotificationsPagination.page <= 1 ? 'not-allowed' : 'pointer' }}
                  >
                    Previous
                  </button>
                  <button 
                    disabled={adminNotificationsPagination.page >= adminNotificationsPagination.total_pages}
                    onClick={() => setAdminNotificationsPage(adminNotificationsPagination.page + 1)}
                    style={{ padding: '6px 12px', cursor: adminNotificationsPagination.page >= adminNotificationsPagination.total_pages ? 'not-allowed' : 'pointer' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            
            {showUserDetailsModal && (
              <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 }}>
                <div style={{ backgroundColor: 'white', padding: '20px', borderRadius: '8px', width: '80%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #ddd', paddingBottom: '10px', marginBottom: '20px' }}>
                    <h2 style={{ margin: 0 }}>User Details</h2>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      {!loadingUserDetails && selectedUserDetails && !isEditingUserDetails && (
                        <button onClick={handleEditUserClick} style={{ padding: '5px 10px', cursor: 'pointer', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px' }}>Edit User</button>
                      )}
                      <button onClick={() => { setShowUserDetailsModal(false); setSelectedUserDetails(null); setIsEditingUserDetails(false); setEditUserError(''); }} style={{ padding: '5px 10px', cursor: 'pointer' }}>Close</button>
                    </div>
                  </div>
                  
                  {editUserError && <div style={{ padding: '10px', backgroundColor: '#f8d7da', color: '#721c24', borderRadius: '4px', marginBottom: '15px' }}>{editUserError}</div>}
                  
                  {loadingUserDetails ? (
                    <div>Loading user details...</div>
                  ) : selectedUserDetails ? (
                    isEditingUserDetails ? (
                      <div>
                        <h3>Edit User Information</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginBottom: '20px' }}>
                          <div>
                            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Name</label>
                            <input 
                              type="text" 
                              value={editUserForm.name} 
                              onChange={(e) => setEditUserForm({...editUserForm, name: e.target.value})}
                              style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Email</label>
                            <input 
                              type="email" 
                              value={editUserForm.email} 
                              onChange={(e) => setEditUserForm({...editUserForm, email: e.target.value})}
                              style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Role</label>
                            <select 
                              value={editUserForm.role} 
                              onChange={(e) => setEditUserForm({...editUserForm, role: e.target.value})}
                              style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                            >
                              <option value="user">User</option>
                              <option value="admin">Admin</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Status</label>
                            <select 
                              value={editUserForm.is_active} 
                              onChange={(e) => setEditUserForm({...editUserForm, is_active: parseInt(e.target.value)})}
                              style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px' }}
                            >
                              <option value={1}>Active</option>
                              <option value={0}>Disabled</option>
                            </select>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button 
                            onClick={handleSaveUserDetails} 
                            disabled={savingUserDetails}
                            style={{ padding: '8px 16px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: savingUserDetails ? 'not-allowed' : 'pointer' }}
                          >
                            {savingUserDetails ? 'Saving...' : 'Save Changes'}
                          </button>
                          <button 
                            onClick={() => { setIsEditingUserDetails(false); setEditUserError(''); }}
                            disabled={savingUserDetails}
                            style={{ padding: '8px 16px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: savingUserDetails ? 'not-allowed' : 'pointer' }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <h3>Basic Information</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '20px' }}>
                          <div><strong>Name:</strong> {selectedUserDetails.user.name}</div>
                          <div><strong>Email:</strong> {selectedUserDetails.user.email}</div>
                          <div><strong>Role:</strong> {selectedUserDetails.user.role}</div>
                          <div><strong>Status:</strong> {(selectedUserDetails.user.is_active ?? 1) == 1 ? 'Active' : 'Disabled'}</div>
                          <div><strong>Created At:</strong> {formatDate(selectedUserDetails.user.created_at)}</div>
                          <div><strong>Email Verified:</strong> {selectedUserDetails.user.email_verified == 1 ? 'Yes' : 'No'}</div>
                        </div>
                        
                        <h3>Statistics</h3>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '20px' }}>
                          <div style={{ padding: '10px', backgroundColor: '#f8f9fa', borderRadius: '4px', textAlign: 'center' }}>
                            <strong>Files:</strong><br/>{selectedUserDetails.stats.files_count}
                          </div>
                          <div style={{ padding: '10px', backgroundColor: '#f8f9fa', borderRadius: '4px', textAlign: 'center' }}>
                            <strong>Processing Jobs:</strong><br/>{selectedUserDetails.stats.jobs_count}
                          </div>
                          <div style={{ padding: '10px', backgroundColor: '#f8f9fa', borderRadius: '4px', textAlign: 'center' }}>
                            <strong>Notifications:</strong><br/>{selectedUserDetails.stats.notifications_count}
                          </div>
                        </div>
                        
                        <h3>Recent Files</h3>
                        {selectedUserDetails.files && selectedUserDetails.files.length > 0 ? (
                          <table className="dashboard-table" style={{ marginBottom: '20px' }}>
                            <thead>
                              <tr>
                                <th>File Name</th>
                                <th>Type</th>
                                <th>Size</th>
                                <th>Date</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selectedUserDetails.files.map(f => (
                                <tr key={f.id}>
                                  <td>{f.original_name}</td>
                                  <td>{f.mime_type}</td>
                                  <td>{formatSize(f.file_size)}</td>
                                  <td>{formatDate(f.created_at)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <p>No files found.</p>
                        )}
                        
                        <h3>Recent Processing</h3>
                        {selectedUserDetails.jobs && selectedUserDetails.jobs.length > 0 ? (
                          <table className="dashboard-table">
                            <thead>
                              <tr>
                                <th>Operation</th>
                                <th>Status</th>
                                <th>Date</th>
                                <th>Error</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selectedUserDetails.jobs.map(j => (
                                <tr key={j.id}>
                                  <td>{j.operation_type}</td>
                                  <td>{j.status}</td>
                                  <td>{formatDate(j.created_at)}</td>
                                  <td>{j.error_message || '-'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <p>No processing jobs found.</p>
                        )}
                      </div>
                    )
                  ) : (
                    <div>Failed to load user details.</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
