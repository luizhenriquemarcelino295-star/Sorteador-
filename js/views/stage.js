// PALCO DO SORTEIO — modo apresentação em tela cheia.
//
// Fluxo: escolha do prêmio → apresentação do prêmio → contagem → roleta de nomes
//        → desaceleração → pausa de suspense → revelação com celebração.
//
// IMPORTANTE: o ganhador é sorteado NO SERVIDOR (secrets.randbelow — gerador
// criptográfico) e registrado ANTES de a animação começar. A roleta apenas
// apresenta visualmente um resultado que já está gravado e não pode alterá-lo.
import { api, ApiError } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import { esc, toast, toastError, confirmDialog, fullscreen, pad, plural } from '../ui.js';
import { sfx } from '../sound.js';
import { confetti } from '../fx.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function renderStage({ root, navigate }) {
  let destroyed = false;
  let busy = false;
  let phase = null;
  let current = { prize: null, draw: null, confirmed: false };
  let idleTimer;

  const s = () => store.settings;
  const nextNumber = () => (store.stats.draws_confirmed + store.stats.draws_pending + store.stats.draws_annulled) + 1;

  root.innerHTML = `
  <div class="stage">
    <svg width="0" height="0" style="position:absolute" aria-hidden="true">
      <filter id="mblur" x="0" y="-20%" width="100%" height="140%"><feGaussianBlur in="SourceGraphic" stdDeviation="0 0"/></filter>
    </svg>
    <div class="stage__bar">
      <div class="stage__brand">
        <img class="wc" src="${esc(s().logo_wincash)}" alt="WincashBR">
        <span class="sep"></span>
        <img class="m2" src="${esc(s().logo_2m)}" alt="Rede 2M">
      </div>
      <div class="stage__number" data-number></div>
      <div class="stage__controls">
        <button class="icon-btn" data-sound title="Som (S)" aria-label="Ativar ou desativar som"></button>
        <button class="icon-btn" data-fs title="Tela cheia (F)" aria-label="Tela cheia">${icon('maximize')}</button>
        <button class="icon-btn" data-exit title="Sair do modo apresentação" aria-label="Sair">${icon('x')}</button>
      </div>
    </div>
    <div class="stage__body" data-body></div>
    <div class="stage__dim"></div>
    <div class="suspense-text" data-suspense>E o grande ganhador é...</div>
    <div class="flash" data-flash></div>
  </div>`;

  const stage = root.querySelector('.stage');
  const body = root.querySelector('[data-body]');
  const blurNode = root.querySelector('#mblur feGaussianBlur');

  /* --------------------------------------------------------------- controles */
  const paintSound = () => {
    const b = root.querySelector('[data-sound]');
    b.innerHTML = icon(sfx.enabled ? 'volume' : 'volumeOff');
  };
  paintSound();
  root.querySelector('[data-sound]').onclick = () => { sfx.unlock(); sfx.configure({ enabled: !sfx.enabled }); paintSound(); };
  root.querySelector('[data-fs]').onclick = () => fullscreen.toggle();
  root.querySelector('[data-exit]').onclick = async () => {
    if (busy) return;
    if (current.draw && !current.confirmed) {
      const ok = await confirmDialog({ title: 'Sair sem confirmar?', message: 'O resultado ficará <b>pendente</b> no histórico, onde poderá ser confirmado depois.', confirmText: 'Sair mesmo assim', iconName: 'alert' });
      if (!ok) return;
    }
    fullscreen.exit();
    navigate('/admin');
  };
  const onFs = () => { const b = root.querySelector('[data-fs]'); if (b) b.innerHTML = icon(fullscreen.active ? 'minimize' : 'maximize'); };
  document.addEventListener('fullscreenchange', onFs);
  onFs();

  const wake = () => {
    stage.classList.remove('is-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => stage.classList.add('is-idle'), 2600);
  };
  document.addEventListener('mousemove', wake);
  wake();

  const onKey = (e) => {
    if (document.querySelector('.modal')) return;
    const k = e.key.toLowerCase();
    if (k === 'f') fullscreen.toggle();
    if (k === 's') root.querySelector('[data-sound]').click();
    if ((k === 'enter' || k === ' ') && !busy) {
      const primary = body.querySelector('.phase.is-active [data-primary]');
      if (primary && !primary.disabled) { e.preventDefault(); primary.click(); }
    }
  };
  document.addEventListener('keydown', onKey);

  function setNumber(n) {
    root.querySelector('[data-number]').innerHTML = n ? `Sorteio nº <b>${pad(n)}</b>` : '';
  }

  /* --------------------------------------------------------------- troca de fases */
  function show(html, name) {
    const old = body.querySelector('.phase.is-active');
    const el = document.createElement('section');
    el.className = 'phase';
    el.innerHTML = html;
    body.appendChild(el);
    void el.offsetWidth; // força reflow para a transição
    el.classList.add('is-active');
    if (old) { old.classList.remove('is-active'); setTimeout(() => old.remove(), 800); }
    phase = name;
    return el;
  }

  const prizeImg = (p, cls = '') => p.image ? `<img class="${cls}" src="${esc(p.image)}" alt="${esc(p.name)}">` : `<div class="empty__icon">${icon('gift')}</div>`;

  /* --------------------------------------------------------------- 0. início */
  async function start() {
    try {
      await store.refresh();
      const { draw } = await api.pendingDraw();
      if (destroyed) return;
      if (draw) {
        toast('info', 'Resultado pendente encontrado', 'Confirme este resultado para continuar.', 6000);
        const prize = store.prizes.find((p) => p.id === draw.prize_id) || { id: draw.prize_id, name: draw.prize_name, image: draw.prize_image };
        current = { prize, draw, confirmed: false };
        return showWinner(true);
      }
    } catch (err) { toastError(err); }
    chooseNext();
  }

  function chooseNext() {
    current = { prize: null, draw: null, confirmed: false };
    const available = store.prizes.filter((p) => p.available > 0);
    if (!available.length) return showFinale();
    if (store.stats.eligible_now === 0) return showError('Não há participantes aptos', 'Todos os participantes ativos já foram contemplados ou estão inativos. Ative participantes ou permita múltiplas vitórias nas configurações.');
    if (available.length === 1) return showIntro(available[0]);
    showPicker(available);
  }

  /* --------------------------------------------------------------- 1. escolha do prêmio */
  function showPicker(available) {
    setNumber(nextNumber());
    const el = show(`
      <div class="phase__inner">
        <div class="prize-label">${icon('gift')} Próximo sorteio</div>
        <h2 class="stage-title">Escolha o <span class="text-gold">prêmio</span></h2>
        <p class="stage-sub">${plural(store.stats.eligible_now, 'participante concorrendo', 'participantes concorrendo')}</p>
        <div class="pick-grid">
          ${available.map((p, i) => `
            <button class="pick reveal-up" style="animation-delay:${0.1 + i * 0.07}s" data-pick="${p.id}">
              <div class="prize-tile__img">${prizeImg(p)}</div>
              <div class="pick__name">${esc(p.name)}</div>
              <div class="pick__qty">${p.available > 1 ? `${p.available} unidades disponíveis` : 'Unidade única'}</div>
            </button>`).join('')}
        </div>
      </div>`, 'pick');
    el.querySelectorAll('[data-pick]').forEach((b) => {
      b.onclick = () => { sfx.unlock(); sfx.pop(); showIntro(available.find((p) => p.id === +b.dataset.pick)); };
    });
  }

  /* --------------------------------------------------------------- 2. apresentação do prêmio */
  function showIntro(prize) {
    current = { prize, draw: null, confirmed: false };
    setNumber(nextNumber());
    const multiple = store.prizes.filter((p) => p.available > 0).length > 1;
    const el = show(`
      <div class="intro__layout">
        <div class="spotlight reveal-up">
          <div class="spotlight__glow"></div>
          <div class="spotlight__ring"></div>
          <div class="spotlight__ring spotlight__ring--2"></div>
          <div class="spotlight__disc"></div>
          ${prizeImg(prize, 'spotlight__img')}
        </div>
        <div class="phase__col">
          <div class="prize-label reveal-up" style="animation-delay:.15s">${icon('trophy')} Prêmio em disputa</div>
          <h2 class="intro__name reveal-up" style="animation-delay:.25s">${esc(prize.name)}</h2>
          ${prize.description ? `<p class="intro__desc reveal-up" style="animation-delay:.35s">${esc(prize.description)}</p>` : ''}
          <div class="intro__meta reveal-up" style="animation-delay:.45s">
            <span>${icon('users')} ${plural(store.stats.eligible_now, 'participante concorrendo', 'participantes concorrendo')}</span>
            ${prize.available > 1 ? `<span>${icon('gift')} ${prize.available} unidades</span>` : ''}
            <span>${icon('shield')} Sorteio aleatório auditável</span>
          </div>
          <div class="reveal-up" style="animation-delay:.6s;display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-top:8px">
            <button class="cta" data-primary data-go>${icon('sparkles')} SORTEAR AGORA</button>
            ${multiple ? `<button class="btn btn--ghost btn--lg" data-back>${icon('arrowLeft')} Outro prêmio</button>` : ''}
          </div>
          <div class="stage-hint reveal-up" style="animation-delay:.7s">Pressione <kbd>Espaço</kbd> ou <kbd>Enter</kbd> para sortear</div>
        </div>
      </div>`, 'intro');
    el.querySelector('[data-go]').onclick = () => run();
    el.querySelector('[data-back]')?.addEventListener('click', () => showPicker(store.prizes.filter((p) => p.available > 0)));
  }

  /* --------------------------------------------------------------- 3. execução */
  async function run() {
    if (busy) return;
    busy = true;
    sfx.unlock();
    const go = body.querySelector('[data-go]');
    if (go) { go.disabled = true; }

    // O resultado é definido e gravado pelo servidor AGORA, antes de qualquer animação.
    let result;
    try {
      result = await api.draw(current.prize.id);
    } catch (err) {
      busy = false;
      if (go) go.disabled = false;
      if (err instanceof ApiError && err.code === 'pending_exists') {
        const d = err.data.draw;
        current = { prize: store.prizes.find((p) => p.id === d.prize_id) || { name: d.prize_name, image: d.prize_image }, draw: d, confirmed: false };
        toast('info', 'Há um resultado pendente', 'Confirme-o antes de um novo sorteio.');
        return showWinner(true);
      }
      toastError(err, 'Não foi possível sortear');
      await store.refresh().catch(() => {});
      return;
    }
    current.draw = result.draw;
    setNumber(result.draw.number);

    try {
      if (s().show_countdown) await countdown();
      if (destroyed) return;
      await spin(result.pool, { name: result.draw.participant_name, posto: result.draw.participant_posto }, result.draw.pool_size);
      if (destroyed) return;
      await suspense();
      if (destroyed) return;
      reveal();
    } finally {
      busy = false;
    }
  }

  async function countdown() {
    const el = show(`<div class="countdown" data-cd></div>`, 'countdown');
    const holder = el.querySelector('[data-cd]');
    sfx.whoosh();
    for (const n of [3, 2, 1]) {
      if (destroyed) return;
      holder.innerHTML = `<div class="countdown__ring"></div><div class="countdown__num text-gold">${n}</div><div class="countdown__label">Preparando o sorteio</div>`;
      sfx.beep(false);
      await wait(1000);
    }
    sfx.beep(true);
  }

  /**
   * Monta a sequência visual de { name, posto } terminando exatamente no ganhador já sorteado.
   * (Puramente visual: o ganhador já foi definido e gravado pelo servidor.)
   */
  function buildSequence(pool, winner, rows) {
    const key = (x) => `${x.name}|${x.posto}`;
    const wKey = key(winner);
    const seq = [];
    let bag = [];
    const distinct = new Set(pool.map(key)).size > 1;
    while (seq.length < rows + 8) {
      if (!bag.length) bag = [...pool].sort(() => Math.random() - 0.5); // ordem apenas visual
      const n = bag.pop();
      if (distinct && seq.length && key(n) === key(seq[seq.length - 1])) continue;
      seq.push(n);
    }
    // índice do ganhador: rows + 3 (há 3 itens de margem antes do início)
    seq[rows + 3] = winner;
    if (distinct) {
      for (const k of [rows + 2, rows + 4]) {
        if (key(seq[k]) === wKey) seq[k] = pool.find((n) => key(n) !== wKey) ?? seq[k];
      }
    }
    return seq;
  }

  function spin(pool, winner, poolSize) {
    return new Promise((resolve) => {
      const el = show(`
        <div class="draw-layout">
          <div class="draw-prize">
            <div class="spotlight">
              <div class="spotlight__glow"></div><div class="spotlight__ring"></div><div class="spotlight__disc"></div>
              ${prizeImg(current.prize, 'spotlight__img')}
            </div>
            <div><div class="prize-label" style="margin-bottom:10px">${icon('trophy')} Prêmio</div><div class="draw-prize__name">${esc(current.prize.name)}</div></div>
          </div>
          <div class="reel-wrap">
            <div class="reel-status"><i></i> Sorteando</div>
            <div class="reel" data-reel>
              <div class="reel__window"></div>
              <div class="reel__strip" data-strip></div>
            </div>
            <div class="reel-meta">${plural(poolSize, 'participante', 'participantes')} com chances iguais</div>
          </div>
        </div>`, 'spin');

      const reel = el.querySelector('[data-reel]');
      const strip = el.querySelector('[data-strip]');
      const duration = s().animation_duration * 1000;
      // Velocidade inicial ~24 nomes/s com desaceleração cúbica: v0 = 3·N/D
      const N = Math.max(30, Math.round((24 * duration) / 1000 / 3));
      const seq = buildSequence(pool, winner, N);
      const nodes = Array.from({ length: 7 }, () => {
        const d = document.createElement('div');
        d.className = 'reel__item';
        d.innerHTML = '<span class="reel__name"></span><span class="reel__posto"></span>';
        d.style.position = 'absolute';
        d.style.top = '0';
        d.style.left = '0';
        d.style.right = '0';
        strip.appendChild(d);
        return d;
      });
      const ease = (t) => 1 - Math.pow(1 - t, 3);
      let t0 = null;
      let lastIndex = -1;
      let lastC = 0;
      let lastT = 0;

      const paint = (c, rowH, reelW) => {
        const base = Math.floor(c);
        nodes.forEach((node, j) => {
          const i = base - 3 + j;
          const item = seq[i + 3];
          const name = item?.name ?? '';
          const span = node.firstChild;
          if (span.textContent !== name || node.dataset.i !== String(i)) {
            node.dataset.i = String(i);
            span.textContent = name;
            node.lastChild.textContent = item?.posto ?? '';
            node.style.fontSize = `${Math.min(rowH * 0.46, (reelW * 0.9) / Math.max(4, name.length * 0.62))}px`;
          }
          node.classList.toggle('is-winner', i === N);
          node.style.transform = `translate3d(0, ${(i - c + 2) * rowH}px, 0)`;
          const dist = Math.abs(i - c);
          node.style.opacity = String(Math.max(0.12, 1 - dist * 0.32));
        });
      };

      const frame = (now) => {
        if (destroyed) return resolve();
        if (t0 === null) { t0 = now; lastT = now; }
        const t = Math.min(1, (now - t0) / duration);
        const c = N * ease(t);
        const rowH = reel.clientHeight / 5;
        const reelW = reel.clientWidth;
        paint(c, rowH, reelW);

        const dt = Math.max(1, now - lastT);
        const v = ((c - lastC) / dt) * 1000; // nomes por segundo
        lastC = c; lastT = now;
        const blur = Math.min(rowH * 0.12, v * 0.35);
        if (blur > 0.4) { strip.style.filter = 'url(#mblur)'; blurNode.setAttribute('stdDeviation', `0 ${blur.toFixed(1)}`); }
        else strip.style.filter = 'none';

        const idx = Math.floor(c + 0.5);
        if (idx !== lastIndex) { lastIndex = idx; sfx.tick(Math.min(1, v / 24)); }

        if (t < 1) requestAnimationFrame(frame);
        else {
          strip.style.filter = 'none';
          paint(N, rowH, reelW);
          reel.classList.add('is-landed');
          el.querySelector('.reel-status').innerHTML = '<i></i> Temos um nome!';
          resolve();
        }
      };
      requestAnimationFrame(frame);
    });
  }

  async function suspense() {
    const ms = s().suspense_pause * 1000;
    stage.classList.add('is-suspense');
    sfx.drumroll(ms / 1000);
    await wait(ms);
    stage.classList.remove('is-suspense');
  }

  /* --------------------------------------------------------------- 4. revelação */
  function reveal() {
    const flash = root.querySelector('[data-flash]');
    flash.classList.remove('is-on');
    void flash.offsetWidth;
    flash.classList.add('is-on');
    sfx.reveal();
    showWinner(false);
    celebrate();
  }

  function celebrate() {
    confetti.burst({ x: 0.5, y: 0.42, count: 220, power: 1.15 });
    setTimeout(() => confetti.cannons(), 250);
    setTimeout(() => confetti.sparkle({ x: 0.5, y: 0.6, count: 70 }), 500);
    setTimeout(() => confetti.rain(5500), 700);
    setTimeout(() => confetti.cannons(0.8), 2200);
  }

  function showWinner(fromPending) {
    const d = current.draw;
    const prize = current.prize;
    setNumber(d.number);
    const title = s().winner_title;
    let i = 0;
    const titleHTML = title.split(' ').map((w) =>
      `<span class="word">${[...w].map((ch) => `<span class="ch" style="--i:${i++}">${esc(ch)}</span>`).join('')}</span>`).join(' ');
    const name = d.participant_name;
    const nameSize = `min(clamp(40px, 8.4vw, 190px), ${Math.max(4, Math.round(150 / Math.max(6, name.length) * 10) / 10)}vw)`;

    const el = show(`
      <div class="winner">
        <div class="rays"></div>
        <div class="winner__halo"></div>
        <h2 class="winner__title">${titleHTML}</h2>
        <div class="winner__name" style="font-size:${nameSize}">${esc(name)}</div>
        ${d.participant_posto ? `<div class="winner__posto">${icon('mapPin')} ${esc(d.participant_posto)}</div>` : ''}
        <div class="winner__card">
          <div class="winner__photo">${prizeImg(prize)}</div>
          <div>
            <div class="winner__prize-label">Prêmio contemplado</div>
            <div class="winner__prize-name">${esc(prize.name)}</div>
            ${s().winner_message ? `<p class="winner__msg">${esc(s().winner_message)}</p>` : ''}
          </div>
        </div>
        <div class="winner__actions" data-actions></div>
      </div>`, 'winner');
    paintActions(el.querySelector('[data-actions]'));
    if (fromPending) celebrate();
  }

  function paintActions(box) {
    const hasNext = store.prizes.some((p) => p.available > 0) || !current.confirmed;
    box.innerHTML = `
      ${current.confirmed
        ? `<span class="confirmed-stamp">${icon('checkCircle')} Resultado confirmado</span>`
        : `<button class="btn btn--primary btn--lg" data-confirm ${current.confirmed ? '' : 'data-primary'}>${icon('check')} Confirmar resultado</button>`}
      <button class="btn btn--navy btn--lg" data-next ${current.confirmed ? 'data-primary' : ''}>${icon('arrowRight')} ${hasNext ? 'Próximo sorteio' : 'Encerrar'}</button>`;
    box.querySelector('[data-confirm]')?.addEventListener('click', (e) => confirmResult(e.currentTarget, box));
    box.querySelector('[data-next]').onclick = (e) => next(e.currentTarget);
  }

  async function confirmResult(btn, box) {
    if (busy) return;
    busy = true;
    btn.classList.add('is-loading');
    try {
      await api.confirmDraw(current.draw.id);
      current.confirmed = true;
      sfx.ding();
      confetti.sparkle({ x: 0.5, y: 0.8, count: 40 });
      await store.refresh();
      paintActions(box);
      toast('success', 'Resultado confirmado', `${current.draw.participant_name}${current.draw.participant_posto ? ` (${current.draw.participant_posto})` : ''} — ${current.prize.name}`);
    } catch (err) {
      btn.classList.remove('is-loading');
      toastError(err, 'Não foi possível confirmar');
    } finally { busy = false; }
  }

  async function next(btn) {
    if (busy) return;
    busy = true;
    btn.classList.add('is-loading');
    try {
      if (!current.confirmed) {
        await api.confirmDraw(current.draw.id); // avançar confirma o resultado exibido
        toast('success', 'Resultado confirmado', `${current.draw.participant_name} — ${current.prize.name}`);
      }
      confetti.clear();
      await store.refresh();
      busy = false;
      chooseNext();
    } catch (err) {
      busy = false;
      btn.classList.remove('is-loading');
      toastError(err);
    }
  }

  /* --------------------------------------------------------------- final / erros */
  async function showFinale() {
    setNumber(null);
    let winners = [];
    try { winners = (await api.draws()).draws.filter((d) => d.status === 'confirmado').reverse(); } catch { /* ignore */ }
    const el = show(`
      <div class="phase__inner">
        <div class="prize-label">${icon('trophy')} Sorteio encerrado</div>
        <h2 class="stage-title">${winners.length ? 'Todos os prêmios foram <span class="text-gold">sorteados!</span>' : 'Nenhum prêmio <span class="text-gold">disponível</span>'}</h2>
        <p class="stage-sub">${winners.length ? 'Parabéns a todos os contemplados da parceria WincashBR + 2M.' : 'Cadastre prêmios no painel para realizar o sorteio.'}</p>
        ${winners.length ? `<div class="finale-list">${winners.map((d, i) => `
          <div class="finale-item" style="animation-delay:${0.2 + i * 0.06}s">
            <div class="thumb">${d.prize_image ? `<img src="${esc(d.prize_image)}" alt="">` : icon('gift')}</div>
            <div style="min-width:0"><b>${esc(d.participant_name)}</b><span>${d.participant_posto ? `${esc(d.participant_posto)} · ` : ''}${esc(d.prize_name)}</span></div>
          </div>`).join('')}</div>` : ''}
        <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
          <button class="btn btn--primary btn--lg" data-panel>${icon('dashboard')} Ir para o painel</button>
          <a class="btn btn--secondary btn--lg" href="#/">${icon('home')} Tela inicial</a>
        </div>
      </div>`, 'finale');
    el.querySelector('[data-panel]').onclick = () => { fullscreen.exit(); navigate(winners.length ? '/admin/historico' : '/admin/premios'); };
    if (winners.length) { confetti.rain(3500); sfx.unlock(); }
  }

  function showError(title, text) {
    setNumber(null);
    const el = show(`
      <div class="stage-error">
        <div class="empty__icon">${icon('users')}</div>
        <h2 class="stage-title" style="font-size:clamp(26px,3vw,52px)">${esc(title)}</h2>
        <p class="stage-sub">${esc(text)}</p>
        <button class="btn btn--primary btn--lg" data-panel>${icon('dashboard')} Ir para o painel</button>
      </div>`, 'error');
    el.querySelector('[data-panel]').onclick = () => { fullscreen.exit(); navigate('/admin/participantes'); };
  }

  start();

  return () => {
    destroyed = true;
    clearTimeout(idleTimer);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('mousemove', wake);
    document.removeEventListener('fullscreenchange', onFs);
    confetti.clear();
  };
}
