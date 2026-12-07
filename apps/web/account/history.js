export function captureClaim() {
  const token = new URLSearchParams(location.hash.slice(1)).get('claim');
  if (token && /^[a-f0-9-]{36}$/.test(token)) {
    try { localStorage.setItem('pd.bookingClaim',token); } catch {}
    history.replaceState(null,'',location.pathname + location.search + '#orders');
    return token;
  }
  try { return localStorage.getItem('pd.bookingClaim'); } catch { return null; }
}

export function bindHistory(api, token) {
  const box = document.querySelector('#claim-booking');
  box.hidden = !token;
  const button = box.querySelector('button');
  button.onclick = async () => {
    button.disabled = true;
    try {
      await api('claim','POST',{token});
      try { localStorage.removeItem('pd.bookingClaim'); } catch {}
      box.hidden = true;
      await load('orders');
    } catch (error) {
      if (error.status === 410) {
        try { localStorage.removeItem('pd.bookingClaim'); } catch {}
        button.hidden = true;
        box.querySelector('p').hidden = true;
      }
      box.querySelector('[role=status]').textContent = error.message;
    } finally { button.disabled = false; }
  };
  let sequence = 0;
  async function load(section) {
    const request = ++sequence;
    const list = document.querySelector('#' + section + ' .history-list');
    list.textContent = 'Loading…';
    try {
      const {items} = await api('history');
      if (request !== sequence) return;
      const booked = section === 'orders';
      list.replaceChildren();
      for (const item of items.filter(row => Boolean(row.booked) === booked)) {
        const card = document.createElement('article');
        const title = document.createElement('h3');
        title.textContent = item.cake || 'Custom cake';
        const status = document.createElement('span');
        status.className = 'history-status';
        status.textContent = item.status.replaceAll('_',' ');
        const meta = document.createElement('p');
        const date = item.event_date && new Date(item.event_date + 'T12:00:00');
        const details = ['#' + item.id, item.fulfillment_type === 'pickup' ? 'Pickup' : 'Delivery'];
        if (date && !Number.isNaN(date.getTime())) details.push(date.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}));
        if (item.quoted_amount != null) details.push('₹' + Number(item.quoted_amount).toLocaleString('en-IN'));
        meta.textContent = details.join(' · ');
        card.append(title,status,meta);
        list.append(card);
      }
      if (!list.childElementCount) list.textContent = booked ? 'Confirmed bookings linked to your account will appear here.' : 'Inquiries you submit while signed in will appear here.';
    } catch (error) {
      if (request === sequence) list.textContent = error.message;
    }
  }
  return load;
}
