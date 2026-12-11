// Modo navegador (hospedagem estática, ex.: Vercel).
// Reproduz no próprio navegador a mesma API do server.py, com os dados salvos
// no IndexedDB deste navegador. Usado automaticamente quando o sistema não
// está rodando pelo servidor local (127.0.0.1).

const INITIAL_PARTICIPANTS = [
  'Abner Magalhaes', 'Aleison', 'Allan Wilian', 'Aloisio',
  'Ana Beatriz', 'Anderson da Silva', 'André Luis mitterhofer', 'Andrileia do Carmo',
  'Bruno Marciano', 'Carlos Eduardo', 'Carlos José', 'Davi Rodrigues',
  'Devanir Henrique', 'Edilson da Costa', 'Edmar Oliveira', 'Elidiana',
  'Eliete Guandes', 'Eutarcilio Costa', 'Flavio Jose', 'Fransisco de Assis',
  'Gabriel de Oliveira', 'Gilberto Rodrigo', 'Glaucio de Souza', 'GUSTAVO',
  'Gustavo Vieira', 'Iran dos Santos', 'Jheron Jesus', 'Joao Lucas',
  'José Fernando', 'Jose Raimundo', 'Jose Saturnino', 'LUCAS BARBOSA',
  'Lucas Lopes', 'Luciano Lopes', 'Luis Claudio', 'Maiky Sander', 'Marcos Ely',
  'Marilia treice', 'Maylon Goncalves', 'Michel', 'Neimar José',
  'Nicolas De Souza', 'Nilson', 'Orlando', 'Paulo', 'Paulo Roberto',
  'Rafael', 'Rafael', 'Raimundo Albano', 'Reginaldo De Oliveira',
  'Renata Adriana', 'Renata Adriana', 'Sebastiao de Almeida', 'TIAGO',
  'Victor Hugo', 'Victor Rossi',
];

const POSTO_ASSIGNMENTS = {
  'Posto Andradas': ['Aleison', 'Aloisio', 'Elidiana', 'Eliete Guandes', 'Gustavo Vieira',
    'LUCAS BARBOSA', 'Luis Claudio', 'Orlando', 'Rafael', 'Renata Adriana', 'Victor Rossi'],
  'Posto Chaminé': ['Carlos José', 'Fransisco de Assis', 'Gabriel de Oliveira', 'Iran dos Santos',
    'José Fernando', 'Neimar José', 'Paulo Roberto', 'Rafael', 'Raimundo Albano'],
  'Posto Mergulhão': ['Abner Magalhaes', 'Ana Beatriz', 'André Luis mitterhofer', 'Bruno Marciano',
    'Edmar Oliveira', 'Gilberto Rodrigo', 'Jose Raimundo', 'Maylon Goncalves', 'Renata Adriana'],
  'Posto Salvaterra': ['Andrileia do Carmo', 'Carlos Eduardo', 'Flavio Jose', 'GUSTAVO',
    'Jheron Jesus', 'Jose Saturnino', 'Luciano Lopes', 'Marcos Ely', 'Nilson',
    'Sebastiao de Almeida', 'TIAGO'],
  'Posto São João': ['Anderson da Silva', 'Davi Rodrigues', 'Eutarcilio Costa', 'Glaucio de Souza',
    'Lucas Lopes', 'Maiky Sander', 'Marilia treice', 'Victor Hugo'],
  'Posto Moreira': ['Allan Wilian', 'Devanir Henrique', 'Edilson da Costa', 'Joao Lucas', 'Michel',
    'Nicolas De Souza', 'Paulo', 'Reginaldo De Oliveira'],
};

// Funcionários desligados: removidos uma única vez (nome, posto).
// Nomes repetidos em outros postos (ex.: "Michel" do Posto Moreira) são mantidos.
const REMOVED_PARTICIPANTS = [
  ['Michel Furtado', 'Posto São João'],
  ['Aloisio Simao', 'Posto Salvaterra'],
  ['Orlando Lima', 'Posto Salvaterra'],
  ['REGINALDO', 'Posto Salvaterra'],
  ['Vinicius Pereira', 'Posto Moreira'],
];

// Prêmio cadastrado automaticamente uma única vez (pode ser editado ou excluído no painel).
const DEFAULT_PRIZE = {
  name: 'Kit WincashBR',
  description: 'Sacola WincashBR, copo térmico, kit churrasco (faca, garfo e pegador), mouse pad AC Tecnologias e 2 canetas.',
  image: '/assets/premios/kit-wincashbr.webp',
  quantity: 1,
};

