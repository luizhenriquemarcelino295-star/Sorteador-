// Componentes reutilizáveis de interface.
import { icon } from './icons.js';
import { api } from './api.js';

/** Escapa texto para inserção segura em HTML. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function initials(name) {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function formatDate(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  const date = d.toLocaleDateString('pt-BR');
  return withTime ? `${date} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : date;
}
export function formatTime(iso) {
  return iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
}
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const pad = (n, len = 2) => String(n).padStart(len, '0');

export function normalize(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/* ------------------------------------------------------------------ Toasts */
export function toast(type, title, message = '', duration = 4200) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  const ic = { success: 'checkCircle', error: 'alert', info: 'info' }[type] || 'info';
  el.className = `toast toast--${type}`;
  el.innerHTML = `
    <div class="toast__icon">${icon(ic)}</div>
    <div><div class="toast__title">${esc(title)}</div>${message ? `<div class="toast__msg">${esc(message)}</div>` : ''}</div>
    <button class="toast__close" aria-label="Fechar">${icon('x')}</button>
    <div class="toast__bar" style="animation-duration:${duration}ms"></div>`;
  root.appendChild(el);
  const close = () => {
    if (el.classList.contains('is-leaving')) return;
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 350);
  };
  el.querySelector('.toast__close').onclick = close;
  setTimeout(close, duration);
  while (root.children.length > 4) root.firstElementChild.remove();
}
export const toastError = (err, title = 'Algo deu errado') => toast('error', title, err?.message || String(err));

/* ------------------------------------------------------------------ Modal */
export function openModal({ title = '', subtitle = '', body = '', footer = '', size = '', dismissible = true, onClose } = {}) {
  const root = document.getElementById('modal-root');
  const el = document.createElement('div');
  el.className = `modal ${size ? 'modal--' + size : ''}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `
    <div class="modal__backdrop"></div>
    <div class="modal__panel">
      ${title ? `<div class="modal__head"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
        <button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button></div>` : ''}
      <div class="modal__body">${body}</div>
      ${footer ? `<div class="modal__foot">${footer}</div>` : ''}
    </div>`;
  root.appendChild(el);
  const prevFocus = document.activeElement;
  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 250);
    prevFocus?.focus?.();
    onClose?.(result);
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && dismissible) { e.stopPropagation(); close(); }
    if (e.key === 'Tab') { // mantém o foco dentro do modal
      const f = $$('button:not(:disabled), input:not(:disabled), textarea, select, [tabindex]:not([tabindex="-1"])', el).filter((n) => n.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  if (dismissible) el.querySelector('.modal__backdrop').onclick = () => close();
  $$('[data-close]', el).forEach((b) => (b.onclick = () => close()));
  requestAnimationFrame(() => (el.querySelector('[autofocus]') || el.querySelector('input, textarea') || el.querySelector('.modal__foot .btn--primary, .modal__foot .btn--danger-solid'))?.focus());
  return { el, close };
}

/** Confirmação elegante. Retorna Promise<boolean>. */
export function confirmDialog({ title, message, confirmText = 'Confirmar', cancelText = 'Cancelar', danger = false, iconName } = {}) {
  return new Promise((resolve) => {
    const m = openModal({
      size: 'sm',
      body: `
        <div class="confirm__icon confirm__icon--${danger ? 'danger' : 'gold'}">${icon(iconName || (danger ? 'trash' : 'info'))}</div>
        <h2 style="font-size:20px">${esc(title)}</h2>
        <p class="confirm__text">${message}</p>`,
      footer: `
        <button class="btn btn--ghost" data-close>${esc(cancelText)}</button>
        <button class="btn ${danger ? 'btn--danger-solid' : 'btn--primary'}" data-ok>${esc(confirmText)}</button>`,
      onClose: (r) => resolve(r === true),
    });
    m.el.querySelector('[data-ok]').onclick = () => m.close(true);
  });
}

/* ------------------------------------------------------------------ Helpers de formulário */
export async function withLoading(btn, fn) {
  if (!btn) return fn();
  btn.classList.add('is-loading');
  btn.disabled = true;
  try { return await fn(); }
  finally { btn.classList.remove('is-loading'); btn.disabled = false; }
}

export function setFieldError(field, message) {
  if (!field) return;
  field.classList.toggle('has-error', !!message);
  const e = field.querySelector('.field__error');
  if (e) e.textContent = message || '';
}
export function clearErrors(root) { $$('.field.has-error', root).forEach((f) => setFieldError(f, '')); }

export function emptyState({ iconName = 'inbox', title, text = '', action = '' }) {
  return `<div class="empty"><div class="empty__icon">${icon(iconName)}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}

