// public/js/screens/home.js
// Home: balance, the last send and the main button to start sending.

import { callApi, formatUsd, formatRand, escapeHtml } from '../helpers.js';
import { copy } from '../copy.js';
import { goTo, isEmbedded } from '../app.js';

export async function show(screenArea, state) {
  let balanceHtml = '<p class="muted">Balance is currently unavailable.</p>';
  let lastSendHtml = '<p class="muted">No transfers yet.</p>';

  try {
    const balance = await callApi('/wallet/balance');
    const demoLabel = balance.simulated ? '<span class="badge-demo">Demonstration wallet</span>' : '';
    balanceHtml = `<p class="amount">${formatUsd(balance.balanceUsdCents)} <span class="muted">USDT</span></p>${demoLabel}`;
  } catch {
    // I keep the friendly "not available" text if the wallet can't be reached.
  }

  const sends = await callApi('/history');
  if (sends.length > 0) {
    const last = sends[0];
    const status = last.confirmed ? 'Confirmed' : 'Awaiting confirmation';
    lastSendHtml = `
      <p><strong>${escapeHtml(last.recipientName)}</strong>: ${formatUsd(last.amountUsdCents)}
      <span class="muted">(${formatRand(last.amountRandCents)})</span></p>
      <p class="muted"><span class="status-dot ${last.confirmed ? 'is-confirmed' : ''}"></span>${status}</p>
    `;
  }

  screenArea.innerHTML = `
    <h1>${copy.greeting}</h1>
    <p class="muted">Send money home securely. Every transfer is checked on your device before it is sent.</p>

    <section class="card card-highlight">
      <h2>Your balance</h2>
      ${balanceHtml}
    </section>

    <section class="card">
      <h2>Most recent transfer</h2>
      ${lastSendHtml}
    </section>

    <button class="btn btn-primary" id="start-send">Send money home</button>
    <button class="btn btn-secondary btn-essentials" id="open-essentials">
      <span aria-hidden="true">📱⚡</span> Buy airtime or electricity
    </button>
    <button class="btn btn-secondary" id="open-converter">Currency converter</button>
    <button class="btn btn-secondary" id="open-history">Transaction history</button>
    ${isEmbedded ? '' : '<button class="btn btn-link" id="open-recipient">Open Gogo\'s view (demonstration)</button>'}
  `;

  screenArea.querySelector('#start-send').addEventListener('click', () => {
    // A new send starts fresh, but I keep a verified KYC.
    state.scamCheck = null;
    state.preparedSend = null;
    goTo(state.kycVerified ? 'cost' : 'kyc');
  });
  screenArea.querySelector('#open-essentials').addEventListener('click', () => goTo('essentials'));
  screenArea.querySelector('#open-converter').addEventListener('click', () => goTo('converter'));
  screenArea.querySelector('#open-history').addEventListener('click', () => goTo('history'));
  // On the demo page Gogo's phone is already next to Tendai's, so this link is hidden there.
  const recipientLink = screenArea.querySelector('#open-recipient');
  if (recipientLink) {
    recipientLink.addEventListener('click', () => {
      window.location.href = 'app.html?view=gogo';
    });
  }
}
