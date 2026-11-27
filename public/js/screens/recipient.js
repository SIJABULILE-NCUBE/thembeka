// public/js/screens/recipient.js
// Gogo Moyo's phone: very large text, one big button, nothing complicated.
// It shows money Tendai sent, and any airtime or electricity he bought her.
// I check for new items every 3 seconds, so on the demo page it updates live.

import { callApi, formatUsd, formatDate, escapeHtml } from '../helpers.js';

let checkTimer = null;
let lastDrawn = '';

export async function show(screenArea) {
  clearInterval(checkTimer);
  lastDrawn = '';
  await refresh(screenArea);
  checkTimer = setInterval(() => refresh(screenArea), 3000);
}

async function refresh(screenArea) {
  // On Tendai's phone this screen can be left, so I stop checking when it is.
  const isGogoPhone = document.body.classList.contains('view-gogo');
  if (!isGogoPhone && window.location.hash !== '#recipient') {
    clearInterval(checkTimer);
    return;
  }

  let sends = [];
  let orders = [];
  try {
    [sends, orders] = await Promise.all([callApi('/history'), callApi('/essentials/orders')]);
  } catch {
    return;
  }

  const mine = sends.filter((send) => send.recipientId === 'grandma-moyo');
  const myOrders = orders.filter((order) => order.forName === 'Gogo Moyo');

  // Only redraw when something changed, so a button never jumps under her finger.
  const snapshot = JSON.stringify([mine, myOrders]);
  if (snapshot === lastDrawn) {
    return;
  }
  lastDrawn = snapshot;
  draw(screenArea, mine, myOrders);
}

function draw(screenArea, sends, orders) {
  const waiting = sends.find((send) => !send.confirmed);
  const received = sends.filter((send) => send.confirmed);

  const waitingHtml = waiting
    ? `
      <section class="gogo-card gogo-card-new" aria-label="New transfer">
        <p class="gogo-label">New from Tendai</p>
        <p class="recipient-amount">${formatUsd(waiting.amountUsdCents)} <span class="gogo-unit">USDT</span></p>
        <p class="muted center">Reference ${escapeHtml(waiting.reference)}</p>
        <button class="btn btn-primary btn-big" id="received" data-reference="${escapeHtml(waiting.reference)}">Confirm receipt</button>
        <div id="recipient-error" class="error" role="alert"></div>
      </section>`
    : '';

  const orderItems = orders.map((order) => {
    const icon = order.type === 'airtime' ? '📱' : '⚡';
    const what = order.type === 'airtime' ? `${escapeHtml(order.providerName)} airtime` : escapeHtml(order.unitName || 'Electricity token');
    const tokenHtml = order.token
      ? `<p class="gogo-token" aria-label="Electricity token">${escapeHtml(order.token)}</p>
         <p class="muted">Enter this token on your meter.</p>`
      : `<p class="gogo-done">Loaded to your phone</p>`;
    return `
      <li class="gogo-card">
        <p class="gogo-label"><span aria-hidden="true">${icon}</span> ${what}</p>
        <p class="gogo-value">${order.amountLocal} ${escapeHtml(order.currency)}</p>
        ${tokenHtml}
        <p class="muted small">From Tendai · ${formatDate(order.date)}</p>
      </li>`;
  });

  const receivedItems = received.map((send) => `
      <li class="gogo-card gogo-card-quiet">
        <p class="gogo-label"><span aria-hidden="true">✅</span> Money received</p>
        <p class="gogo-value">${formatUsd(send.amountUsdCents)} USDT</p>
        <p class="muted small">From Tendai · ${formatDate(send.confirmedAt || send.date)}</p>
      </li>`);

  const nothingYet = !waiting && orders.length === 0 && received.length === 0;

  screenArea.innerHTML = `
    <h1 class="center gogo-hello">Sawubona, Gogo Moyo</h1>
    <p class="center muted">Everything Tendai sends you appears here.</p>

    ${waitingHtml}

    ${nothingYet ? `
      <section class="gogo-empty">
        <img src="img/logo.svg" alt="" class="gogo-empty-mark" />
        <p>Nothing yet.</p>
        <p class="muted">When Tendai sends money, airtime or electricity, it appears here straight away.</p>
      </section>` : ''}

    ${orderItems.length > 0 ? `<h2 class="gogo-heading">Airtime and electricity</h2><ul class="gogo-list">${orderItems.join('')}</ul>` : ''}
    ${receivedItems.length > 0 ? `<h2 class="gogo-heading">Money received</h2><ul class="gogo-list">${receivedItems.join('')}</ul>` : ''}

    ${waiting || received.length > 0 ? `
      <section class="card gogo-help">
        <h2>How to use your money</h2>
        <ul class="plain-list">
          <li>Collect cash at a licensed agent near you</li>
          <li>Move it to your mobile money wallet</li>
          <li>Keep it as savings in USDT</li>
        </ul>
      </section>` : ''}
  `;

  const button = screenArea.querySelector('#received');
  if (button) {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await callApi('/send/confirm', { reference: button.dataset.reference });
        lastDrawn = '';
        await refresh(screenArea);
      } catch (error) {
        button.disabled = false;
        screenArea.querySelector('#recipient-error').textContent = error.message;
      }
    });
  }
}
