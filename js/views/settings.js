// Configurações: apresentação, regras do sorteio, sons, logotipos e segurança.
import { api } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import {
  esc, toast, toastError, withLoading, dropzoneHTML, bindDropzone, setFieldError, clearErrors, $$,
} from '../ui.js';
import { sfx } from '../sound.js';
import { adminShell } from './layout.js';

export async function renderSettings({ root, navigate }) {
  const { content } = adminShell(root, {
    active: '/admin/configuracoes', title: 'Configurações', subtitle: 'Personalize a experiência do sorteio', navigate,
  });

  let saved, defaults;
  try { ({ settings: saved, defaults } = await api.settings()); }
  catch (err) { toastError(err); return; }
  const draft = { ...saved };

  const toggle = (key, title, text) => `
    <div class="setting-row">
      <div class="setting-row__text"><b>${title}</b><span>${text}</span></div>
      <label class="switch"><input type="checkbox" data-key="${key}" ${draft[key] ? 'checked' : ''}><span class="switch__track"></span></label>
    </div>`;
  const text = (key, label, max, multiline = false) => `
    <div class="field" data-field="${key}">
      <label class="field__label">${label} <small>máx. ${max}</small></label>
      ${multiline ? `<textarea class="input" rows="2" maxlength="${max}" data-key="${key}">${esc(draft[key])}</textarea>`
        : `<input class="input" maxlength="${max}" data-key="${key}" value="${esc(draft[key])}">`}
      <div class="field__error"></div>
    </div>`;
  const range = (key, label, hint, min, max, step, unit) => `
    <div class="setting-row setting-row--stack">
      <div class="setting-row__text"><b>${label}</b><span>${hint}</span></div>
      <div class="range"><input type="range" min="${min}" max="${max}" step="${step}" value="${draft[key]}" data-key="${key}" data-unit="${unit}"><output></output></div>
    </div>`;

  content.innerHTML = `
    <div class="settings">
      <section class="card">
        <div class="card__head"><h3>${icon('message')} Textos e mensagens</h3></div>
        <div class="card__body">
          ${text('event_title', 'Título da tela inicial', 60)}
          ${text('event_subtitle', 'Subtítulo', 160)}
          ${text('winner_title', 'Título de comemoração', 60)}
          ${text('winner_message', 'Mensagem ao ganhador', 200, true)}
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h3>${icon('dice')} Regras e animação do sorteio</h3></div>
        <div class="card__body">
          ${toggle('allow_multiple_wins', 'Permitir ganhar mais de uma vez', 'Desativado: quem já ganhou não concorre aos próximos prêmios do evento.')}
          ${range('animation_duration', 'Duração da roleta de nomes', 'Tempo em que os nomes passam até desacelerar e parar.', 4, 40, 1, 's')}
          ${range('suspense_pause', 'Pausa de suspense', 'Pausa dramática antes de revelar o ganhador.', 0.5, 6, 0.5, 's')}
          ${toggle('show_countdown', 'Contagem regressiva', 'Exibe 3, 2, 1 antes de a roleta começar.')}
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h3>${icon('monitor')} Apresentação e sons</h3></div>
        <div class="card__body">
          ${toggle('fullscreen_on_draw', 'Tela cheia automática', 'Entra em tela cheia ao iniciar o sorteio (ideal para TV e telão).')}
          ${toggle('sound_enabled', 'Efeitos sonoros', 'Cliques da roleta, rufar de tambores e fanfarra na revelação.')}
          ${range('sound_volume', 'Volume dos efeitos', 'Mantenha discreto para ambientes com microfone.', 0, 1, 0.05, '%')}
          <div class="setting-row"><div class="setting-row__text"><b>Testar som</b><span>Toque a fanfarra de revelação.</span></div>
            <button class="btn btn--secondary btn--sm" data-test-sound>${icon('volume')} Testar</button></div>
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h3>${icon('palette')} Logotipos</h3><button class="btn btn--ghost btn--sm" data-reset-logos>${icon('rotate')} Restaurar originais</button></div>
        <div class="card__body">
          <p class="subtle" style="margin:0 0 16px;font-size:13px">O sistema usa fundo escuro: prefira versões claras ou com fundo transparente (PNG).</p>
          <div class="logo-grid">
            <div class="field"><label class="field__label">WincashBR</label><div data-logo="logo_wincash">${dropzoneHTML(draft.logo_wincash, { label: 'Enviar logotipo', hint: 'PNG transparente', cls: 'dropzone--logo' })}</div></div>
            <div class="field"><label class="field__label">2M</label><div data-logo="logo_2m">${dropzoneHTML(draft.logo_2m, { label: 'Enviar logotipo', hint: 'PNG transparente', cls: 'dropzone--logo' })}</div></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h3>${icon('shield')} Segurança</h3></div>
        <form class="card__body" data-pw novalidate>
          <div class="field" data-field="current"><label class="field__label">Senha atual</label><input class="input" type="password" name="current" autocomplete="current-password"><div class="field__error"></div></div>
          <div class="grid-2" style="margin-top:16px">
            <div class="field" data-field="new"><label class="field__label">Nova senha</label><input class="input" type="password" name="new" autocomplete="new-password"><div class="field__error"></div></div>
            <div class="field" data-field="confirm"><label class="field__label">Confirmar</label><input class="input" type="password" name="confirm" autocomplete="new-password"><div class="field__error"></div></div>
          </div>
          <button class="btn btn--secondary" style="margin-top:18px" type="submit">${icon('lock')} Alterar senha</button>
        </form>
      </section>
    </div>
    <div data-savebar></div>`;

  const savebar = content.querySelector('[data-savebar]');

  const changed = () => Object.keys(draft).filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(saved[k]));
  function refreshBar() {
    const n = changed().length;
    savebar.innerHTML = n ? `<div class="save-bar"><span><i></i> ${n === 1 ? '1 alteração não salva' : `${n} alterações não salvas`}</span>
      <div style="display:flex;gap:8px"><button class="btn btn--ghost" data-discard>Descartar</button><button class="btn btn--primary" data-save>${icon('check')} Salvar configurações</button></div></div>` : '';
    if (n) {
      savebar.querySelector('[data-discard]').onclick = () => renderSettings({ root, navigate });
      savebar.querySelector('[data-save]').onclick = save;
    }
  }

  function paintRange(inp) {
    const min = +inp.min, max = +inp.max, v = +inp.value;
    inp.style.setProperty('--p', `${((v - min) / (max - min)) * 100}%`);
    inp.nextElementSibling.textContent = inp.dataset.unit === '%' ? `${Math.round(v * 100)}%` : `${v.toLocaleString('pt-BR')}s`;
  }
  $$('input[type=range]', content).forEach(paintRange);

  content.addEventListener('input', (e) => {
    const k = e.target.dataset.key;
    if (!k) return;
    if (e.target.type === 'checkbox') draft[k] = e.target.checked;
    else if (e.target.type === 'range') { draft[k] = Number(e.target.value); paintRange(e.target); }
    else draft[k] = e.target.value;
    if (k === 'sound_volume' || k === 'sound_enabled') sfx.configure({ volume: draft.sound_volume, enabled: draft.sound_enabled });
    refreshBar();
  });

  content.querySelector('[data-test-sound]').onclick = () => {
    if (!draft.sound_enabled) return toast('info', 'Efeitos sonoros desativados', 'Ative os efeitos para ouvir o teste.');
    sfx.configure({ enabled: true, volume: draft.sound_volume });
    sfx.test();
  };

  $$('[data-logo]', content).forEach((wrap) => {
    bindDropzone(wrap.querySelector('.dropzone'), { keepPng: true, maxSize: 900, onChange: (url) => { draft[wrap.dataset.logo] = url; refreshBar(); } });
  });
  content.querySelector('[data-reset-logos]').onclick = () => {
    ['logo_wincash', 'logo_2m'].forEach((k) => {
      draft[k] = defaults[k];
      const prev = content.querySelector(`[data-logo="${k}"] .dropzone__preview`);
      prev.hidden = false;
      prev.innerHTML = `<img src="${esc(defaults[k])}" alt="">`;
      content.querySelector(`[data-logo="${k}"] .dropzone__empty`).hidden = true;
    });
    refreshBar();
  };

  async function save(e) {
    clearErrors(content);
    const payload = {};
    changed().forEach((k) => { payload[k] = typeof draft[k] === 'string' ? draft[k].trim() : draft[k]; });
    for (const k of ['event_title', 'winner_title']) {
      if (k in payload && !payload[k]) {
        setFieldError(content.querySelector(`[data-field="${k}"]`), 'Este campo é obrigatório.');
        return toast('error', 'Verifique os campos', 'Há campos obrigatórios em branco.');
      }
    }
    await withLoading(e.currentTarget, async () => {
      try {
        const r = await api.saveSettings(payload);
        saved = r.settings;
        Object.assign(draft, saved);
        store.setSettings(saved);
        toast('success', 'Configurações salvas', 'As alterações já estão valendo.');
        refreshBar();
        // Atualiza logos no menu lateral
        root.querySelector('.sidebar__brand .wc').src = saved.logo_wincash;
        root.querySelector('.sidebar__brand .m2').src = saved.logo_2m;
      } catch (err) { toastError(err, 'Não foi possível salvar'); }
    });
  }

  const pw = content.querySelector('[data-pw]');
  pw.onsubmit = async (e) => {
    e.preventDefault();
    clearErrors(pw);
    const f = (n) => pw.querySelector(`[data-field="${n}"]`);
    const cur = pw.elements.current.value, nw = pw.elements.new.value;
    if (!cur) return setFieldError(f('current'), 'Informe a senha atual.');
    if (nw.length < 6) return setFieldError(f('new'), 'Use pelo menos 6 caracteres.');
    if (nw !== pw.elements.confirm.value) return setFieldError(f('confirm'), 'As senhas não coincidem.');
    await withLoading(pw.querySelector('[type=submit]'), async () => {
      try {
        await api.changePassword(cur, nw);
        pw.reset();
        toast('success', 'Senha alterada', 'Outras sessões abertas foram encerradas.');
      } catch (err) { setFieldError(f('current'), err.message); }
    });
  };

  // Restaura o som salvo ao sair sem salvar
  return () => sfx.configure({ enabled: store.settings.sound_enabled, volume: store.settings.sound_volume });
}
