// Histórico de sorteios com busca, confirmação de pendentes e exportação.
import { api, BROWSER_MODE, downloadExport } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import { esc, normalize, toast, toastError, confirmDialog, emptyState, formatTime, plural } from '../ui.js';
import { adminShell } from './layout.js';

const STATUS = {
  confirmado: '<span class="badge badge--success">Confirmado</span>',
  pendente: '<span class="badge badge--warning">Pendente</span>',
  anulado: '<span class="badge badge--danger">Anulado</span>',
};

export async function renderHistory({ root, navigate }) {
  const { content, actions } = adminShell(root, {
    active: '/admin/historico', title: 'Histórico de sorteios', subtitle: 'Todos os resultados ficam registrados permanentemente', navigate,
    actions: `<a class="btn btn--secondary" href="${api.exportUrl('csv')}" download data-export>${icon('file')} Exportar CSV</a>
              <a class="btn btn--primary" href="${api.exportUrl('xlsx')}" download data-export>${icon('sheet')} Exportar Excel</a>`,
  });
  actions.querySelectorAll('[data-export]').forEach((a) => a.addEventListener('click', async (ev) => {
    if (BROWSER_MODE) {
      // Sem servidor: o arquivo é gerado no próprio navegador.
      ev.preventDefault();
      try {
        await downloadExport(/xlsx$/.test(a.getAttribute('href')) ? 'xlsx' : 'csv');
      } catch (err) {
        return toastError(err, 'Falha na exportação');
      }
    }
    toast('info', 'Exportação iniciada', 'O download começará em instantes.', 2500);
  }));

  let draws = [];
  let query = '';
  let filter = 'all';

  content.innerHTML = `
    <div class="toolbar">
      <div class="input-icon">${icon('search')}<input class="input" type="search" placeholder="Pesquisar por ganhador, posto, prêmio ou nº..." data-search aria-label="Pesquisar"></div>
      <div class="segmented" data-filters></div>
    </div>
    <div data-alert></div>
    <section class="card" data-table><div style="padding:22px;display:grid;gap:12px">${'<div class="skeleton" style="height:56px"></div>'.repeat(5)}</div></section>`;
  const tableEl = content.querySelector('[data-table]');
  const filtersEl = content.querySelector('[data-filters]');

  async function load() {
    try {
      draws = (await api.draws()).draws;
      draw();
    } catch (err) {
      toastError(err);
      tableEl.innerHTML = emptyState({ iconName: 'alert', title: 'Erro ao carregar histórico', text: err.message });
    }
  }

  function draw() {
    const counts = {
      all: draws.length,
      confirmado: draws.filter((d) => d.status === 'confirmado').length,
      pendente: draws.filter((d) => d.status === 'pendente').length,
      anulado: draws.filter((d) => d.status === 'anulado').length,
    };
    const labels = { all: 'Todos', confirmado: 'Confirmados', pendente: 'Pendentes', anulado: 'Anulados' };
    filtersEl.innerHTML = Object.keys(labels).filter((k) => k === 'all' || k === 'confirmado' || counts[k])
      .map((k) => `<button class="${filter === k ? 'is-active' : ''}" data-f="${k}">${labels[k]} <span>${counts[k]}</span></button>`).join('');

    content.querySelector('[data-alert]').innerHTML = counts.pendente
      ? `<div class="alert">${icon('alert')}<div class="alert__text"><b>Resultado pendente.</b> Um sorteio foi realizado mas ainda não foi confirmado. Confirme para registrar oficialmente.</div></div>` : '';

    if (!draws.length) {
      tableEl.innerHTML = emptyState({ iconName: 'trophy', title: 'Nenhum sorteio realizado', text: 'Quando os sorteios acontecerem, cada resultado ficará registrado aqui com data, horário e número.', action: `<a class="btn btn--primary" href="#/sorteio">${icon('sparkles')} Realizar primeiro sorteio</a>` });
      return;
    }
    const q = normalize(query.trim().replace(/^#/, ''));
    const rows = draws.filter((d) => (filter === 'all' || d.status === filter) &&
      (!q || normalize(d.participant_name).includes(q) || normalize(d.participant_posto || '').includes(q) || normalize(d.prize_name).includes(q) || String(d.number) === q));
    if (!rows.length) {
      tableEl.innerHTML = emptyState({ iconName: 'search', title: 'Nenhum resultado', text: 'Nenhum sorteio corresponde à pesquisa.' });
      return;
    }
    tableEl.innerHTML = `
      <div class="table-wrap"><table class="table table--cards">
        <thead><tr><th>Nº</th><th>Prêmio</th><th>Ganhador</th><th>Data e horário</th><th>Situação</th><th></th></tr></thead>
        <tbody>${rows.map((d) => `
          <tr class="${d.status === 'anulado' ? 'is-annulled' : ''}" data-id="${d.id}">
            <td style="width:80px"><span class="num-chip">#${String(d.number).padStart(2, '0')}</span></td>
            <td data-label="Prêmio"><div class="hist-prize">
              <div class="thumb">${d.prize_image ? `<img src="${esc(d.prize_image)}" alt="">` : icon('gift')}</div>
              <span style="font-weight:600">${esc(d.prize_name)}</span>
            </div></td>
            <td data-label="Ganhador"><div class="hist-winner">${esc(d.participant_name)}</div>${d.participant_posto ? `<div class="hist-posto">${icon('mapPin')}${esc(d.participant_posto)}</div>` : ''}<div class="subtle" style="font-size:12px">entre ${plural(d.pool_size, 'participante', 'participantes')}</div></td>
            <td data-label="Data e horário"><div class="hist-date">${new Date(d.created_at).toLocaleDateString('pt-BR')}<small>${formatTime(d.created_at)}</small></div></td>
            <td data-label="Situação">${STATUS[d.status]}</td>
            <td class="col-actions" style="width:auto">${d.status === 'pendente' ? `
              <button class="btn btn--primary btn--sm" data-confirm>${icon('check')} Confirmar</button>` : ''}
            </td>
          </tr>`).join('')}
        </tbody></table></div>
      <div class="table-foot"><span>${plural(rows.length, 'registro', 'registros')}</span><span>Resultados definidos por gerador aleatório criptográfico no servidor</span></div>`;
  }

  content.querySelector('[data-search]').addEventListener('input', (e) => { query = e.target.value; draw(); });
  filtersEl.addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; draw(); } });

  tableEl.addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const d = draws.find((x) => x.id === +tr.dataset.id);
    if (e.target.closest('[data-confirm]')) {
      try {
        await api.confirmDraw(d.id);
        toast('success', 'Resultado confirmado', `${d.participant_name} — ${d.prize_name}`);
        load();
        store.refresh().catch(() => {});
      } catch (err) { toastError(err); }
    }
  });

  await load();
}