const DEFAULT_SETTINGS = {
  event_title: 'SORTEIO ESPECIAL',
  event_subtitle: 'Uma parceria de sucesso merece grandes prêmios!',
  winner_title: 'TEMOS UM GANHADOR!',
  winner_message: 'Parabéns! Você foi o grande contemplado!',
  sound_enabled: true,
  sound_volume: 0.7,
  animation_duration: 10,
  suspense_pause: 2.0,
  show_countdown: true,
  allow_multiple_wins: true,
  fullscreen_on_draw: true,
  logo_wincash: '/assets/logos/logo-wincashbr-light.png',
  logo_2m: '/assets/logos/logo-2m-light.png',
};

const SETTINGS_SCHEMA = {
  event_title: ['str', 1, 60],
  event_subtitle: ['str', 0, 160],
  winner_title: ['str', 1, 60],
  winner_message: ['str', 0, 200],
  sound_enabled: ['bool'],
  sound_volume: ['float', 0, 1],
  animation_duration: ['int', 4, 40],
  suspense_pause: ['float', 0.5, 6],
  show_countdown: ['bool'],
  allow_multiple_wins: ['bool'],
  fullscreen_on_draw: ['bool'],
  logo_wincash: ['image'],
  logo_2m: ['image'],
};

const SESSION_KEY = 'sorteio_sid';
const SESSION_HOURS = 12;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const loginAttempts = [];

export class LocalError extends Error {
  constructor(status, message, code = 'error', extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const fail = (status, message, code, extra) => { throw new LocalError(status, message, code, extra); };

/* ------------------------------------------------------------------ Armazenamento */
const DB_NAME = 'sorteio-wincash-2m';
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('Este navegador não permite salvar dados (IndexedDB indisponível).'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Não foi possível abrir o armazenamento do navegador.'));
    });
    dbPromise.catch(() => { dbPromise = null; });
    navigator.storage?.persist?.().catch(() => {});
  }
  return dbPromise;
}

async function idb(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Falha ao salvar os dados.'));
  });
}

const loadState = () => idb('readonly', (s) => s.get('state'));
const saveState = (state) => idb('readwrite', (s) => s.put(state, 'state'));

function nowIso() {
  const d = new Date();
  const pad = (n) => String(Math.abs(Math.trunc(n))).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    + `${off >= 0 ? '+' : '-'}${pad(off / 60)}:${pad(off % 60)}`;
}

function seedState() {
  const ts = nowIso();
  const state = {
    version: 1,
    seq: { participants: 0, postos: 0, prizes: 0, draws: 0 },
    participants: [], postos: [], prizes: [], draws: [],
    settings: { ...DEFAULT_SETTINGS },
    meta: { participants_seeded: ts, postos_seeded: ts },
    sessions: [],
  };
  for (const name of INITIAL_PARTICIPANTS) {
    state.participants.push({ id: ++state.seq.participants, name, active: true, posto_id: null, created_at: ts, updated_at: ts });
  }
  let order = 0;
  for (const [posto, names] of Object.entries(POSTO_ASSIGNMENTS)) {
    const pid = ++state.seq.postos;
    state.postos.push({ id: pid, name: posto, sort_order: ++order, created_at: ts });
    for (const n of names) {
      const row = state.participants.find((p) => p.name === n && p.posto_id === null);
      if (row) row.posto_id = pid;
    }
  }
  return state;
}

/** Atualizações de dados aplicadas uma única vez. Retorna true se alterou o estado. */
function migrateState(state) {
  let changed = false;
  if (!state.meta.removed_participants_v1) {
    for (const [name, posto] of REMOVED_PARTICIPANTS) {
      const po = state.postos.find((p) => p.name === posto);
      const row = po && state.participants.filter((p) => p.name === name && p.posto_id === po.id).sort((a, b) => a.id - b.id)[0];
      if (!row || state.draws.some((d) => d.participant_id === row.id && d.status === 'pendente')) continue;
      state.draws.forEach((d) => { if (d.participant_id === row.id) d.participant_id = null; });
      state.participants = state.participants.filter((p) => p.id !== row.id);
    }
    state.meta.removed_participants_v1 = nowIso();
    changed = true;
  }
  if (!state.meta.default_prize_seeded) {
    const ts = nowIso();
    const order = Math.max(0, ...state.prizes.map((p) => p.sort_order)) + 1;
    state.prizes.push({ id: ++state.seq.prizes, ...DEFAULT_PRIZE, sort_order: order, created_at: ts, updated_at: ts });
    state.meta.default_prize_seeded = ts;
    changed = true;
  }
  return changed;
}

