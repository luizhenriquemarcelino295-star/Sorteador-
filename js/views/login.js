// Login do administrador (ou criação da senha no primeiro acesso).
import { api } from '../api.js';
import { store } from '../store.js';
import { icon } from '../icons.js';
import { lockupHTML, setFieldError, clearErrors, withLoading, toast } from '../ui.js';

export function renderLogin({ root, query, navigate }) {
  const setup = !store.auth.configured;
  const next = query.get('next') || '/admin';

  const pwField = (name, label, auto) => `
    <div class="field" data-field="${name}">
      <label class="field__label" for="f-${name}">${label}</label>
      <div class="input-wrap">
        <input class="input" id="f-${name}" name="${name}" type="password" autocomplete="${auto}" required>
        <button type="button" class="icon-btn pw-toggle" data-toggle="${name}" aria-label="Mostrar senha">${icon('eye')}</button>
      </div>
      <div class="field__error"></div>
    </div>`;

  root.innerHTML = `
  <div class="auth view">
    <form class="auth__card card" novalidate>
      ${lockupHTML(store.settings)}
      <h1>${setup ? 'Configuração inicial' : 'Acesso administrativo'}</h1>
      <p>${setup
        ? 'Crie a senha que protegerá o painel e a realização dos sorteios.'
        : 'Informe a senha para gerenciar o sorteio.'}</p>
      ${pwField('password', setup ? 'Nova senha' : 'Senha', setup ? 'new-password' : 'current-password')}
      ${setup ? pwField('confirm', 'Confirme a senha', 'new-password') : ''}
      <button class="btn btn--primary btn--lg btn--block" type="submit" style="margin-top:22px">
        ${icon(setup ? 'shield' : 'lock')} ${setup ? 'Criar senha e entrar' : 'Entrar'}
      </button>
      <div class="auth__back"><a class="btn btn--ghost btn--sm" href="#/">${icon('arrowLeft')} Voltar à tela inicial</a></div>
    </form>
  </div>`;

  const form = root.querySelector('form');
  root.querySelectorAll('[data-toggle]').forEach((b) => {
    b.onclick = () => {
      const inp = form.elements[b.dataset.toggle];
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.innerHTML = icon(show ? 'eyeOff' : 'eye');
    };
  });
  setTimeout(() => form.elements.password.focus(), 60);

  form.onsubmit = async (e) => {
    e.preventDefault();
    clearErrors(form);
    const pw = form.elements.password.value;
    const f = (n) => form.querySelector(`[data-field="${n}"]`);
    if (!pw) return setFieldError(f('password'), 'Informe a senha.');
    if (setup) {
      if (pw.length < 6) return setFieldError(f('password'), 'Use pelo menos 6 caracteres.');
      if (pw !== form.elements.confirm.value) return setFieldError(f('confirm'), 'As senhas não coincidem.');
    }
    await withLoading(form.querySelector('[type=submit]'), async () => {
      try {
        await (setup ? api.setup(pw) : api.login(pw));
        toast('success', setup ? 'Senha criada com sucesso' : 'Bem-vindo de volta!', setup ? 'Guarde esta senha em local seguro.' : '');
        navigate(next);
      } catch (err) {
        setFieldError(f('password'), err.message);
        form.elements.password.select();
      }
    });
  };
}
