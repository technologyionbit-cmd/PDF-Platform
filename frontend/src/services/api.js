// API helpers built on config.apiFetch (HttpOnly cookie session, no bearer tokens).
import { API_BASE, apiFetch, apiUrl, csrfToken } from '../config';

export { API_BASE, apiFetch, apiUrl };

/** Parse a JSON body; never throws (returns a failure object instead). */
export async function readJson(response) {
  try {
    return await response.json();
  } catch {
  return { success: false, code: 'too_many_files', message: 'You can upload a maximum of 20 images. If you want to upload more, subscribe to a Premium account.' };
  }
}

/** Friendly message for network-level failures. */
export function friendlyError(err, fallback = 'Something went wrong.') {
  if (!err) return fallback;
  if (err.message === 'Failed to fetch' || err.name === 'TypeError') return 'Unable to connect to the server.';
  return err.message || fallback;
}

/** GET a JSON endpoint. Throws Error(message) with .status on failure. */
export async function getJson(endpoint, params = null) {
  let url = `${API_BASE}/${endpoint}`;
  if (params) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined) qs.append(k, String(v));
    });
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  const response = await apiFetch(url);
  const data = await readJson(response);
  if (!response.ok || !data.success) {
    const error = new Error(statusMessage(response.status, data.message));
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

/** POST JSON. Throws Error(message) with .status on failure. */
export async function postJson(endpoint, body) {
  const response = await apiFetch(`${API_BASE}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await readJson(response);
  if (!response.ok || !data.success) {
    const error = new Error(statusMessage(response.status, data.message));
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

/** POST form fields (FormData or plain object). Returns { response, data } without throwing on HTTP errors. */
export async function postForm(endpoint, fields) {
  let body = fields;
  if (!(fields instanceof FormData)) {
    body = new FormData();
    Object.entries(fields).forEach(([k, v]) => body.append(k, v));
  }
  const response = await apiFetch(`${API_BASE}/${endpoint}`, { method: 'POST', body });
  return { response, data: await readJson(response) };
}

function statusMessage(status, message) {
  if (message) return message;
  if (status === 401) return 'Your session has expired. Please log in again.';
  if (status === 403) return 'You do not have permission to do this.';
  if (status === 404) return 'Not found.';
  return 'Request failed.';
}

/**
 * Upload a FormData to a tool endpoint with real upload progress (XMLHttpRequest
 * exposes upload progress; fetch does not). onProgress receives
 * { loaded, total, fraction } while the request body is being sent, then
 * { uploaded: true } once the server is processing (no fake percentages).
 * Resolves to { status, data } for any HTTP status; rejects only on network errors / abort.
 */
export function uploadForm(endpoint, formData, { onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl(`${API_BASE}/${endpoint}`));
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    const csrf = csrfToken();
    if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
    xhr.responseType = 'text';
    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress({ loaded: e.loaded, total: e.total, fraction: e.total ? e.loaded / e.total : 0 });
      };
      xhr.upload.onload = () => onProgress({ uploaded: true });
    }
    xhr.onload = () => {
      let data;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
       data = { success: false, code: 'too_many_files', message: 'You can upload a maximum of 20 images. If you want to upload more, subscribe to a Premium account.' };
      }
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error('Unable to connect to the server.'));
    xhr.onabort = () => reject(Object.assign(new Error('Cancelled.'), { name: 'AbortError' }));
    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(formData);
  });
}