let queue = Promise.resolve();
/** Executa uma operação com o estado carregado; grava se `write` for true. Serializado. */
function withState(write, fn) {
  const run = queue.then(async () => {
    let state = await loadState();
    let dirty = false;
    if (!state) { state = seedState(); dirty = true; }
    if (migrateState(state)) dirty = true;
    const now = Date.now();
    const before = state.sessions.length;
    state.sessions = state.sessions.filter((s) => s.expires > now);
    if (state.sessions.length !== before) dirty = true;
    const result = await fn(state);
    if (write || dirty) await saveState(state);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

/* ------------------------------------------------------------------ Utilidades */
const clone = (v) => JSON.parse(JSON.stringify(v));

function fold(s) {
  return String(s).replace(/\s+/g, ' ').trim().normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
}

function cleanName(value, field = 'Nome', maxLen = 120) {
  if (typeof value !== 'string') fail(400, `${field} é obrigatório.`, 'validation');
  const v = value.replace(/\s+/g, ' ').trim();
  if (!v) fail(400, `${field} é obrigatório.`, 'validation');
  if (v.length > maxLen) fail(400, `${field} deve ter no máximo ${maxLen} caracteres.`, 'validation');
  return v;
}

function cleanImageUrl(value, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) fail(400, 'A fotografia do prêmio é obrigatória.', 'validation');
    return '';
  }
  const ok = typeof value === 'string' && (
    /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value) ||
    /^\/assets\/logos\/[\w\-.]+\.png$/.test(value) ||
    /^\/assets\/premios\/[\w\-.]+\.(jpg|png|webp)$/.test(value));
  if (!ok) fail(400, 'Imagem inválida.', 'validation');
  return value;
}

function cleanSettings(payload) {
  if (!payload || typeof payload !== 'object') fail(400, 'Dados inválidos.', 'validation');
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    const spec = SETTINGS_SCHEMA[key];
    if (!spec) continue;
    const [kind, min, max] = spec;
    if (kind === 'str') {
      if (typeof value !== 'string') fail(400, `Valor inválido para ${key}.`, 'validation');
      const v = value.trim();
      if (v.length < min || v.length > max) fail(400, `O texto deve ter entre ${min} e ${max} caracteres.`, 'validation');
      out[key] = v;
    } else if (kind === 'bool') {
      if (typeof value !== 'boolean') fail(400, `Valor inválido para ${key}.`, 'validation');
      out[key] = value;
    } else if (kind === 'int' || kind === 'float') {
      if (typeof value !== 'number' || !Number.isFinite(value)) fail(400, `Valor inválido para ${key}.`, 'validation');
      const v = kind === 'int' ? Math.round(value) : Math.round(value * 100) / 100;
      if (v < min || v > max) fail(400, `Valor fora do intervalo permitido (${min}–${max}).`, 'validation');
      out[key] = v;
    } else if (kind === 'image') {
      out[key] = cleanImageUrl(value, true);
    }
  }
  return out;
}

