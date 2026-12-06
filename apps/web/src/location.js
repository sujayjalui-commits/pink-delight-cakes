const trigger = document.querySelector('[data-delivery-picker]');
const dialog = document.createElement('dialog');
dialog.className = 'delivery-picker';
dialog.setAttribute('aria-labelledby', 'delivery-title');
dialog.innerHTML = `<form>
<i class="fa-solid fa-location-dot location-mark" aria-hidden="true"></i>
<h2 id="delivery-title">Where would you like delivery?</h2>
<p>Check delivery availability in your area.</p>
<button class="btn btn-secondary" type="button" data-gps><i class="fa-solid fa-location-arrow" aria-hidden="true"></i> Detect my location</button>
<p class="gps-note">Uses your device GPS via BigDataCloud</p>
<label class="pin-divider" for="delivery-pin">Enter a 6-digit pincode</label>
<div class="pin-row"><input id="delivery-pin" name="pin" placeholder="e.g. 400080" autocomplete="postal-code" inputmode="numeric" maxlength="6" pattern="[1-9][0-9]{5}" required><button class="btn btn-primary" type="submit">Check</button></div>
<div class="delivery-result" hidden><p data-coverage aria-live="polite"></p><button type="button" class="btn btn-primary" data-continue hidden>Continue to Mumbai →</button></div>
<section data-addresses hidden><div class="address-section-heading"><h3>Saved addresses</h3><a href="/account/#addresses">Manage addresses</a></div><div data-address-options></div></section>
<button class="picker-dismiss" type="button" data-close aria-label="Close delivery location">×</button><p role="status"></p><small class="delivery-city-note">We currently deliver only in Mumbai.</small></form>`;
document.body.append(dialog);
const form = dialog.querySelector('form');
const pin = form.elements.pin;
const status = dialog.querySelector('[role=status]');
const gps = dialog.querySelector('[data-gps]');
const valid = /^[1-9][0-9]{5}$/;
let deliveryArea = new Set();
async function loadCoverage() {
  try {
    const response = await fetch('/api/settings/public', {cache:'no-store'});
    if (!response.ok) throw Error();
    const {settings} = await response.json();
    deliveryArea = new Set(settings.deliveryPincodes.split(',').filter(Boolean));
  } catch {
    deliveryArea = new Set();
  }
}
const resultPanel = dialog.querySelector('.delivery-result');
const confirmPin = dialog.querySelector('[data-continue]');
function updateCoverage() {
  const available = deliveryArea.has(pin.value);
  resultPanel.hidden = false;
  confirmPin.hidden = !available;
  resultPanel.querySelector('[data-coverage]').textContent = available
    ? 'Delivery available in Mumbai · ' + pin.value
    : 'Delivery is not confirmed for ' + pin.value + '. Try another pincode.';
}
const key = 'pink-delight.delivery-pincode';
let selected = '';
let generation = 0;
try { selected = localStorage.getItem(key) || ''; } catch {}
const addressKey = 'pink-delight.delivery-address-id';
const savedSection = dialog.querySelector('[data-addresses]');
const options = dialog.querySelector('[data-address-options]');
let address = null;
let refreshVersion = 0;
function rememberAddress(value) {
  address = value;
  try {
    if (value) localStorage.setItem(addressKey, value.id);
    else localStorage.removeItem(addressKey);
  } catch {}
}
function render() {
  const destination = address ? [address.label, address.pincode].join(', ') : selected;
  const label = destination ? 'Delivery location: ' + destination : 'Delivery location';
  trigger.toggleAttribute('data-address-selected', Boolean(address));
  trigger.title = label;
  trigger.setAttribute('aria-label', label);
}
async function refreshAddresses() {
  const version = ++refreshVersion;
  savedSection.hidden = true;
  options.replaceChildren();
  try {
    const response = await fetch('/api/customer/addresses', {cache:'no-store'});
    if (version !== refreshVersion) return;
    if (response.status === 401) {
      rememberAddress(null);
      render();
      return;
    }
    if (!response.ok) throw Error();
    const {addresses} = await response.json();
    if (version !== refreshVersion) return;
    let id = address?.id;
    try { id = localStorage.getItem(addressKey); } catch {}
    rememberAddress(addresses.find(entry => entry.id === id) || null);
    render();
    for (const entry of addresses) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.className = 'saved-address-choice';
      const title = document.createElement('strong');
      title.textContent = entry.label;
      const details = document.createElement('span');
      details.textContent = [entry.street, entry.city, entry.pincode].join(', ');
      const result = document.createElement('small');
      result.textContent = deliveryArea.has(entry.pincode)
        ? 'Delivery available' : 'Delivery subject to confirmation';
      choice.append(title, details, result);
      choice.setAttribute('aria-pressed', String(entry.id === address?.id));
      choice.onclick = () => {
        rememberAddress(entry);
        render();
        dialog.close();
      };
      options.append(choice);
    }
    savedSection.hidden = false;
  } catch {
    if (version !== refreshVersion) return;
    address = null;
    render();
    if (dialog.open) status.textContent = 'Saved addresses could not load. You can still enter a pincode.';
  }
}
render();
async function refreshAvatar() {
  const avatar = document.querySelector('.account-avatar');
  try {
    const response = await fetch('/api/customer/session', {cache:'no-store'});
    if (!response.ok) return;
    const {account} = await response.json();
    avatar.title = account ? 'My account · ' + account.display_name : 'My account';
    avatar.setAttribute('aria-label', avatar.title);
    if (account) avatar.textContent = Array.from(account.display_name.trim())[0]?.toUpperCase() || '●';
    else avatar.innerHTML = '<i class="fa-regular fa-user" aria-hidden="true"></i>';
  } catch { /* The avatar remains a working link when offline. */ }
}
window.addEventListener('pageshow', refreshAvatar);
trigger.onclick = async () => {
  pin.value = address?.pincode || selected;
  resultPanel.hidden = true;
  status.textContent = '';
  dialog.showModal();
  pin.focus();
  const check = form.querySelector('[type="submit"]');
  check.disabled = true;
  await loadCoverage();
  check.disabled = false;
  refreshAddresses();
};
function cancelLookup() { generation++; gps.disabled = false; }
pin.oninput = () => { cancelLookup(); resultPanel.hidden = true; status.textContent = ""; };
dialog.onclose = cancelLookup;
dialog.querySelector('[data-close]').onclick = () => dialog.close();
form.onsubmit = event => {
  event.preventDefault();
  if (!valid.test(pin.value)) return;
  cancelLookup();
  status.textContent = "";
  updateCoverage();
};
confirmPin.onclick = () => {
  if (resultPanel.hidden || !deliveryArea.has(pin.value)) return;
  ++refreshVersion;
  rememberAddress(null);
  selected = pin.value;
  try { localStorage.setItem(key, selected); } catch {}
  render();
  dialog.close();
};
gps.onclick = () => {
  resultPanel.hidden = true;
  const request = ++generation;
  const fail = () => {
    if (generation !== request) return;
    gps.disabled = false;
    status.textContent = 'Location unavailable. Please enter your pincode.';
  };
  if (!navigator.geolocation) return fail();
  gps.disabled = true;
  status.textContent = 'Finding your pincode…';
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    if (generation !== request) return;
    try {
      const params = new URLSearchParams({ latitude: coords.latitude, longitude: coords.longitude, localityLanguage: 'en' });
      const response = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?' + params, {signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (generation !== request) return;
      if (data.countryCode === 'IN' && !valid.test(data.postcode)) {
        status.textContent = 'Location found, but no pincode was returned. Please enter it manually.';
        gps.disabled = false;
        return;
      }
      if (data.countryCode !== 'IN') throw Error();
      if (generation !== request) return;
      pin.value = data.postcode;
      updateCoverage();
      status.textContent = '';
      gps.disabled = false;
    } catch { fail(); }
  }, fail, { timeout: 12000 });
};
