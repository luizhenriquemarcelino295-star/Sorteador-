// Cliente da API REST do servidor local.
// Fora do servidor local (ex.: hospedado na Vercel), a mesma API é atendida no
// próprio navegador por localdb.js, com os dados salvos neste navegador.
import * as localdb from './localdb.js';

/** true quando não há o servidor Python (site estático hospedado). */
export const BROWSER_MODE = !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);

export class ApiError extends Error {
  constructor(message, status = 0, code = 'error', data = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const listeners = new Set();
/** Notificado quando a sessão expira (401) para redirecionar ao login. */
export function onUnauthorized(fn) { listeners.add(fn); }

async function localRequest(method, url, body) {
  try {
    return await localdb.handle(method, url, body);
  } catch (err) {
    if (err instanceof localdb.LocalError) {
      if (err.status === 401 && !url.startsWith('/api/auth/')) listeners.forEach((fn) => fn());
      throw new ApiError(err.message, err.status, err.code, { error: err.message, code: err.code, ...err.extra });
    }
    throw new ApiError(err?.message || 'Não foi possível acessar os dados salvos neste navegador.', 0, 'storage');
  }
}

/** Baixa o histórico (csv ou xlsx) gerado no navegador. */
export async function downloadExport(fmt) {
  let file;
  try {
    file = await localdb.exportFile(fmt);
  } catch (err) {
    if (err instanceof localdb.LocalError && err.status === 401) listeners.forEach((fn) => fn());
    throw new ApiError(err.message, err.status || 0, err.code || 'error');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file.blob);
  a.download = file.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function request(method, url, body, opts = {}) {
  if (BROWSER_MODE) return localRequest(method, url, body);
  return serverRequest(method, url, body, opts);
}

async function serverRequest(method, url, body, { raw = false, contentType } = {}) {
  const headers = { 'X-Requested-With': 'SorteioApp' };
  let payload;
  if (body instanceof Blob) {
    payload = body;
    headers['Content-Type'] = contentType || body.type || 'application/octet-stream';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new ApiError('Não foi possível conectar ao servidor. Verifique se o sistema está em execução.', 0, 'network');
  }
  if (raw && res.ok) return res;
  let data = {};
  try { data = await res.json(); } catch { /* resposta sem JSON */ }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/')) listeners.forEach((fn) => fn());
    throw new ApiError(data.error || `Erro ${res.status}`, res.status, data.code || 'error', data);
  }
  return data;
}

export const api = {
  public: () => request('GET', '/api/public'),
  setup: (password) => request('POST', '/api/auth/setup', { password }),
  login: (password) => request('POST', '/api/auth/login', { password }),
  logout: () => request('POST', '/api/auth/logout', {}),
  changePassword: (current, next) => request('POST', '/api/auth/password', { current, new: next }),

  dashboard: () => request('GET', '/api/dashboard'),

  participants: () => request('GET', '/api/participants'),
  /** posto: { posto_id } para um posto existente ou { posto_name } para criar um novo. */
  createParticipant: (name, active = true, posto = {}) => request('POST', '/api/participants', { name, active, ...posto }),
  createParticipants: (names, posto = {}) => request('POST', '/api/participants', { names, ...posto }),

  postos: () => request('GET', '/api/postos'),
  createPosto: (name) => request('POST', '/api/postos', { name }),
  updatePosto: (id, name) => request('PUT', `/api/postos/${id}`, { name }),
  deletePosto: (id) => request('DELETE', `/api/postos/${id}`),
  updateParticipant: (id, data) => request('PUT', `/api/participants/${id}`, data),
  deleteParticipant: (id) => request('DELETE', `/api/participants/${id}`),

  prizes: () => request('GET', '/api/prizes'),
  createPrize: (data) => request('POST', '/api/prizes', data),
  updatePrize: (id, data) => request('PUT', `/api/prizes/${id}`, data),
  deletePrize: (id) => request('DELETE', `/api/prizes/${id}`),

  upload: (blob) => request('POST', '/api/uploads', blob),

  draws: () => request('GET', '/api/draws'),
  pendingDraw: () => request('GET', '/api/draws/pending'),
  draw: (prizeId) => request('POST', '/api/draws', { prize_id: prizeId }),
  confirmDraw: (id) => request('POST', `/api/draws/${id}/confirm`, {}),
  exportUrl: (fmt) => `/api/draws/export.${fmt}`,

  settings: () => request('GET', '/api/settings'),
  saveSettings: (data) => request('PUT', '/api/settings', data),
};
