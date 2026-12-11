// Ponto de entrada: roteamento por hash e inicialização.
import { onUnauthorized, BROWSER_MODE } from './api.js';
import { store } from './store.js';
import { initFx } from './fx.js';
import { toast, esc } from './ui.js';
import { icon } from './icons.js';

import { renderHome } from './views/home.js';
import { renderLogin } from './views/login.js';
import { renderStage } from './views/stage.js';
import { renderDashboard } from './views/dashboard.js';
import { renderParticipants } from './views/participants.js';
import { renderPrizes } from './views/prizes.js';
import { renderHistory } from './views/history.js';
import { renderSettings } from './views/settings.js';

const routes = {
  '/': { view: renderHome },
  '/login': { view: renderLogin },
  '/sorteio': { view: renderStage, auth: true },
  '/admin': { view: renderDashboard, auth: true, admin: true },
  '/admin/participantes': { view: renderParticipants, auth: true, admin: true },
  '/admin/premios': { view: renderPrizes, auth: true, admin: true },
  '/admin/historico': { view: renderHistory, auth: true, admin: true },
  '/admin/configuracoes': { view: renderSettings, auth: true, admin: true },
};

const app = document.getElementById('app');
let cleanup = null;
let renderToken = 0;

export function navigate(path) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, query: new URLSearchParams(qs || '') };
}

async function render() {
  const token = ++renderToken;
  const { path, query } = parseHash();
  const route = routes[path];
  if (!route) return navigate('/');

  try {
    await store.refresh();
  } catch (err) {
    if (BROWSER_MODE) {
      app.innerHTML = `<div class="file-warning"><h1>Não foi possível carregar os dados</h1>
        <p>${esc(err.message)}</p>
        <p>Verifique se o navegador não está em modo anônimo e se permite salvar dados deste site.</p>
        <button class="btn btn--primary" onclick="location.reload()">${icon('rotate')} Tentar novamente</button></div>`;
      return;
    }
    app.innerHTML = `<div class="file-warning"><h1>Servidor indisponível</h1>
      <p>O sistema de sorteio não está em execução neste computador.</p>
      <p>Dê dois cliques em <b>INICIAR-SORTEIO.bat</b> na pasta do sistema. Esta tela se reconecta sozinha assim que ele voltar.</p>
      <p style="display:flex;align-items:center;justify-content:center;gap:10px;color:var(--text-3)"><span class="spinner"></span> Aguardando o servidor...</p>
      <button class="btn btn--primary" onclick="location.reload()">${icon('rotate')} Tentar agora</button></div>`;
    // Reconexão automática: tenta a cada 3 s e volta para a mesma tela quando o servidor responder.
    const retry = setInterval(async () => {
      if (token !== renderToken) return clearInterval(retry);
      try {
        await store.refresh();
        clearInterval(retry);
        render();
      } catch { /* continua aguardando */ }
    }, 3000);
    return;
  }
  if (token !== renderToken) return;

  if (route.auth && !store.auth.authenticated) {
    return navigate(`/login?next=${encodeURIComponent(path)}`);
  }
  if (path === '/login' && store.auth.authenticated) {
    return navigate(query.get('next') || '/admin');
  }

  // Fecha modais abertos ao trocar de tela
  document.querySelectorAll('#modal-root .modal').forEach((m) => m.remove());
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  document.body.classList.toggle('is-admin', !!route.admin);
  window.scrollTo(0, 0);
  cleanup = await route.view({ root: app, query, path, navigate });
}

onUnauthorized(() => {
  toast('info', 'Sessão encerrada', 'Faça login novamente para continuar.');
  const { path } = parseHash();
  navigate(`/login?next=${encodeURIComponent(path)}`);
});

window.addEventListener('hashchange', render);
initFx();
render();
