// Tela inicial de apresentação — pensada para TV/telão.
import { store } from '../store.js';
import { icon } from '../icons.js';
import { esc, lockupHTML, countUp, fullscreen } from '../ui.js';
import { sfx } from '../sound.js';

export function renderHome({ root, navigate }) {
  const s = store.settings;
  const st = store.stats;
  const prizes = store.prizes;
  const available = prizes.filter((p) => p.available > 0);
  const canStart = st.prize_units_available > 0 && st.eligible_now > 0;

  // Título em duas linhas: última palavra em dourado.
  const words = s.event_title.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  const titleHTML = `<span>${esc(words.join(' '))}</span>${last ? `<br><span class="text-gold">${esc(last)}</span>` : ''}`;

  const tile = (p) => `
    <div class="prize-tile ${p.available ? '' : 'is-drawn'}">
      ${p.available ? (p.quantity > 1 ? `<span class="prize-tile__qty">${p.available}×</span>` : '') : '<span class="prize-tile__ribbon">Sorteado</span>'}
      <div class="prize-tile__img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : icon('gift')}</div>
      <div class="prize-tile__name">${esc(p.name)}</div>
    </div>`;

  // Mostra os disponíveis primeiro; se houver muitos, vira um carrossel contínuo.
  const ordered = [...available, ...prizes.filter((p) => !p.available)];
  const marquee = ordered.length > 5;
  const tiles = ordered.map(tile).join('');

  root.innerHTML = `
  <div class="home view">
    <div class="home__top">
      <button class="btn btn--ghost btn--sm" data-fs title="Tela cheia (F)">${icon('maximize')} <span>Tela cheia</span></button>
      <a class="btn btn--secondary btn--sm" href="#/admin">${icon('dashboard')} Painel</a>
    </div>

    <section class="home__hero">
      <div class="reveal-up" style="animation-delay:.05s">${lockupHTML(s)}</div>
      <div class="home__badge reveal-up" style="animation-delay:.2s"><i></i> Parceria WincashBR + 2M</div>
      <h1 class="home__title reveal-up" style="animation-delay:.3s">${titleHTML}</h1>
      <p class="home__subtitle reveal-up" style="animation-delay:.45s">${esc(s.event_subtitle)}</p>

      <div class="home__stats reveal-up" style="animation-delay:.6s">
        <div class="stat-pill">
          <div class="stat-pill__icon stat-pill__icon--navy">${icon('users')}</div>
          <div><div class="stat-pill__value" data-count="${st.participants_total}">0</div><div class="stat-pill__label">Participantes cadastrados</div></div>
        </div>
        <div class="stat-pill">
          <div class="stat-pill__icon">${icon('gift')}</div>
          <div><div class="stat-pill__value" data-count="${st.prize_units_available}">0</div><div class="stat-pill__label">${st.prize_units_available === 1 ? 'Prêmio disponível' : 'Prêmios disponíveis'}</div></div>
        </div>
        ${st.draws_confirmed ? `<div class="stat-pill">
          <div class="stat-pill__icon">${icon('trophy')}</div>
          <div><div class="stat-pill__value" data-count="${st.draws_confirmed}">0</div><div class="stat-pill__label">${st.draws_confirmed === 1 ? 'Ganhador' : 'Ganhadores'}</div></div>
        </div>` : ''}
      </div>

      <div class="showcase reveal-up ${marquee ? 'showcase--marquee' : ''}" style="animation-delay:.75s">
        <div class="showcase__head eyebrow">Prêmios do sorteio</div>
        ${prizes.length ? `<div class="showcase__viewport"><div class="showcase__track" style="--marquee-dur:${ordered.length * 6}s">${tiles}${marquee ? tiles : ''}</div></div>`
          : `<div class="home__empty-prizes">Os prêmios aparecerão aqui assim que forem cadastrados no painel.</div>`}
      </div>
    </section>

    <footer class="home__footer reveal-up" style="animation-delay:.9s">
      <button class="cta" data-start ${canStart ? '' : 'disabled'}>${icon('sparkles')} INICIAR SORTEIO</button>
      <div class="home__hint">${canStart
        ? 'Pressione <kbd>Enter</kbd> para começar · <kbd>F</kbd> tela cheia'
        : esc(!st.prize_units_available ? 'Cadastre ao menos um prêmio disponível para iniciar.' : 'Não há participantes ativos aptos para o sorteio.')}</div>
    </footer>
  </div>`;

  root.querySelectorAll('[data-count]').forEach((el, i) => setTimeout(() => countUp(el, +el.dataset.count, 1200), 700 + i * 120));

  const start = () => {
    if (!canStart) return;
    sfx.unlock();
    sfx.pop();
    if (s.fullscreen_on_draw) fullscreen.enter();
    navigate('/sorteio');
  };
  root.querySelector('[data-start]').onclick = start;
  root.querySelector('[data-fs]').onclick = () => fullscreen.toggle();

  const onKey = (e) => {
    if (e.target.closest('input, textarea')) return;
    if (e.key === 'Enter') start();
    if (e.key.toLowerCase() === 'f') fullscreen.toggle();
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
