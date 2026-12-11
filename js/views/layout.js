// Estrutura do painel administrativo: menu lateral + barra superior.
import { api } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import { esc, toast, fullscreen } from '../ui.js';
import { sfx } from '../sound.js';

const NAV = [
  { path: '/admin', label: 'Dashboard', icon: 'dashboard' },
  { path: '/sorteio', label: 'Realizar sorteio', icon: 'sparkles', draw: true },
  { path: '/admin/participantes', label: 'Participantes', icon: 'users', count: (s) => s.participants_active },
  { path: '/admin/premios', label: 'Prêmios', icon: 'gift', count: (s) => s.prize_units_available },
  { path: '/admin/historico', label: 'Histórico', icon: 'history', count: (s) => s.draws_confirmed + s.draws_pending },
  { path: '/admin/configuracoes', label: 'Configurações', icon: 'settings' },
];

/**
 * Monta o layout e retorna o elemento de conteúdo.
 * @returns {{ content: HTMLElement, actions: HTMLElement, shell: HTMLElement }}
 */
export function adminShell(root, { active, title, subtitle = '', actions = '', navigate }) {
  const s = store.settings;
  const st = store.stats;
  root.innerHTML = `
  <div class="shell">
    <aside class="sidebar" aria-label="Menu principal">
      <a class="sidebar__brand" href="#/" title="Tela inicial">
        <img class="wc" src="${esc(s.logo_wincash)}" alt="WincashBR">
        <span class="plus">+</span>
        <img class="m2" src="${esc(s.logo_2m)}" alt="Rede 2M">
      </a>
      <div class="sidebar__label">Menu</div>
      <nav class="nav">
        ${NAV.map((n) => `
          <a class="nav__item ${n.draw ? 'nav__item--draw' : ''} ${n.path === active ? 'is-active' : ''}" href="#${n.path}" ${n.draw ? 'data-draw' : ''}>
            ${icon(n.icon)} <span>${n.label}</span>
            ${n.count ? `<span class="nav__count">${n.count(st)}</span>` : ''}
          </a>`).join('')}
      </nav>
      <div class="sidebar__foot">
        <a class="nav__item" href="#/">${icon('monitor')} <span>Tela de apresentação</span></a>
        <button class="nav__item" data-logout style="border:0;background:none;cursor:pointer;width:100%">${icon('logout')} <span>Sair</span></button>
      </div>
    </aside>
    <div class="scrim" data-scrim></div>
    <main class="main">
      <header class="topbar">
        <button class="icon-btn topbar__menu" data-menu aria-label="Abrir menu">${icon('menu')}</button>
        <div class="topbar__title"><h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
        <div class="topbar__actions">${actions}</div>
      </header>
      <div class="content view"></div>
    </main>
  </div>`;

  const shell = root.querySelector('.shell');
  root.querySelector('[data-menu]').onclick = () => shell.classList.add('is-nav-open');
  root.querySelector('[data-scrim]').onclick = () => shell.classList.remove('is-nav-open');
  root.querySelector('[data-draw]').addEventListener('click', () => {
    sfx.unlock();
    if (store.settings.fullscreen_on_draw) fullscreen.enter();
  });
  root.querySelector('[data-logout]').onclick = async () => {
    try { await api.logout(); } catch { /* ignore */ }
    toast('info', 'Sessão encerrada', 'Você saiu do painel administrativo.');
    navigate('/');
  };
  return { shell, content: root.querySelector('.content'), actions: root.querySelector('.topbar__actions') };
}