/** Inteiro uniforme em [0, n) com o gerador criptográfico do navegador. */
function randBelow(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return buf[0] % n;
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2_sha256$240000$${hex(salt)}$${await pbkdf2(pw, salt, 240000)}`;
}
async function verifyPassword(pw, stored) {
  try {
    const [, it, saltHex, digest] = String(stored).split('$');
    return (await pbkdf2(pw, unhex(saltHex), parseInt(it, 10))) === digest;
  } catch { return false; }
}
const tokenHash = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));

function validateNewPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 6) fail(400, 'A senha deve ter pelo menos 6 caracteres.', 'validation');
  if (pw.length > 128) fail(400, 'Senha muito longa.', 'validation');
  return pw;
}

async function createSession(state) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Date.now() + SESSION_HOURS * 3600 * 1000;
  state.sessions.push({ hash: await tokenHash(token), expires });
  localStorage.setItem(SESSION_KEY, token);
}

async function isAuthenticated(state) {
  const tok = localStorage.getItem(SESSION_KEY);
  if (!tok) return false;
  const h = await tokenHash(tok);
  return state.sessions.some((s) => s.hash === h && s.expires > Date.now());
}

/* ------------------------------------------------------------------ Consultas */
const postoName = (state, id) => state.postos.find((p) => p.id === id)?.name || '';
const isLive = (d) => d.status === 'pendente' || d.status === 'confirmado';

function prizeRows(state) {
  return [...state.prizes].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id).map((p) => {
    const drawn = state.draws.filter((d) => d.prize_id === p.id && isLive(d)).length;
    const available = Math.max(0, p.quantity - drawn);
    return {
      id: p.id, name: p.name, description: p.description, image: p.image,
      quantity: p.quantity, drawn, available, status: available > 0 ? 'disponivel' : 'sorteado',
      created_at: p.created_at, updated_at: p.updated_at,
    };
  });
}

function postoRows(state) {
  return [...state.postos].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)).map((po) => {
    const members = state.participants.filter((pa) => pa.posto_id === po.id);
    return { id: po.id, name: po.name, total: members.length, active: members.filter((m) => m.active).length };
  });
}

function participantRows(state) {
  const wins = {};
  for (const d of [...state.draws].sort((a, b) => a.number - b.number)) {
    if (!isLive(d) || d.participant_id == null) continue;
    (wins[d.participant_id] ||= []).push({ draw_id: d.id, number: d.number, prize_name: d.prize_name, status: d.status });
  }
  return [...state.participants].sort((a, b) => a.id - b.id).map((r) => ({
    id: r.id, name: r.name, active: !!r.active, posto_id: r.posto_id, posto: postoName(state, r.posto_id),
    created_at: r.created_at, wins: wins[r.id] || [],
  }));
}

function drawDict(d) {
  return {
    id: d.id, number: d.number, participant_id: d.participant_id, participant_name: d.participant_name,
    participant_posto: d.participant_posto, prize_id: d.prize_id, prize_name: d.prize_name,
    prize_image: d.prize_image, status: d.status, pool_size: d.pool_size, created_at: d.created_at,
    confirmed_at: d.confirmed_at, annulled_at: d.annulled_at,
  };
}

function eligiblePool(state) {
  let pool = state.participants.filter((p) => p.active);
  if (!state.settings.allow_multiple_wins) {
    const won = new Set(state.draws.filter((d) => isLive(d) && d.participant_id != null).map((d) => d.participant_id));
    pool = pool.filter((p) => !won.has(p.id));
  }
  return pool.sort((a, b) => a.id - b.id).map((p) => ({ id: p.id, name: p.name, posto: postoName(state, p.posto_id) }));
}

function stats(state) {
  const prizes = prizeRows(state);
  const active = state.participants.filter((p) => p.active).length;
  const count = (s) => state.draws.filter((d) => d.status === s).length;
  return {
    participants_total: state.participants.length,
    participants_active: active,
    participants_inactive: state.participants.length - active,
    postos_total: state.postos.length,
    eligible_now: eligiblePool(state).length,
    prizes_total: prizes.length,
    prize_units_total: prizes.reduce((s, x) => s + x.quantity, 0),
    prize_units_available: prizes.reduce((s, x) => s + x.available, 0),
    prize_units_drawn: prizes.reduce((s, x) => s + x.drawn, 0),
    prizes_available: prizes.filter((x) => x.available > 0).length,
    prizes_drawn: prizes.filter((x) => x.available === 0).length,
    draws_confirmed: count('confirmado'),
    draws_pending: count('pendente'),
    draws_annulled: count('anulado'),
  };
}

function resolvePosto(state, body) {
  if (body.posto_name !== undefined && body.posto_name !== null && body.posto_name !== '') {
    const name = cleanName(body.posto_name, 'Nome do posto', 80);
    const existing = state.postos.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing.id;
    const order = Math.max(0, ...state.postos.map((p) => p.sort_order)) + 1;
    const id = ++state.seq.postos;
    state.postos.push({ id, name, sort_order: order, created_at: nowIso() });
    return id;
  }
  const pid = body.posto_id;
  if (!Number.isInteger(pid)) fail(400, 'Selecione o posto do funcionário.', 'validation');
  if (!state.postos.some((p) => p.id === pid)) fail(400, 'Posto não encontrado.', 'validation');
  return pid;
}

function assertNoDuplicate(state, name, postoId, excludeId = null) {
  const key = fold(name);
  for (const r of state.participants) {
    if (r.posto_id === postoId && r.id !== excludeId && fold(r.name) === key) {
      fail(409, `“${r.name}” já está cadastrado no ${postoName(state, postoId)} (inscrição #${String(r.id).padStart(3, '0')}).`, 'duplicate');
    }
  }
}

