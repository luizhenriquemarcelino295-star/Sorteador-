// Gerenciamento de participantes: busca, filtros, cadastro (individual e em lote), edição, ativação e exclusão.
import { api } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import {
  esc, initials, normalize, toast, toastError, openModal, confirmDialog, withLoading,
  setFieldError, clearErrors, emptyState, plural,
} from '../ui.js';
import { adminShell } from './layout.js';

export async function renderParticipants({ root, navigate }) {
  const { content, actions } = adminShell(root, {
    active: '/admin/participantes', title: 'Participantes', subtitle: 'Cada registro é uma inscrição individual no sorteio', navigate,
    actions: `<button class="btn btn--secondary" data-bulk>${icon('listPlus')} Adicionar vários</button>
              <button class="btn btn--primary" data-add>${icon('plus')} Novo participante</button>`,
  });

  let list = [];
  let postos = [];
  let postoFilter = ''; // '' = todos · 'none' = sem posto · id
  let filter = 'all';
  let query = '';
  let highlight = new Set();

  content.innerHTML = `
    <div class="toolbar">
      <div class="input-icon">${icon('search')}<input class="input" type="search" placeholder="Pesquisar por nome ou posto..." data-search aria-label="Pesquisar"></div>
      <div class="select-wrap" title="Filtrar por posto">${icon('mapPin')}<select class="input select" data-posto-filter aria-label="Filtrar por posto"></select></div>
      <div class="segmented" data-filters></div>
    </div>
    <section class="card" data-table><div style="padding:22px;display:grid;gap:12px">${'<div class="skeleton" style="height:44px"></div>'.repeat(8)}</div></section>`;

  const tableEl = content.querySelector('[data-table]');
  const filtersEl = content.querySelector('[data-filters]');
  const postoSel = content.querySelector('[data-posto-filter]');

  const postoOptions = (selected = '') => postos.map((po) =>
    `<option value="${po.id}" ${String(selected) === String(po.id) ? 'selected' : ''}>${esc(po.name)}</option>`).join('');

  async function load() {
    try {
      const [pr, po] = await Promise.all([api.participants(), api.postos()]);
      list = pr.participants;
      postos = po.postos;
      drawPostoFilter();
      draw();
    } catch (err) {
      toastError(err);
      tableEl.innerHTML = emptyState({ iconName: 'alert', title: 'Erro ao carregar participantes', text: err.message });
    }
  }

  function drawPostoFilter() {
    const none = list.filter((p) => !p.posto_id).length;
    if (postoFilter && postoFilter !== 'none' && !postos.some((po) => String(po.id) === postoFilter)) postoFilter = '';
    postoSel.innerHTML = `<option value="">Todos os postos (${list.length})</option>` +
      postos.map((po) => `<option value="${po.id}">${esc(po.name)} (${po.total})</option>`).join('') +
      (none ? `<option value="none">Sem posto (${none})</option>` : '');
    postoSel.value = postoFilter;
  }

  function draw() {
    const scoped = list.filter((p) => !postoFilter || (postoFilter === 'none' ? !p.posto_id : String(p.posto_id) === postoFilter));
    const counts = {
      all: scoped.length,
      active: scoped.filter((p) => p.active).length,
      inactive: scoped.filter((p) => !p.active).length,
      winners: scoped.filter((p) => p.wins.length).length,
    };
    const labels = { all: 'Todos', active: 'Ativos', inactive: 'Inativos', winners: 'Ganhadores' };
    filtersEl.innerHTML = Object.keys(labels).map((k) =>
      `<button class="${filter === k ? 'is-active' : ''}" data-f="${k}">${labels[k]} <span>${counts[k]}</span></button>`).join('');

    const q = normalize(query.trim());
    const rows = scoped.filter((p) => {
      if (filter === 'active' && !p.active) return false;
      if (filter === 'inactive' && p.active) return false;
      if (filter === 'winners' && !p.wins.length) return false;
      return !q || normalize(p.name).includes(q) || normalize(p.posto).includes(q) || String(p.id) === q;
    });

    if (!list.length) {
      tableEl.innerHTML = emptyState({ iconName: 'users', title: 'Nenhum participante cadastrado', text: 'Cadastre os participantes que concorrerão aos prêmios.', action: `<button class="btn btn--primary" data-add>${icon('plus')} Cadastrar participante</button>` });
      return;
    }
    if (!rows.length) {
      tableEl.innerHTML = emptyState({ iconName: 'search', title: 'Nenhum resultado', text: query ? `Nenhum participante encontrado para “${query}”.` : 'Nenhum participante neste filtro.' });
      return;
    }

    tableEl.innerHTML = `
      <div class="table-wrap">
        <table class="table table--cards">
          <thead><tr><th>ID</th><th>Participante</th><th>Posto</th><th>Status</th><th>Prêmio</th><th style="text-align:right">Ações</th></tr></thead>
          <tbody>${rows.map((p) => `
            <tr class="${p.active ? '' : 'is-inactive'} ${highlight.has(p.id) ? 'is-new' : ''}" data-id="${p.id}">
              <td class="col-id">#${String(p.id).padStart(3, '0')}</td>
              <td><div class="person">
                <div class="avatar ${p.wins.length ? 'avatar--gold' : ''}">${p.wins.length ? icon('crown') : esc(initials(p.name))}</div>
                <div><div class="person__name">${esc(p.name)}</div></div>
              </div></td>
              <td data-label="Posto" class="td-inline">${p.posto
                ? `<span class="posto-tag">${icon('mapPin')}${esc(p.posto)}</span>`
                : '<span class="badge badge--warning">Sem posto</span>'}</td>
              <td data-label="Status" class="td-inline">
                <label class="switch" title="${p.active ? 'Desativar' : 'Ativar'} participante">
                  <input type="checkbox" data-toggle ${p.active ? 'checked' : ''}>
                  <span class="switch__track"></span>
                  <span class="${p.active ? '' : 'subtle'}" style="font-size:13px;font-weight:600">${p.active ? 'Ativo' : 'Inativo'}</span>
                </label>
              </td>
              <td data-label="Prêmio" class="${p.wins.length ? '' : 'is-empty'}">${p.wins.length
                ? `<div class="trophy-tags">${p.wins.map((w) => `<span class="trophy-tag" title="Sorteio #${w.number}${w.status === 'pendente' ? ' (pendente)' : ''}">${icon('trophy')}<span>${esc(w.prize_name)}</span></span>`).join('')}</div>`
                : '<span class="subtle">—</span>'}</td>
              <td class="col-actions td-inline">
                <button class="icon-btn" data-edit title="Editar" aria-label="Editar">${icon('edit')}</button>
                <button class="icon-btn icon-btn--danger" data-del title="Excluir" aria-label="Excluir">${icon('trash')}</button>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="table-foot">
        <span>Exibindo ${rows.length} de ${plural(list.length, 'participante', 'participantes')}${postoFilter ? ` · ${esc(postoSel.selectedOptions[0]?.textContent.replace(/ \(\d+\)$/, '') || '')}` : ''}</span>
        <span><b style="color:var(--success)">${counts.active}</b> ativos aptos a concorrer</span>
      </div>`;
    highlight = new Set();
  }

  // ---- Eventos
  content.querySelector('[data-search]').addEventListener('input', (e) => { query = e.target.value; draw(); });
  postoSel.addEventListener('change', () => { postoFilter = postoSel.value; draw(); });
  filtersEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (b) { filter = b.dataset.f; draw(); }
  });

  tableEl.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-toggle]')) return;
    const id = +e.target.closest('tr').dataset.id;
    const p = list.find((x) => x.id === id);
    const active = e.target.checked;
    try {
      await api.updateParticipant(id, { active });
      p.active = active;
      refreshCounts();
      toast('success', active ? 'Participante ativado' : 'Participante desativado', `${p.name} ${active ? 'voltou a concorrer' : 'não participará dos sorteios'}.`, 2600);
      draw();
    } catch (err) { e.target.checked = !active; toastError(err); }
  });

  tableEl.addEventListener('click', async (e) => {
    if (e.target.closest('[data-add]')) return openForm();
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const p = list.find((x) => x.id === +tr.dataset.id);
    if (e.target.closest('[data-edit]')) openForm(p);
    if (e.target.closest('[data-del]')) remove(p);
  });

  actions.querySelector('[data-add]').onclick = () => openForm();
  actions.querySelector('[data-bulk]').onclick = () => openBulk();

  function openForm(p = null) {
    const m = openModal({
      title: p ? 'Editar participante' : 'Novo participante',
      subtitle: p ? `Inscrição #${String(p.id).padStart(3, '0')}` : 'Adicione uma nova inscrição ao sorteio.',
      body: `<form novalidate id="pform">
        <div class="field" data-field="name">
          <label class="field__label" for="p-name">Nome do participante</label>
          <input class="input" id="p-name" name="name" maxlength="120" value="${esc(p?.name || '')}" autocomplete="off" autofocus>
          <div class="field__error"></div>
        </div>
        ${postoFieldHTML(p?.posto_id ?? (postoFilter && postoFilter !== 'none' ? postoFilter : ''))}
        <div class="setting-row" style="margin-top:18px;padding-bottom:0;border:0">
          <div class="setting-row__text"><b>Participante ativo</b><span>Somente participantes ativos concorrem aos sorteios.</span></div>
          <label class="switch"><input type="checkbox" name="active" ${!p || p.active ? 'checked' : ''}><span class="switch__track"></span></label>
        </div>
      </form>`,
      footer: `<button class="btn btn--ghost" data-close>Cancelar</button>
               <button class="btn btn--primary" data-save>${icon('check')} ${p ? 'Salvar alterações' : 'Cadastrar'}</button>`,
    });
    const form = m.el.querySelector('form');
    bindPostoField(form);
    const save = async () => {
      clearErrors(form);
      const name = form.elements.name.value.trim();
      const active = form.elements.active.checked;
      if (!name) return setFieldError(form.querySelector('[data-field=name]'), 'Informe o nome do participante.');
      const posto = readPosto(form);
      if (!posto) return;
      await withLoading(m.el.querySelector('[data-save]'), async () => {
        try {
          if (p) {
            await api.updateParticipant(p.id, { name, active, ...posto });
            toast('success', 'Participante atualizado', name);
            highlight.add(p.id);
          } else {
            const r = await api.createParticipant(name, active, posto);
            r.ids.forEach((id) => highlight.add(id));
            toast('success', 'Participante cadastrado', name);
          }
          m.close();
          await refreshCounts();
          load();
        } catch (err) { setFieldError(form.querySelector(/posto/i.test(err.message) && err.code !== 'duplicate' ? '[data-field=posto]' : '[data-field=name]'), err.message); }
      });
    };
    m.el.querySelector('[data-save]').onclick = save;
    form.onsubmit = (e) => { e.preventDefault(); save(); };
  }

  function openBulk() {
    const m = openModal({
      title: 'Adicionar vários participantes', size: 'lg',
      subtitle: 'Cole um nome por linha. Todos serão vinculados ao posto escolhido; nomes já cadastrados no mesmo posto são recusados.',
      body: `${postoFieldHTML(postoFilter && postoFilter !== 'none' ? postoFilter : '')}
        <div class="field" data-field="names">
          <label class="field__label" for="p-bulk">Lista de nomes <small data-counter>0 nomes</small></label>
          <textarea class="input" id="p-bulk" rows="10" placeholder="Maria Silva&#10;João Souza&#10;..." autofocus></textarea>
          <div class="field__error"></div>
        </div>`,
      footer: `<button class="btn btn--ghost" data-close>Cancelar</button>
               <button class="btn btn--primary" data-save>${icon('plus')} Adicionar</button>`,
    });
    const ta = m.el.querySelector('textarea');
    bindPostoField(m.el);
    const names = () => ta.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    ta.addEventListener('input', () => { m.el.querySelector('[data-counter]').textContent = plural(names().length, 'nome', 'nomes'); });
    m.el.querySelector('[data-save]').onclick = async (e) => {
      const n = names();
      clearErrors(m.el);
      const posto = readPosto(m.el);
      if (!posto) return;
      if (!n.length) return setFieldError(m.el.querySelector('[data-field=names]'), 'Informe ao menos um nome.');
      await withLoading(e.currentTarget, async () => {
        try {
          const r = await api.createParticipants(n, posto);
          r.ids.forEach((id) => highlight.add(id));
          toast('success', 'Participantes adicionados', `${plural(r.count, 'inscrição cadastrada', 'inscrições cadastradas')}.`);
          m.close();
          await refreshCounts();
          load();
        } catch (err) { setFieldError(m.el.querySelector('[data-field=names]'), err.message); }
      });
    };
  }

  /* Campo "Posto": seleção dos postos existentes ou criação de um novo. */
  function postoFieldHTML(selected) {
    return `<div class="field" data-field="posto">
      <label class="field__label" for="p-posto">Posto <small>Estabelecimento do funcionário</small></label>
      <select class="input select" id="p-posto" name="posto">
        <option value="" ${selected ? '' : 'selected'} disabled>Selecione o posto...</option>
        ${postoOptions(selected)}
        <option value="__new">+ Cadastrar novo posto...</option>
      </select>
      <input class="input" name="posto_new" maxlength="80" placeholder="Nome do novo posto (ex.: Posto Centro)" hidden style="margin-top:8px">
      <div class="field__error"></div>
    </div>`;
  }
  function bindPostoField(scope) {
    const sel = scope.querySelector('[name=posto]');
    const inp = scope.querySelector('[name=posto_new]');
    sel.addEventListener('change', () => { inp.hidden = sel.value !== '__new'; if (!inp.hidden) inp.focus(); });
  }
  function readPosto(scope) {
    const sel = scope.querySelector('[name=posto]');
    const field = scope.querySelector('[data-field=posto]');
    if (sel.value === '__new') {
      const name = scope.querySelector('[name=posto_new]').value.trim();
      if (!name) { setFieldError(field, 'Informe o nome do novo posto.'); return null; }
      return { posto_name: name };
    }
    if (!sel.value) { setFieldError(field, 'Selecione o posto do funcionário.'); return null; }
    return { posto_id: Number(sel.value) };
  }

  async function remove(p) {
    const won = p.wins.length;
    const ok = await confirmDialog({
      title: 'Excluir participante?', danger: true, confirmText: 'Sim, excluir',
      message: `A inscrição <b>#${String(p.id).padStart(3, '0')} — ${esc(p.name)}</b>${p.posto ? ` (${esc(p.posto)})` : ''} será removida permanentemente.` +
        (won ? '<br><br>Este participante já foi contemplado. O resultado continuará registrado no histórico.' : ''),
    });
    if (!ok) return;
    try {
      await api.deleteParticipant(p.id);
      toast('success', 'Participante excluído', p.name);
      await refreshCounts();
      load();
    } catch (err) { toastError(err, 'Não foi possível excluir'); }
  }

  async function refreshCounts() {
    try {
      await store.refresh();
      const counts = root.querySelectorAll('.nav__count');
      if (counts[0]) counts[0].textContent = store.stats.participants_active;
    } catch { /* ignore */ }
  }

  await load();
}