/* ------------------------------------------------------------------ Upload de imagens */
/**
 * Redimensiona a imagem no navegador (mantendo transparência) e envia ao servidor.
 * Retorna a URL pública armazenada.
 */
export async function processAndUpload(file, { maxSize = 1600, keepPng = false } = {}) {
  if (!file || !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
    throw new Error('Selecione uma imagem JPG, PNG, WEBP ou GIF.');
  }
  if (file.size > 25 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 25 MB.');
  let blob = file;
  if (file.type !== 'image/gif') {
    const bmp = await loadImage(file);
    const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height));
    if (scale < 1 || file.size > 1.5 * 1024 * 1024 || keepPng) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const type = keepPng || file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
      blob = await new Promise((res) => canvas.toBlob(res, type, 0.9));
      if (!blob) throw new Error('Não foi possível processar a imagem.');
    }
  }
  if (blob.size > 10 * 1024 * 1024) throw new Error('A imagem processada ficou muito grande. Tente outra.');
  const { url } = await api.upload(blob);
  return url;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Arquivo de imagem inválido ou corrompido.')); };
    img.src = url;
  });
}

/** Liga um dropzone (.dropzone) ao upload. onChange(url) é chamado após o envio. */
export function bindDropzone(zone, { onChange, keepPng = false, maxSize = 1600 } = {}) {
  const input = zone.querySelector('input[type=file]');
  const handle = async (file) => {
    if (!file) return;
    zone.classList.add('is-uploading');
    const sp = document.createElement('div');
    sp.className = 'spinner spinner--lg';
    zone.appendChild(sp);
    try {
      const url = await processAndUpload(file, { keepPng, maxSize });
      renderDropzonePreview(zone, url);
      onChange?.(url);
    } catch (err) {
      toastError(err, 'Falha no envio da imagem');
    } finally {
      zone.classList.remove('is-uploading');
      sp.remove();
      input.value = '';
    }
  };
  input.addEventListener('change', () => handle(input.files[0]));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('is-over'); handle(e.dataTransfer.files[0]); });
}

export function dropzoneHTML(url, { label = 'Arraste a foto aqui', hint = 'ou clique para selecionar · JPG, PNG ou WEBP', cls = '' } = {}) {
  return `<label class="dropzone ${cls}">
    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif">
    <div class="dropzone__empty" ${url ? 'hidden' : ''}>${icon('upload')}<b>${esc(label)}</b><span class="subtle">${esc(hint)}</span></div>
    <div class="dropzone__preview" ${url ? '' : 'hidden'}>${url ? `<img src="${esc(url)}" alt="">` : ''}</div>
    <span class="dropzone__change btn btn--secondary btn--sm" ${url ? '' : 'hidden'}>${icon('image')} Trocar</span>
  </label>`;
}

function renderDropzonePreview(zone, url) {
  zone.querySelector('.dropzone__empty').hidden = true;
  const prev = zone.querySelector('.dropzone__preview');
  prev.hidden = false;
  prev.innerHTML = `<img src="${esc(url)}" alt="">`;
  zone.querySelector('.dropzone__change').hidden = false;
}

/* ------------------------------------------------------------------ Contador animado */
export function countUp(el, to, duration = 900) {
  const from = 0;
  const start = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - start) / duration);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ------------------------------------------------------------------ Tela cheia */
export const fullscreen = {
  get active() { return !!document.fullscreenElement; },
  async enter() { try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* bloqueado pelo navegador */ } },
  async exit() { try { if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* ignore */ } },
  toggle() { return this.active ? this.exit() : this.enter(); },
};

/* ------------------------------------------------------------------ Marcas */
export function lockupHTML(settings, cls = '') {
  const wc = settings.logo_wincash ? `<img src="${esc(settings.logo_wincash)}" alt="WincashBR">` : '<span class="logo-slot">WINCASHBR</span>';
  const m2 = settings.logo_2m ? `<img src="${esc(settings.logo_2m)}" alt="Rede 2M">` : '<span class="logo-slot">2M</span>';
  return `<div class="lockup ${cls}">
    <div class="lockup__logo lockup__logo--wc">${wc}</div>
    <div class="lockup__x">${icon('plus')}</div>
    <div class="lockup__logo lockup__logo--2m">${m2}</div>
  </div>`;
}