function prizePayload(body, partial = false, current = null) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  if (!partial || has('name')) out.name = cleanName(body.name, 'Nome do produto', 120);
  if (!partial || has('description')) {
    const d = body.description || '';
    if (typeof d !== 'string' || d.trim().length > 600) fail(400, 'A descrição deve ter no máximo 600 caracteres.', 'validation');
    out.description = d.trim();
  }
  if (!partial || has('quantity')) {
    const q = body.quantity;
    if (!Number.isInteger(q) || q < 1 || q > 999) fail(400, 'A quantidade deve ser um número inteiro entre 1 e 999.', 'validation');
    if (current && q < current.drawn) fail(400, `A quantidade não pode ser menor que o total já sorteado (${current.drawn}).`, 'validation');
    out.quantity = q;
  }
  if (!partial || has('image')) out.image = cleanImageUrl(body.image, true);
  return out;
}

/* ------------------------------------------------------------------ Exportação */
const EXPORT_HEADERS = ['Nº do sorteio', 'Ganhador', 'Posto', 'Prêmio', 'Data', 'Horário', 'Situação',
  'Participantes concorrendo', 'Confirmado em'];
const STATUS_LABEL = { confirmado: 'Confirmado', pendente: 'Pendente', anulado: 'Anulado' };

function exportRows(state) {
  // As datas são gravadas no horário local (com fuso); usa os campos do texto diretamente.
  const parts = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(iso || '');
    return m ? { date: `${m[3]}/${m[2]}/${m[1]}`, time: `${m[4]}:${m[5]}:${m[6]}` } : { date: '', time: '' };
  };
  return [...state.draws].sort((a, b) => a.number - b.number).map((r) => {
    const c = parts(r.created_at);
    const conf = r.confirmed_at ? (() => { const x = parts(r.confirmed_at); return `${x.date} ${x.time}`; })() : '';
    return [r.number, r.participant_name, r.participant_posto, r.prize_name, c.date, c.time, STATUS_LABEL[r.status], r.pool_size, conf];
  });
}

function buildCsv(rows) {
  const q = (v) => {
    const s = String(v ?? '');
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [EXPORT_HEADERS, ...rows].map((r) => r.map(q).join(';')).join('\r\n') + '\r\n';
  return new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
}

const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function buildXlsx(rows) {
  const col = (i) => { let s = ''; i += 1; while (i) { const rem = (i - 1) % 26; s = String.fromCharCode(65 + rem) + s; i = Math.floor((i - 1) / 26); } return s; };
  const cell = (ref, v, style) => {
    const st = style ? ` s="${style}"` : '';
    return typeof v === 'number'
      ? `<c r="${ref}"${st}><v>${v}</v></c>`
      : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xmlEscape(v ?? '')}</t></is></c>`;
  };
  const all = [EXPORT_HEADERS, ...rows];
  const xmlRows = all.map((row, ri) => `<row r="${ri + 1}">${row.map((v, ci) => cell(`${col(ci)}${ri + 1}`, v, ri === 0 ? 1 : 0)).join('')}</row>`).join('');
  const widths = [14, 32, 22, 36, 12, 10, 13, 24, 20];
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const last = `${col(EXPORT_HEADERS.length - 1)}${all.length}`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = {
    '[Content_Types].xml': head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '</Types>',
    '_rels/.rels': head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>',
    'xl/workbook.xml': head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
      + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<sheets><sheet name="Histórico de sorteios" sheetId="1" r:id="rId1"/></sheets>'
      + `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Histórico de sorteios'!$A$1:$${col(EXPORT_HEADERS.length - 1)}$${all.length}</definedName></definedNames>`
      + '</workbook>',
    'xl/_rels/workbook.xml.rels': head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
      + '</Relationships>',
    'xl/worksheets/sheet1.xml': head + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      + `<cols>${cols}</cols><sheetData>${xmlRows}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`,
    'xl/styles.xml': head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
      + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FF2B3A67"/></patternFill></fill></fills>'
      + '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
      + '<cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>',
  };
  return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Arquivo ZIP sem compressão (suficiente para o .xlsx). */
function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cenSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)]);
}

