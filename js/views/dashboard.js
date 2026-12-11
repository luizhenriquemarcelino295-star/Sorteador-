// Dashboard com indicadores, últimos sorteios e situação dos prêmios.
import { api } from '../api.js';
import { icon } from '../icons.js';
import { esc, countUp, formatDate, emptyState, toastError, plural } from '../ui.js';
import { adminShell } from './layout.js';

const STATUS = {
  confirmado: '<span class="badge badge--success">Confirmado</span>',
  pendente: '<span class="badge badge--warning">Pendente</span>',
  anulado: '<span class="badge badge--danger">Anulado</span>',
};

export async function renderDashboard({ root, navigate }) {
  const { content } = adminShell(root, {
    active: '/admin', title: 'Dashboard', subtitle: 'Visão geral do sorteio WincashBR + 2M', navigate,
    actions: `<a class="btn btn--secondary" href="#/admin/participantes">${icon('plus')} Participante</a>
              <a class="btn btn--secondary" href="#/admin/premios">${icon('plus')} Prêmio</a>`,
  });
  content.innerHTML = `<div class="kpis">${'<div class="skeleton" style="height:134px;border-radius:20px"></div>'.repeat(7)}</div>`;

  let data;
  try { data = await api.dashboard(); }
  catch (err) { toastError(err); content.innerHTML = emptyState({ iconName: 'alert', title: 'Não foi possível carregar', text: err.message }); return; }
  const s = data.stats;
  const canDraw = s.prize_units_available > 0 && s.eligible_now > 0;

  const kpi = (cls, ic, value, label) => `
    <div class="kpi card ${cls}">
      <div class="kpi__top"><div class="kpi__icon">${icon(ic)}</div></div>
      <div class="kpi__value" data-count="${value}">0</div>
      <div class="kpi__label">${label}</div>
    </div>`;

  content.innerHTML = `
    <section class="hero-banner">
      <div>
        <div class="eyebrow">${canDraw ? 'Tudo pronto' : 'Atenção'}</div>
        <h2 style="margin-top:6px">${canDraw ? 'O palco está pronto para o próximo sorteio' : 'Ainda falta algo para sortear'}</h2>
        <p>${canDraw
          ? `${plural(s.eligible_now, 'participante apto', 'participantes aptos')} concorrendo a ${plural(s.prize_units_available, 'prêmio disponível', 'prêmios disponíveis')}.`
          : esc(!s.prize_units_available ? 'Cadastre ao menos um prêmio com foto para iniciar os sorteios.' : 'Não há participantes ativos aptos. Ative participantes ou permita múltiplas vitórias nas configurações.')}</p>
      </div>
      <div class="hero-banner__actions">
        ${canDraw ? `<a class="btn btn--primary btn--lg" href="#/sorteio">${icon('sparkles')} Realizar sorteio</a>`
          : `<a class="btn btn--primary btn--lg" href="#${!s.prize_units_available ? '/admin/premios' : '/admin/participantes'}">${icon('arrowRight')} Resolver agora</a>`}
        <a class="btn btn--secondary btn--lg" href="#/">${icon('monitor')} Tela inicial</a>
      </div>
    </section>

    ${s.draws_pending ? `<div class="alert">${icon('alert')}<div class="alert__text"><b>Há um resultado pendente de confirmação.</b> Confirme-o no histórico antes do próximo sorteio.</div><a class="btn btn--secondary btn--sm" href="#/admin/historico">Ver histórico</a></div>` : ''}

    <div class="kpis">
      ${kpi('kpi--navy', 'users', s.participants_total, 'Total de participantes')}
      ${kpi('kpi--green', 'userCheck', s.participants_active, 'Participantes ativos')}
      ${kpi('kpi--muted', 'userX', s.participants_inactive, 'Participantes inativos')}
      ${kpi('kpi--gold', 'gift', s.prizes_total, 'Prêmios cadastrados')}
      ${kpi('kpi--orange', 'package', s.prize_units_available, 'Prêmios disponíveis')}
      ${kpi('kpi--gold', 'packageCheck', s.prize_units_drawn, 'Prêmios sorteados')}
      ${kpi('kpi--gold kpi--featured', 'trophy', s.draws_confirmed, 'Sorteios realizados')}
    </div>

    <div class="dash-grid">
      <section class="card">
        <div class="card__head"><h3>Últimos sorteios</h3><a class="btn btn--ghost btn--sm" href="#/admin/historico">Ver todos ${icon('arrowRight')}</a></div>
        ${data.recent.length ? `<div class="list">${data.recent.map((d) => `
          <div class="list__row">
            <span class="num-chip">#${d.number}</span>
            <div class="thumb">${d.prize_image ? `<img src="${esc(d.prize_image)}" alt="">` : icon('gift')}</div>
            <div class="list__main"><div class="list__title">${esc(d.participant_name)}</div><div class="list__sub">${d.participant_posto ? `${esc(d.participant_posto)} · ` : ''}${esc(d.prize_name)} · ${formatDate(d.created_at)}</div></div>
            ${STATUS[d.status]}
          </div>`).join('')}</div>`
          : emptyState({ iconName: 'trophy', title: 'Nenhum sorteio ainda', text: 'Os resultados aparecerão aqui assim que o primeiro sorteio for realizado.' })}
      </section>
      <section class="card">
        <div class="card__head"><h3>Situação dos prêmios</h3><a class="btn btn--ghost btn--sm" href="#/admin/premios">Gerenciar ${icon('arrowRight')}</a></div>
        ${data.prizes.length ? `<div class="list">${data.prizes.map((p) => `
          <div class="list__row">
            <div class="thumb">${p.image ? `<img src="${esc(p.image)}" alt="">` : icon('gift')}</div>
            <div class="list__main">
              <div class="list__title">${esc(p.name)}</div>
              <div style="display:flex;align-items:center;gap:10px;margin-top:6px">
                <div class="progress" style="flex:1"><i style="width:${(p.drawn / p.quantity) * 100}%"></i></div>
                <span class="subtle" style="font-size:12px;white-space:nowrap">${p.drawn}/${p.quantity}</span>
              </div>
            </div>
            ${p.available ? '<span class="badge badge--gold">Disponível</span>' : '<span class="badge badge--success">Sorteado</span>'}
          </div>`).join('')}</div>`
          : emptyState({ iconName: 'gift', title: 'Nenhum prêmio cadastrado', action: `<a class="btn btn--primary" href="#/admin/premios">${icon('plus')} Cadastrar prêmio</a>` })}
      </section>
    </div>`;

  content.querySelectorAll('[data-count]').forEach((el) => countUp(el, +el.dataset.count));
}
