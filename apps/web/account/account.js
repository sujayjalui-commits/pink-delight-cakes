import {emailLogin} from './email-login.js';
import {api,googleButton} from './google-button.js';
import {showAddresses} from './addresses.js';
import {captureClaim, bindHistory} from './history.js';
const claimToken = captureClaim();
const status = document.querySelector('[role=status]');
async function start() {
  const {account, configured,emailConfigured} = await api('session');
  if (account) {
    status.textContent = 'Signed in as ' + account.display_name;
    document.querySelector('#method').textContent = account.email_login ? 'Email link' : 'Google';
    const logout = document.querySelector('#logout');
    logout.hidden = false;
    logout.onclick = async () => {
      try { await api('logout','POST'); location.reload(); } catch (error) { status.textContent = error.message; }
    };
    const dashboard = document.querySelector('#dashboard');
    dashboard.hidden = false;
    const panels = [...dashboard.querySelectorAll('.panels > section')];
    const loadHistory = bindHistory(api,claimToken);
    if (claimToken) location.hash = 'orders';
    function navigate() {
      const current = panels.find(panel => '#' + panel.id === location.hash) || panels[0];
      if (['inquiries','orders'].includes(current.id)) loadHistory(current.id);
      for (const panel of panels) panel.hidden = panel !== current;
      for (const link of dashboard.querySelectorAll('nav a')) {
        if (link.hash === '#' + current.id) link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
      }
    }
    navigate();
    window.addEventListener('hashchange', navigate);
    const form = document.querySelector('#personal');
    form.elements.name.value = account.display_name;
    form.elements.phone.value = account.phone || '';
    form.onsubmit = async event => {
      event.preventDefault();
      const name = form.elements.name.value.trim();
      const phone = form.elements.phone.value.replace(/[ ()-]/g,'');
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await api('profile','PUT',{name,phone});
        status.textContent = 'Signed in as ' + name;
        document.querySelector('#feedback').textContent = 'Profile saved.';
      } catch (error) { document.querySelector('#feedback').textContent = error.message; }
      finally { button.disabled = false; }
    };
    await showAddresses(api).catch(error => document.querySelector('#address-message').textContent = error.message);
    return;
  }
  emailLogin(document.querySelector('#google-button'),emailConfigured);
  if (!configured) {
    status.textContent = 'Google sign-in is currently unavailable.';
    return;
  }
  status.textContent = 'Sign in to your bakery account.';
  if (claimToken) status.textContent = 'Sign in to claim your bakery booking. If you switch browsers, reopen the booking link after signing in.';
  await googleButton(document.querySelector('#google-button'),status);
}
start().catch(error => { status.textContent = error.message; });