/* ------------------------------------------------------------------ Uploads */
async function sniffImage(blob) {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const str = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && str(1, 4) === 'PNG') return 'png';
  if (str(0, 4) === 'RIFF' && str(8, 12) === 'WEBP') return 'webp';
  if (str(0, 6) === 'GIF87a' || str(0, 6) === 'GIF89a') return 'gif';
  return null;
}

function blobToDataUrl(blob, type) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^;]*;/, `data:image/${type};`));
    r.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    r.readAsDataURL(blob);
  });
}

/* ------------------------------------------------------------------ Rotas */
const routes = [];
const route = (method, pattern, auth, fn) => routes.push({ method, rx: new RegExp(`^${pattern}$`), auth, fn });

route('GET', '/api/public', false, async (s) => ({
  settings: { ...s.settings }, stats: stats(s), prizes: prizeRows(s),
  auth: { configured: !!s.meta.admin_password, authenticated: await isAuthenticated(s) },
}));

route('POST', '/api/auth/setup', false, async (s, body) => {
  if (s.meta.admin_password) fail(409, 'A senha de administrador já foi definida.', 'already_configured');
  s.meta.admin_password = await hashPassword(validateNewPassword(body.password));
  await createSession(s);
  return { ok: true };
});

route('POST', '/api/auth/login', false, async (s, body) => {
  const now = Date.now();
  while (loginAttempts.length && now - loginAttempts[0] > 60000) loginAttempts.shift();
  if (loginAttempts.length >= 6) fail(429, 'Muitas tentativas. Aguarde um minuto e tente novamente.', 'rate_limited');
  if (!s.meta.admin_password) fail(409, 'Defina a senha de administrador primeiro.', 'not_configured');
  if (typeof body.password !== 'string' || !(await verifyPassword(body.password, s.meta.admin_password))) {
    loginAttempts.push(now);
    fail(401, 'Senha incorreta.', 'invalid_password');
  }
  loginAttempts.length = 0;
  await createSession(s);
  return { ok: true };
});

route('POST', '/api/auth/logout', false, async (s) => {
  const tok = localStorage.getItem(SESSION_KEY);
  if (tok) {
    const h = await tokenHash(tok);
    s.sessions = s.sessions.filter((x) => x.hash !== h);
  }
  localStorage.removeItem(SESSION_KEY);
  return { ok: true };
});

route('POST', '/api/auth/password', true, async (s, body) => {
  if (!(await verifyPassword(String(body.current ?? ''), s.meta.admin_password || ''))) {
    fail(400, 'A senha atual está incorreta.', 'invalid_password');
  }
  s.meta.admin_password = await hashPassword(validateNewPassword(body.new));
  s.sessions = [];
  await createSession(s);
  return { ok: true };
});

route('GET', '/api/dashboard', true, (s) => ({
  stats: stats(s),
  recent: [...s.draws].sort((a, b) => b.number - a.number).slice(0, 6).map(drawDict),
  prizes: prizeRows(s),
}));

route('GET', '/api/participants', true, (s) => ({ participants: participantRows(s) }));

route('POST', '/api/participants', true, (s, body) => {
  let clean;
  if (body.names !== undefined && body.names !== null) {
    if (!Array.isArray(body.names) || !body.names.length) fail(400, 'Informe ao menos um nome.', 'validation');
    if (body.names.length > 2000) fail(400, 'Máximo de 2000 nomes por vez.', 'validation');
    clean = body.names.map((n) => cleanName(n));
  } else {
    clean = [cleanName(body.name)];
  }
  const active = body.active !== false;
  const postoId = resolvePosto(s, body);
  const ts = nowIso();
  const ids = [];
  for (const n of clean) {
    assertNoDuplicate(s, n, postoId);
    const id = ++s.seq.participants;
    s.participants.push({ id, name: n, active, posto_id: postoId, created_at: ts, updated_at: ts });
    ids.push(id);
  }
  return { ok: true, ids, count: ids.length, posto_id: postoId };
});

