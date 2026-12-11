// Cadastro e gerenciamento de prêmios com fotografia.
import { api } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import {
  esc, toast, toastError, openModal, confirmDialog, withLoading, setFieldError, clearErrors,
  emptyState, dropzoneHTML, bindDropzone, plural,
} from '../ui.js';
import { adminShell } from './layout.js';

export async function renderPrizes({ root, navigate }) {
  const { content, actions } = adminShell(root, {
    active: '/admin/premios', title: 'Prêmios', subtitle: 'Produtos que serão sorteados entre os participantes', navigate,
    actions: `<button class="btn btn--primary" data-add>${icon('plus')} Novo prêmio</button>`,
  });
  actions.querySelector('[data-add]').onclick = () => openForm();

  let prizes = [];
  content.innerHTML = `<div class="prize-grid">${'<div class="skeleton" style="height:380px;border-radius:28px"></div>'.repeat(4)}</div>`;

  async function load() {
    try {
      prizes = (await api.prizes()).prizes;
      draw();
    } catch (err) {
      toastError(err);
      content.innerHTML = emptyState({ iconName: 'alert', title: 'Erro ao carregar prêmios', text: err.message });
    }
  }

  function badge(p) {
    if (!p.available) return '<span class="badge badge--success">Sorteado</span>';
    if (p.drawn) return `<span class="badge badge--warning">${p.available} de ${p.quantity} disponíveis</span>`;
    return '<span class="badge badge--gold">Disponível</span>';
  }

  function draw() {
    if (!prizes.length) {
      content.innerHTML = `<section class="card">${emptyState({
        iconName: 'gift', title: 'Nenhum prêmio cadastrado',
        text: 'Cadastre os produtos com fotografia. Eles aparecerão em destaque na tela inicial e durante o sorteio.',
        action: `<button class="btn btn--primary btn--lg" data-add>${icon('plus')} Cadastrar primeiro prêmio</button>`,
      })}</section>`;
      content.querySelector('[data-add]').onclick = () => openForm();
      return;
    }
    const units = prizes.reduce((a, p) => a + p.quantity, 0);
    const avail = prizes.reduce((a, p) => a + p.available, 0);
    content.innerHTML = `
      <div class="toolbar"><span class="muted">${plural(prizes.length, 'produto cadastrado', 'produtos cadastrados')} · ${plural(units, 'unidade', 'unidades')} no total · <b style="color:var(--yellow)">${avail} ${avail === 1 ? 'disponível' : 'disponíveis'}</b></span></div>
      <div class="prize-grid">
        ${prizes.map((p) => `
          <article class="prize-card card ${p.available ? '' : 'is-drawn'}" data-id="${p.id}">
            <div class="prize-card__media">
              <div class="prize-card__badges">${badge(p)}<span class="badge badge--navy badge--plain">${p.quantity}× unid.</span></div>
              ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : `<div class="empty__icon">${icon('image')}</div>`}
            </div>
            <div class="prize-card__body">
              <h3 class="prize-card__name">${esc(p.name)}</h3>
              ${p.description ? `<p class="prize-card__desc">${esc(p.description)}</p>` : ''}
            </div>
            <div class="prize-card__meta">
              <div class="progress"><i style="width:${(p.drawn / p.quantity) * 100}%"></i></div>
              <span>${p.drawn}/${p.quantity} sorteado${p.quantity > 1 ? 's' : ''}</span>
            </div>
            <div class="prize-card__foot">
              <button class="btn btn--secondary btn--sm" data-edit>${icon('edit')} Editar</button>
              <button class="btn btn--danger btn--sm btn--icon" data-del title="Excluir" aria-label="Excluir">${icon('trash')}</button>
            </div>
          </article>`).join('')}
        <button class="prize-card prize-card--add" data-add>
          <div><div class="empty__icon">${icon('plus')}</div><b>Adicionar prêmio</b><div class="subtle" style="font-size:13px">Nome, foto e quantidade</div></div>
        </button>
      </div>`;
  }

  content.addEventListener('click', (e) => {
    if (e.target.closest('.prize-card--add')) return openForm();
    const card = e.target.closest('[data-id]');
    if (!card) return;
    const p = prizes.find((x) => x.id === +card.dataset.id);
    if (e.target.closest('[data-edit]')) openForm(p);
    if (e.target.closest('[data-del]')) remove(p);
  });

  function openForm(p = null) {
    let image = p?.image || '';
    const m = openModal({
      title: p ? 'Editar prêmio' : 'Novo prêmio', size: 'lg',
      subtitle: p ? p.name : 'A foto será exibida em destaque na tela inicial e no sorteio.',
      body: `<form novalidate>
        <div class="field" data-field="image">
          <label class="field__label">Fotografia do produto <small>Fundo transparente (PNG) fica ainda mais bonito</small></label>
          ${dropzoneHTML(image)}
          <div class="field__error"></div>
        </div>
        <div class="field" data-field="name">
          <label class="field__label" for="pz-name">Nome do produto</label>
          <input class="input" id="pz-name" name="name" maxlength="120" value="${esc(p?.name || '')}" placeholder="Ex.: Smart TV 55&quot; 4K" autocomplete="off">
          <div class="field__error"></div>
        </div>
        <div class="field" data-field="description">
          <label class="field__label" for="pz-desc">Descrição <small>Opcional</small></label>
          <textarea class="input" id="pz-desc" name="description" maxlength="600" rows="3" placeholder="Detalhes do prêmio...">${esc(p?.description || '')}</textarea>
          <div class="field__error"></div>
        </div>
        <div class="field" data-field="quantity">
          <label class="field__label" for="pz-qty">Quantidade disponível <small>Cada unidade é sorteada separadamente</small></label>
          <input class="input" id="pz-qty" name="quantity" type="number" min="${Math.max(1, p?.drawn || 0)}" max="999" step="1" value="${p?.quantity || 1}" style="max-width:160px">
          <div class="field__hint">${p?.drawn ? `${p.drawn} unidade(s) já sorteada(s) — a quantidade não pode ser menor que isso.` : ''}</div>
          <div class="field__error"></div>
        </div>
      </form>`,
      footer: `<button class="btn btn--ghost" data-close>Cancelar</button>
               <button class="btn btn--primary" data-save>${icon('check')} ${p ? 'Salvar alterações' : 'Cadastrar prêmio'}</button>`,
    });
    const form = m.el.querySelector('form');
    const field = (n) => form.querySelector(`[data-field="${n}"]`);
    bindDropzone(form.querySelector('.dropzone'), { onChange: (url) => { image = url; setFieldError(field('image'), ''); }, keepPng: true });
    setTimeout(() => form.elements.name.focus(), 80);

    const save = async () => {
      clearErrors(form);
      const name = form.elements.name.value.trim();
      const description = form.elements.description.value.trim();
      const quantity = Number(form.elements.quantity.value);
      let bad = false;
      if (!image) { setFieldError(field('image'), 'Envie a fotografia do prêmio.'); bad = true; }
      if (!name) { setFieldError(field('name'), 'Informe o nome do produto.'); bad = true; }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) { setFieldError(field('quantity'), 'Informe um número inteiro entre 1 e 999.'); bad = true; }
      else if (p && quantity < p.drawn) { setFieldError(field('quantity'), `Mínimo de ${p.drawn} (já sorteados).`); bad = true; }
      if (bad) return;
      await withLoading(m.el.querySelector('[data-save]'), async () => {
        try {
          const data = { name, description, quantity, image };
          if (p) await api.updatePrize(p.id, data); else await api.createPrize(data);
          toast('success', p ? 'Prêmio atualizado' : 'Prêmio cadastrado', name);
          m.close();
          store.refresh().catch(() => {});
          load();
        } catch (err) {
          const target = /foto|imagem/i.test(err.message) ? 'image' : /quantidade/i.test(err.message) ? 'quantity' : 'name';
          setFieldError(field(target), err.message);
        }
      });
    };
    m.el.querySelector('[data-save]').onclick = save;
    form.onsubmit = (e) => { e.preventDefault(); save(); };
  }

  async function remove(p) {
    const ok = await confirmDialog({
      title: 'Excluir prêmio?', danger: true, confirmText: 'Sim, excluir',
      message: `O prêmio <b>${esc(p.name)}</b> será removido.` + (p.drawn ? '<br><br>Os resultados já sorteados deste prêmio continuarão registrados no histórico.' : ''),
    });
    if (!ok) return;
    try {
      await api.deletePrize(p.id);
      toast('success', 'Prêmio excluído', p.name);
      load();
    } catch (err) { toastError(err, 'Não foi possível excluir'); }
  }

  await load();
}
