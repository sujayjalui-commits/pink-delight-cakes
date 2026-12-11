export async function api(path, method = 'GET', body) {
  const response = await fetch('/api/customer/' + path, { method, headers: body ? {'Content-Type':'application/json'} : {}, body: body && JSON.stringify(body) });
  if (!response.ok) {
    const error = Error((await response.json()).error || 'Request failed. Refresh and try again.');
    error.status = response.status;
    throw error;
  }
  return response.json();
}
export async function googleButton(container,status,linking = false) {
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  await new Promise((resolve,reject) => {
    script.onload = resolve;
    script.onerror = () => reject(Error('Google sign-in could not load. Refresh to try again.'));
    document.head.append(script);
  });
  const {clientId, nonce} = await api(linking ? 'link-challenge' : 'challenge','POST');
  google.accounts.id.initialize({client_id:clientId, nonce, callback:async ({credential}) => {
    try { await api(linking ? 'link-google' : 'google','POST',{credential}); location.reload(); }
    catch (error) { status.textContent = error.message; }
  }});

  google.accounts.id.renderButton(container, {theme:'outline',shape:'pill',size:'large',text:'continue_with'});
}