route('PUT', '/api/participants/(\\d+)', true, (s, body, id) => {
  const row = s.participants.find((p) => p.id === +id);
  if (!row) fail(404, 'Participante não encontrado.', 'not_found');
  const name = 'name' in body ? cleanName(body.name) : row.name;
  let active = row.active;
  if ('active' in body) {
    if (typeof body.active !== 'boolean') fail(400, 'Status inválido.', 'validation');
    active = body.active;
  }
  let postoId = row.posto_id;
  if ('posto_id' in body || body.posto_name) postoId = resolvePosto(s, body);
  if (postoId != null && ('name' in body || postoId !== row.posto_id)) assertNoDuplicate(s, name, postoId, row.id);
  Object.assign(row, { name, active, posto_id: postoId, updated_at: nowIso() });
  return { ok: true };
});

route('DELETE', '/api/participants/(\\d+)', true, (s, _b, id) => {
  const pid = +id;
  if (!s.participants.some((p) => p.id === pid)) fail(404, 'Participante não encontrado.', 'not_found');
  if (s.draws.some((d) => d.participant_id === pid && d.status === 'pendente')) {
    fail(409, 'Este participante tem um sorteio pendente. Confirme o resultado antes.', 'pending');
  }
  s.draws.forEach((d) => { if (d.participant_id === pid) d.participant_id = null; });
  s.participants = s.participants.filter((p) => p.id !== pid);
  return { ok: true };
});

route('GET', '/api/postos', true, (s) => ({ postos: postoRows(s) }));

route('POST', '/api/postos', true, (s, body) => {
  const name = cleanName(body.name, 'Nome do posto', 80);
  if (s.postos.some((p) => fold(p.name) === fold(name))) fail(409, `O posto “${name}” já existe.`, 'duplicate');
  return { ok: true, id: resolvePosto(s, { posto_name: name }) };
});

route('PUT', '/api/postos/(\\d+)', true, (s, body, id) => {
  const posto = s.postos.find((p) => p.id === +id);
  if (!posto) fail(404, 'Posto não encontrado.', 'not_found');
  const name = cleanName(body.name, 'Nome do posto', 80);
  if (s.postos.some((p) => fold(p.name) === fold(name) && p.id !== +id)) fail(409, `O posto “${name}” já existe.`, 'duplicate');
  posto.name = name;
  return { ok: true };
});

route('DELETE', '/api/postos/(\\d+)', true, (s, _b, id) => {
  if (s.participants.some((p) => p.posto_id === +id)) {
    fail(409, 'Este posto tem funcionários vinculados. Mova-os ou exclua-os antes.', 'in_use');
  }
  s.postos = s.postos.filter((p) => p.id !== +id);
  return { ok: true };
});

route('GET', '/api/prizes', true, (s) => ({ prizes: prizeRows(s) }));

route('POST', '/api/prizes', true, (s, body) => {
  const data = prizePayload(body);
  const ts = nowIso();
  const id = ++s.seq.prizes;
  const order = Math.max(0, ...s.prizes.map((p) => p.sort_order)) + 1;
  s.prizes.push({ id, ...data, sort_order: order, created_at: ts, updated_at: ts });
  return { ok: true, id };
});

route('PUT', '/api/prizes/(\\d+)', true, (s, body, id) => {
  const current = prizeRows(s).find((p) => p.id === +id);
  if (!current) fail(404, 'Prêmio não encontrado.', 'not_found');
  const data = prizePayload(body, true, current);
  if (Object.keys(data).length) Object.assign(s.prizes.find((p) => p.id === +id), data, { updated_at: nowIso() });
  return { ok: true };
});

route('DELETE', '/api/prizes/(\\d+)', true, (s, _b, id) => {
  const pid = +id;
  if (!s.prizes.some((p) => p.id === pid)) fail(404, 'Prêmio não encontrado.', 'not_found');
  if (s.draws.some((d) => d.prize_id === pid && d.status === 'pendente')) {
    fail(409, 'Este prêmio tem um sorteio pendente. Confirme o resultado antes.', 'pending');
  }
  s.draws.forEach((d) => { if (d.prize_id === pid) d.prize_id = null; });
  s.prizes = s.prizes.filter((p) => p.id !== pid);
  return { ok: true };
});

route('GET', '/api/draws', true, (s) => ({ draws: [...s.draws].sort((a, b) => b.number - a.number).map(drawDict) }));

route('GET', '/api/draws/pending', true, (s) => {
  const d = [...s.draws].filter((x) => x.status === 'pendente').sort((a, b) => b.number - a.number)[0];
  return { draw: d ? drawDict(d) : null };
});

