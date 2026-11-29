// public/js/showcase.js
// The demo page: Tendai's phone, Gogo's phone and "Behind the scenes".
// The two phones are the real app in frames. This file only runs the side
// panel: the live activity list, the currency converter and the tabs on phones.

const feed = document.getElementById('feed');
const feedEmpty = document.getElementById('feed-empty');

let lastId = 0;
let serverStartedAt = null;
let rates = null;

async function getJson(path, body) {
  const options = body === undefined
    ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(`/api${path}`, options);
  return response.json();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

// ---------- Live activity ----------

async function checkActivity() {
  let data;
  try {
    data = await getJson(`/activity?since=${lastId}`);
  } catch {
    return;
  }

  // A restarted server starts counting again, so I clear the list too.
  if (serverStartedAt && data.startedAt !== serverStartedAt) {
    clearFeed();
    data = await getJson('/activity?since=0');
  }
  serverStartedAt = data.startedAt;

  for (const entry of data.entries) {
    addEntry(entry);
    lastId = Math.max(lastId, entry.id);
  }

  if (data.entries.length > 0) {
    showDot('tab-behind');
  }
}

function addEntry(entry) {
  const time = new Date(entry.time).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const where = entry.onDevice ? 'On the device' : 'Online';

  const item = document.createElement('li');
  item.className = `sc-entry tone-${entry.tone}`;
  item.innerHTML = `
    <div class="sc-entry-top">
      <span class="kind kind-${entry.kind}" aria-hidden="true"></span>
      <span class="sc-actor">${escapeHtml(entry.actor)}</span>
      <span class="sc-where ${entry.onDevice ? 'is-device' : ''}">${where}</span>
      <time>${time}</time>
    </div>
    <p class="sc-entry-title">${escapeHtml(entry.title)}</p>
    ${entry.detail ? `<p class="sc-entry-detail">${escapeHtml(entry.detail)}</p>` : ''}
  `;

  // Newest at the top, and I keep the list to 60 items.
  feed.prepend(item);
  while (feed.children.length > 60) {
    feed.lastElementChild.remove();
  }
  feedEmpty.hidden = true;
}

function clearFeed() {
  feed.innerHTML = '';
  feedEmpty.hidden = false;
  lastId = 0;
}

// ---------- Currency converter ----------

async function loadRates() {
  try {
    rates = await getJson('/rates');
  } catch {
    return;
  }

  const badge = document.getElementById('rate-badge');
  const note = document.getElementById('rate-note');

  if (rates.source === 'live') {
    badge.className = 'badge-live';
    badge.textContent = 'Live rates';
    const updated = rates.updatedAt ? new Date(rates.updatedAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    note.innerHTML = `${escapeHtml(rates.usdtNote)} Updated ${escapeHtml(updated)}. <a href="${rates.providerUrl}" target="_blank" rel="noopener">Rates by ExchangeRate-API</a>.`;
  } else {
    badge.className = 'badge-demo';
    badge.textContent = 'Demo rates (offline)';
    note.textContent = `${rates.usdtNote} No internet connection, so fixed demo rates are shown.`;
  }

  fillSelect('convert-from', 'ZAR');
  fillSelect('convert-to', 'USD');
  drawRateList();
  convert();
}

function fillSelect(id, selectedCode) {
  const select = document.getElementById(id);
  const current = select.value || selectedCode;
  select.innerHTML = rates.currencies.map((currency) => {
    const selected = currency.code === current ? 'selected' : '';
    return `<option value="${currency.code}" ${selected}>${currency.code} · ${escapeHtml(currency.short)}</option>`;
  }).join('');
}

function drawRateList() {
  const list = document.getElementById('rate-list');
  list.innerHTML = rates.currencies
    .filter((currency) => currency.code !== 'USD')
    .map((currency) => `<li><span>${currency.code}</span><strong>${formatNumber(rates.perUsd[currency.code])}</strong></li>`)
    .join('');
}

function convert() {
  if (!rates) {
    return;
  }
  const amount = Number(document.getElementById('convert-amount').value) || 0;
  const from = document.getElementById('convert-from').value;
  const to = document.getElementById('convert-to').value;

  const usdt = amount / rates.perUsd[from];
  const converted = usdt * rates.perUsd[to];

  document.getElementById('convert-usdt').textContent = formatNumber(usdt);
  document.getElementById('convert-to-amount').textContent = formatNumber(converted);
}

function formatNumber(number) {
  const digits = number >= 1000 ? 0 : 2;
  return number.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

['convert-amount', 'convert-from', 'convert-to'].forEach((id) => {
  document.getElementById(id).addEventListener('input', convert);
});

// ---------- Status badge ----------

async function checkStatus() {
  const badge = document.getElementById('sc-status');
  try {
    const status = await getJson('/status');
    badge.textContent = status.modelsReady ? 'Offline AI checks ready' : 'Rule-based checks';
    badge.classList.toggle('is-loading', !status.modelsReady);
    badge.title = status.modelsReady
      ? 'The three AI models are loaded on this machine.'
      : 'The AI models are not loaded here, so the code rules run on their own. The full version runs the models on the device.';
  } catch {
    badge.textContent = 'Server not running';
  }
}

// ---------- Reset demo ----------

document.getElementById('sc-reset').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  await getJson('/demo/reset', {});
  clearFeed();
  document.getElementById('frame-tendai').src = 'app.html?view=sender';
  document.getElementById('frame-gogo').src = 'app.html?view=gogo#recipient';
  await checkActivity();
  button.disabled = false;
});

// ---------- Tabs (small screens only) ----------

const tabs = document.querySelectorAll('.sc-tabs [role="tab"]');
tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    tabs.forEach((other) => {
      const isThis = other === tab;
      other.setAttribute('aria-selected', String(isThis));
      document.getElementById(other.getAttribute('aria-controls')).classList.toggle('is-active', isThis);
    });
    const dot = tab.querySelector('.sc-dot');
    if (dot) {
      dot.hidden = true;
    }
  });
});

// A small dot on a tab means something new happened there.
function showDot(tabId) {
  const tab = document.getElementById(tabId);
  if (tab.getAttribute('aria-selected') === 'true' || window.innerWidth > 1120) {
    return;
  }
  tab.querySelector('.sc-dot').hidden = false;
}

// Gogo's tab gets a dot when a transfer or voucher arrives for her.
let gogoCount = null;
async function checkGogo() {
  try {
    const [sends, orders] = await Promise.all([getJson('/history'), getJson('/essentials/orders')]);
    const count = sends.length + orders.length;
    if (gogoCount !== null && count > gogoCount) {
      showDot('tab-gogo');
    }
    gogoCount = count;
  } catch {
    // Nothing to do; I try again in a moment.
  }
}

// ---------- Start ----------

checkStatus();
loadRates();
checkActivity();
checkGogo();
setInterval(checkActivity, 1500);
setInterval(checkStatus, 5000);
setInterval(checkGogo, 3000);
setInterval(loadRates, 10 * 60 * 1000);
