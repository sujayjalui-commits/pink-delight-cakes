import {emailLogin} from './email-login.js';
import {api,googleButton} from './google-button.js';
import {showAddresses} from './addresses.js';
import {captureClaim, bindHistory} from './history.js';
const pending = {token:captureClaim()};
window.addEventListener('pagehide',() => { pending.token = null; });
document.addEventListener('visibilitychange',() => { if (document.hidden) pending.token = null; });
window.addEventListener('hashchange',() => {
  if (new URLSearchParams(location.hash.slice(1)).has('claim')) location.reload();
});
const status = document.querySelector('[role=status]');
async function start() {
  const {account, configured,emailConfigured,claimSession} = await api('session');
  if (account) {
    status.textContent = 'Signed in as ' + account.display_name;
    document.querySelector('#method').textContent = account.linked ? 'Google and email link' : account.email_login ? 'Email link' : 'Google';
    if (!account.linked && configured && emailConfigured) {
      const link = document.querySelector('#account-link');
      link.hidden = false;
      const ready = account.email_login && account.can_link;
      link.querySelector('p').textContent = ready
        ? 'Link Google to combine your saved addresses, inquiries and bookings. Choose the Google account with the same email address.'
        : 'To combine Google and email-link histories, sign out and sign in with a fresh email link sent to your Google email address. Then open Profile and link Google.';
      const button = link.querySelector('button');
      button.hidden = !ready;
      button.onclick = async () => {
        button.hidden = true;
        const message = link.querySelector('[role=status]');
        try { await googleButton(link.querySelector('.link-google-button'),message,true); }
        catch (error) { message.textContent = error.message; button.hidden = false; }
      };
    }
    const logout = document.querySelector('#logout');
    logout.hidden = false;
    logout.onclick = async () => {
      try { await api('logout','POST'); location.reload(); } catch (error) { status.textContent = error.message; }
    };
    const dashboard = document.querySelector('#dashboard');
    dashboard.hidden = false;
    const panels = [...dashboard.querySelectorAll('.panels > section')];
    const loadHistory = bindHistory(api,pending,claimSession,account.display_name);
    if (pending.token) location.hash = 'orders';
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
  const openedBookingLink = Boolean(pending.token);
  pending.token = null;
  emailLogin(document.querySelector('#google-button'),emailConfigured);
  if (!configured) {
    status.textContent = 'Google sign-in is currently unavailable.';
    return;
  }
  status.textContent = 'Sign in to your bakery account.';
  if (openedBookingLink) status.textContent = 'Sign in first, then reopen the original booking link from your message to claim it.';
  await googleButton(document.querySelector('#google-button'),status);
}
start().catch(error => { status.textContent = error.message; });
