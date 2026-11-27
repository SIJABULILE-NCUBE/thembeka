// public/js/screens/converter.js
// Currency converter: how much an amount is in USDT, and what that is in the
// recipient's currency. The server gives me the rates: live when online,
// demo rates when offline. The badge shows which one Tendai is looking at.

import { callApi, escapeHtml } from '../helpers.js';
import { goTo } from '../app.js';

// I remember the last choice, so coming back to this screen keeps it.
const choice = { amount: 1500, from: 'ZAR', to: 'USD' };

export async function show(screenArea) {
  screenArea.innerHTML = '<h1>Currency converter</h1><p class="muted">Loading rates…</p>';

  let rates;
  try {
    rates = await callApi('/rates');
  } catch (error) {
    screenArea.innerHTML = `
      <h1>Currency converter</h1>
      <p class="error">${escapeHtml(error.message)}</p>
      <button class="btn btn-secondary" id="back-home">Back</button>`;
    screenArea.querySelector('#back-home').addEventListener('click', () => goTo('home'));
    return;
  }

  const options = (selectedCode) => rates.currencies.map((currency) => {
    const selected = currency.code === selectedCode ? 'selected' : '';
    return `<option value="${currency.code}" ${selected}>${currency.code} · ${escapeHtml(currency.short)}</option>`;
  }).join('');

  const isLive = rates.source === 'live';
  const badge = isLive
    ? '<span class="badge-live">Live rates</span>'
    : '<span class="badge-demo">Demo rates</span>';

  const updated = isLive && rates.updatedAt
    ? new Date(rates.updatedAt).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })
    : '';

  const rateRows = rates.currencies
    .filter((currency) => currency.code !== 'USD')
    .map((currency) => `
      <div class="summary-row">
        <dt>${escapeHtml(currency.country)}</dt>
        <dd>${formatNumber(rates.perUsd[currency.code])} ${currency.code}</dd>
      </div>`)
    .join('');

  screenArea.innerHTML = `
    <h1>Currency converter</h1>
    <p class="muted">See what an amount is worth in USDT, and what your family receives in their own currency.</p>

    <section class="card">
      <div class="converter-head">
        <h2>Convert</h2>
        ${badge}
      </div>

      <div class="field">
        <label class="label" for="convert-amount">Amount</label>
        <div class="converter-row">
          <input class="input" id="convert-amount" type="number" min="0" inputmode="decimal" value="${choice.amount}" />
          <label class="sr-only" for="convert-from">From currency</label>
          <select class="select" id="convert-from">${options(choice.from)}</select>
        </div>
      </div>

      <div class="converter-result">
        <p class="label">In USDT</p>
        <p class="converter-usdt"><span id="convert-usdt">…</span> <span class="muted">USDT</span></p>
      </div>

      <div class="field">
        <label class="label" for="convert-to">Your family receives</label>
        <div class="converter-row">
          <p class="converter-to" id="convert-to-amount">…</p>
          <select class="select" id="convert-to">${options(choice.to)}</select>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>1 USDT equals</h2>
      <dl class="summary">${rateRows}</dl>
      <p class="muted small">
        ${escapeHtml(rates.usdtNote)}
        ${isLive
          ? `Updated ${escapeHtml(updated)}. <a href="${rates.providerUrl}" target="_blank" rel="noopener">Rates by ExchangeRate-API</a>.`
          : 'There is no internet connection, so fixed demo rates are shown.'}
        A licensed provider confirms the exact rate before any real purchase.
      </p>
    </section>

    <button class="btn btn-secondary" id="back-home">Back</button>
  `;

  function convert() {
    choice.amount = Number(screenArea.querySelector('#convert-amount').value) || 0;
    choice.from = screenArea.querySelector('#convert-from').value;
    choice.to = screenArea.querySelector('#convert-to').value;

    // Everything goes through the US dollar: amount → USDT → the other currency.
    const usdt = choice.amount / rates.perUsd[choice.from];
    const converted = usdt * rates.perUsd[choice.to];

    screenArea.querySelector('#convert-usdt').textContent = formatNumber(usdt);
    screenArea.querySelector('#convert-to-amount').textContent = formatNumber(converted);
  }

  ['#convert-amount', '#convert-from', '#convert-to'].forEach((selector) => {
    screenArea.querySelector(selector).addEventListener('input', convert);
  });
  screenArea.querySelector('#back-home').addEventListener('click', () => goTo('home'));

  convert();
}

// Big numbers (like 2,600 shillings) without decimals, small ones with 2.
function formatNumber(number) {
  const digits = number >= 1000 ? 0 : 2;
  return number.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