route('POST', '/api/draws', true, (s, body) => {
  // O ganhador é definido aqui, com o gerador criptográfico do navegador (crypto.getRandomValues),
  // e gravado ANTES da animação. A roleta apenas apresenta o resultado já registrado.
  const pid = body.prize_id;
  if (!Number.isInteger(pid)) fail(400, 'Selecione um prêmio.', 'validation');
  const pending = s.draws.find((d) => d.status === 'pendente');
  if (pending) fail(409, 'Existe um resultado pendente de confirmação.', 'pending_exists', { draw: drawDict(pending) });
  const prize = prizeRows(s).find((p) => p.id === pid);
  if (!prize) fail(404, 'Prêmio não encontrado.', 'not_found');
  if (prize.available <= 0) fail(409, 'Este prêmio já foi sorteado.', 'prize_unavailable');
  const pool = eligiblePool(s);
  if (!pool.length) fail(409, 'Não há participantes ativos aptos para o sorteio.', 'no_participants');

  const index = randBelow(pool.length);
  const winner = pool[index];
  const number = Math.max(0, ...s.draws.map((d) => d.number)) + 1;
  const d = {
    id: ++s.seq.draws, number, participant_id: winner.id, participant_name: winner.name,
    participant_posto: winner.posto, prize_id: prize.id, prize_name: prize.name, prize_image: prize.image,
    status: 'pendente', pool_size: pool.length, pool_ids: pool.map((p) => p.id), random_index: index,
    created_at: nowIso(), confirmed_at: null, annulled_at: null,
  };
  s.draws.push(d);
  return { draw: drawDict(d), pool: pool.map((p) => ({ name: p.name, posto: p.posto })) };
});

route('POST', '/api/draws/(\\d+)/confirm', true, (s, _b, id) => {
  const d = s.draws.find((x) => x.id === +id);
  if (!d) fail(404, 'Sorteio não encontrado.', 'not_found');
  if (d.status === 'anulado') fail(409, 'Este sorteio foi anulado e não pode ser confirmado.', 'annulled');
  if (d.status === 'pendente') Object.assign(d, { status: 'confirmado', confirmed_at: nowIso() });
  return { draw: drawDict(d) };
});

route('GET', '/api/settings', true, (s) => ({ settings: { ...s.settings }, defaults: { ...DEFAULT_SETTINGS } }));

route('PUT', '/api/settings', true, (s, body) => {
  Object.assign(s.settings, cleanSettings(body));
  return { settings: { ...s.settings } };
});

/* ------------------------------------------------------------------ Interface pública */
/** Atende uma requisição da API no próprio navegador. Lança LocalError em caso de erro. */
export async function handle(method, url, body) {
  const path = url.split('?')[0];
  if (method === 'POST' && path === '/api/uploads') {
    if (!(body instanceof Blob) || !body.size) fail(400, 'Nenhum arquivo enviado.', 'validation');
    if (body.size > MAX_UPLOAD_BYTES) fail(413, 'Arquivo muito grande.', 'too_large');
    const type = await sniffImage(body);
    if (!type) fail(400, 'Formato não suportado. Use JPG, PNG, WEBP ou GIF.', 'validation');
    return { ok: true, url: await blobToDataUrl(body, type) };
  }
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.rx.exec(path);
    if (!m) continue;
    const write = method !== 'GET';
    return withState(write, async (state) => {
      if (r.auth && !(await isAuthenticated(state))) fail(401, 'Sessão expirada. Faça login novamente.', 'unauthorized');
      // Trabalha numa cópia: se a operação falhar, nada é gravado (como uma transação).
      const work = write ? clone(state) : state;
      const result = await r.fn(work, body && typeof body === 'object' && !(body instanceof Blob) ? body : {}, ...m.slice(1));
      if (write) Object.assign(state, work);
      return clone(result);
    });
  }
  fail(404, 'Recurso não encontrado.', 'not_found');
}

/** Gera o arquivo de exportação do histórico (csv ou xlsx). */
export async function exportFile(fmt) {
  return withState(false, async (state) => {
    if (!(await isAuthenticated(state))) fail(401, 'Sessão expirada. Faça login novamente.', 'unauthorized');
    const rows = exportRows(state);
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
    return { blob: fmt === 'csv' ? buildCsv(rows) : buildXlsx(rows), filename: `historico-sorteios_${stamp}.${fmt}` };
  });
}
