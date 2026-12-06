import {api} from './google-button.js';

export function emailLogin(anchor, configured) {
  const params = new URLSearchParams(location.search);
  const code = params.get('mode') === 'signIn' && params.get('oobCode');
  const section = document.createElement('section');
  section.className = 'signin-card';
  section.innerHTML = '<form><div class="field"><label for="login-email">Email address</label><input id="login-email" type="email" autocomplete="email" required maxlength="254"></div><button class="btn btn-primary btn-small"></button><p role="status"></p></form><div class="signin-divider">or</div>';
  anchor.before(section);
  section.append(anchor);
  anchor.classList.add('signin-google');
  const host = section.closest('.account-header, .welcome-signin');
  host.classList.add('signin-heading');
  const form = section.querySelector('form');
  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const message = form.querySelector('p');
  button.textContent = code ? 'Confirm sign-in' : 'Email me a sign-in link';
  if (code) {
    try { input.value = localStorage.getItem('pd.pending-email') || ''; } catch {}
    history.replaceState(null,'',location.pathname);
  }
  if (!configured) {
    button.disabled = true;
    input.disabled = true;
    message.textContent = 'Email sign-in is currently unavailable.';
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (!configured || button.disabled) return;
    button.disabled = true;
    const email = input.value.trim();
    try {
      await api(code ? 'email-finish' : 'email-send','POST',{email,code:code || undefined});
      if (code) {
        try { localStorage.removeItem('pd.pending-email'); } catch {}
        location.replace('/account/');
        return;
      }
      try { localStorage.setItem('pd.pending-email',email); } catch {}
      message.textContent = 'Check your inbox for your sign-in link.';
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  };
}
