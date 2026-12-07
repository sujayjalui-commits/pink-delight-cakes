export async function showAddresses(api) {
  const section = document.querySelector('#addresses');
  const form = section.querySelector('form');
  const list = section.querySelector('#address-list');
  const message = section.querySelector('#address-message');
  const add = section.querySelector('#new-address');
  let editing;
  function open(address) {
    editing = address?.id;
    form.querySelector('h3').textContent = editing ? 'Edit address' : 'Add address';
    form.reset();
    for (const field of ['label','street','city','pincode']) form.elements[field].value = address?.[field] || '';
    form.hidden = false;
    add.hidden = true;
    message.textContent = '';
    form.elements.label.focus();
  }
  function close() {
    form.hidden = true;
    add.hidden = false;
    editing = undefined;
  }
  async function refresh() {
    const {addresses} = await api('addresses');
    list.replaceChildren();
    list.classList.toggle('address-list-empty', addresses.length === 0);
    if (!addresses.length) list.textContent = 'No saved addresses yet.';
    for (const address of addresses) {
      const card = document.createElement('article');
      const title = document.createElement('strong');
      title.textContent = address.label;
      const details = document.createElement('p');
      details.append(address.street, document.createElement('br'), [address.city, address.pincode].join(', '));
      card.append(title,details);
      for (const caption of ['Edit','Remove']) {
        const button = document.createElement('button');
        button.className = 'btn btn-secondary btn-small';
        button.textContent = caption;
        button.onclick = async () => {
          if (caption === 'Edit') return open(address);
          if (!confirm('Remove this saved address?')) return;
          try {
            await api('addresses/' + address.id,'DELETE');
            if (editing === address.id) close();
            await refresh();
            message.textContent = 'Address removed.';
          } catch (error) { message.textContent = error.message; }
        };
        card.append(button);
      }
      list.append(card);
    }
  }

  add.onclick = () => open();
  section.querySelector('#cancel-address').onclick = close;
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('.btn-primary');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await api(editing ? 'addresses/' + editing : 'addresses',editing ? 'PUT' : 'POST',Object.fromEntries(new FormData(form)));
      close();
      await refresh();
      message.textContent = 'Address saved.';
    } catch (error) { message.textContent = error.message; }
    finally { submit.disabled = false; }
  };
  await refresh();
}
