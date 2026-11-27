// public/js/screens/essentials.js
// Buy airtime or prepaid electricity for family in another country, paid in USDT.
// Three parts on one screen:
//   1. the form: airtime or electricity, country, network, number, amount
//   2. the quote: local amount, exchange rate, USDT cost and fees, safety check
//   3. the voucher: airtime loaded, or an electricity token
// All the maths and checks happen on the server, in code.

import { callApi, formatUsd, withLoading, resultCard, escapeHtml } from '../helpers.js';
import { copy } from '../copy.js';
import { goTo } from '../app.js';

let catalogue = null;

// What Tendai has chosen so far. I keep it between visits to this screen.
const choice = {
  type: 'airtime',
  countryCode: 'zw',
  providerId: 'econet',
  account: '',
  amountLocal: 5
};

export async function show(screenArea) {
  if (!catalogue) {
    catalogue = await callApi('/essentials/catalogue');
  }
  if (!choice.account) {
    useSavedAccount();
  }
  drawForm(screenArea);
}

function currentCountry() {
  return catalogue.countries.find((country) => country.code === choice.countryCode);
}

// Fills in Gogo Moyo's saved number or meter when it matches the choice.
function useSavedAccount() {
  const saved = catalogue.savedAccounts.find((item) => item.type === choice.type && item.countryCode === choice.countryCode);
  choice.account = saved ? saved.account : '';
  if (saved && choice.type === 'airtime') {
    choice.providerId = saved.providerId;
  }
}

function drawForm(screenArea) {
  const country = currentCountry();
  const isAirtime = choice.type === 'airtime';
  const amounts = isAirtime ? country.airtimeAmounts : country.electricityAmounts;
  if (!amounts.includes(choice.amountLocal) && choice.amountLocal < country.minAmount) {
    choice.amountLocal = amounts[1];
  }

  const countryOptions = catalogue.countries.map((item) => {
    const selected = item.code === choice.countryCode ? 'selected' : '';
    return `<option value="${item.code}" ${selected}>${item.flag} ${escapeHtml(item.name)} (${item.currency})</option>`;
  });

  const networkChips = country.networks.map((network) => {
    const pressed = network.id === choice.providerId ? 'true' : 'false';
    return `<button type="button" class="chip chip-choice" data-network="${network.id}" aria-pressed="${pressed}">${escapeHtml(network.name)}</button>`;
  });

  const amountChips = amounts.map((amount) => {
    const pressed = amount === choice.amountLocal ? 'true' : 'false';
    return `<button type="button" class="chip chip-choice" data-amount="${amount}" aria-pressed="${pressed}">${amount} ${country.currency}</button>`;
  });

  const saved = catalogue.savedAccounts.find((item) => item.type === choice.type && item.countryCode === choice.countryCode);

  screenArea.innerHTML = `
    <h1>Airtime and electricity</h1>
    <p class="muted">Pay for essentials for family anywhere in Africa, in USDT. You see the full cost before you pay.</p>

    <form id="essentials-form" class="card" novalidate>
      <div class="segmented" role="radiogroup" aria-label="What would you like to buy?">
        <button type="button" class="segment" data-type="airtime" role="radio" aria-checked="${isAirtime}">📱 Airtime</button>
        <button type="button" class="segment" data-type="electricity" role="radio" aria-checked="${!isAirtime}">⚡ Electricity</button>
      </div>

      <div class="field">
        <label class="label" for="country">Country</label>
        <select class="select" id="country">${countryOptions.join('')}</select>
        ${country.currencyNote ? `<p class="hint">${escapeHtml(country.currencyNote)}</p>` : ''}
      </div>

      ${isAirtime
        ? `<div class="field">
             <span class="label">Network</span>
             <div class="chip-row">${networkChips.join('')}</div>
           </div>`
        : `<div class="field">
             <span class="label">Electricity provider</span>
             <p class="provider-name">${escapeHtml(country.electricity.name)}</p>
           </div>`}

      <div class="field">
        <label class="label" for="account">${isAirtime ? 'Mobile number' : 'Meter number'}</label>
        <div class="input-with-prefix">
          ${isAirtime ? `<span class="input-prefix">${country.phonePrefix}</span>` : ''}
          <input class="input" id="account" inputmode="numeric" autocomplete="off"
            value="${escapeHtml(choice.account)}" placeholder="${isAirtime ? 'Mobile number' : '11 to 13 digits'}" />
        </div>
        ${saved ? `<p class="hint">Saved: ${escapeHtml(saved.label)}</p>` : ''}
      </div>

      <div class="field">
        <span class="label">Amount (${country.currency})</span>
        <div class="chip-row">${amountChips.join('')}</div>
        <label class="label sr-only" for="amount-custom">Other amount</label>
        <input class="input input-small" id="amount-custom" type="number" min="${country.minAmount}" max="${country.maxAmount}"
          inputmode="decimal" placeholder="Other amount" value="${amounts.includes(choice.amountLocal) ? '' : choice.amountLocal}" />
      </div>

      <button class="btn btn-primary" type="submit" id="quote-button">See the cost in USDT</button>
      <div id="essentials-error" class="error" role="alert"></div>
    </form>

    <div id="essentials-quote"></div>
    <button class="btn btn-secondary" id="back-home">Back</button>
  `;

  // Switching airtime or electricity, or the country, redraws the form.
  screenArea.querySelectorAll('[data-type]').forEach((button) => {
    button.addEventListener('click', () => {
      choice.type = button.dataset.type;
      choice.amountLocal = 0;
      useSavedAccount();
      drawForm(screenArea);
    });
  });

  screenArea.querySelector('#country').addEventListener('change', (event) => {
    choice.countryCode = event.target.value;
    choice.providerId = currentCountry().networks[0].id;
    choice.amountLocal = 0;
    useSavedAccount();
    drawForm(screenArea);
  });

  screenArea.querySelectorAll('[data-network]').forEach((button) => {
    button.addEventListener('click', () => {
      choice.providerId = button.dataset.network;
      pressOnly(screenArea, '[data-network]', button);
    });
  });

  screenArea.querySelectorAll('[data-amount]').forEach((button) => {
    button.addEventListener('click', () => {
      choice.amountLocal = Number(button.dataset.amount);
      screenArea.querySelector('#amount-custom').value = '';
      pressOnly(screenArea, '[data-amount]', button);
    });
  });

  screenArea.querySelector('#amount-custom').addEventListener('input', (event) => {
    if (event.target.value !== '') {
      choice.amountLocal = Number(event.target.value);
      pressOnly(screenArea, '[data-amount]', null);
    }
  });

  screenArea.querySelector('#back-home').addEventListener('click', () => goTo('home'));

  screenArea.querySelector('#essentials-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    choice.account = screenArea.querySelector('#account').value.trim();
    const errorArea = screenArea.querySelector('#essentials-error');
    errorArea.textContent = '';

    try {
      const button = screenArea.querySelector('#quote-button');
      const quote = await withLoading(button, 'Checking…', () => callApi('/essentials/quote', {
        type: choice.type,
        countryCode: choice.countryCode,
        providerId: choice.type === 'airtime' ? choice.providerId : country.electricity.id,
        account: choice.account,
        amountLocal: choice.amountLocal
      }));
      drawQuote(screenArea, quote);
    } catch (error) {
      errorArea.textContent = error.message;
    }
  });
}

function pressOnly(screenArea, selector, pressedButton) {
  screenArea.querySelectorAll(selector).forEach((button) => {
    button.setAttribute('aria-pressed', button === pressedButton ? 'true' : 'false');
  });
}

function drawQuote(screenArea, quote) {
  const quoteArea = screenArea.querySelector('#essentials-quote');
  const what = quote.type === 'airtime' ? `${quote.provider.name} airtime` : `${quote.provider.name} electricity`;
  const accountText = quote.type === 'airtime' ? `${quote.country.phonePrefix} ${quote.account.replace(/^0/, '')}` : quote.account;
  const rateBadge = quote.rateSource === 'live'
    ? '<span class="badge-live">Live rate</span>'
    : '<span class="badge-demo">Demo rate</span>';

  const safetyHtml = resultCard({
    result: quote.safety.result,
    checkedBy: quote.safety.checkedBy,
    explanation: quote.safety.explanation,
    reasons: quote.safety.result === 'pass' ? [] : quote.safety.reasons
  });

  const canPay = quote.safety.result !== 'stop';

  quoteArea.innerHTML = `
    <section class="card">
      <h2>${quote.country.flag} ${escapeHtml(what)}</h2>
      <dl class="summary">
        <div class="summary-row"><dt>${quote.type === 'airtime' ? 'Number' : 'Meter'}</dt><dd>${escapeHtml(accountText)}</dd></div>
        <div class="summary-row"><dt>They receive</dt><dd>${quote.amountLocal} ${quote.country.currency}</dd></div>
        <div class="summary-row"><dt>Exchange rate ${rateBadge}</dt><dd>1 USDT = ${quote.ratePerUsd} ${quote.country.currency}</dd></div>
        <div class="summary-row"><dt>In USDT</dt><dd>${formatUsd(quote.baseUsdCents)}</dd></div>
        <div class="summary-row"><dt>Thembeka fee</dt><dd>${formatUsd(quote.serviceFeeUsdCents)}</dd></div>
        <div class="summary-row"><dt>Network fee</dt><dd>${formatUsd(quote.networkFeeUsdCents)}</dd></div>
        <div class="summary-row summary-total"><dt>Total</dt><dd>${formatUsd(quote.totalUsdCents)} USDT</dd></div>
      </dl>
    </section>

    ${safetyHtml}

    ${quote.needsConfirmation ? `
      <label class="check-row">
        <input type="checkbox" id="confirm-number" />
        <span>I have confirmed this ${quote.type === 'airtime' ? 'number' : 'meter number'} with the person.</span>
      </label>` : ''}

    ${canPay ? `<button class="btn btn-primary" id="pay-button" ${quote.needsConfirmation ? 'disabled' : ''}>Approve and pay ${formatUsd(quote.totalUsdCents)} USDT</button>` : ''}
    <div id="pay-error" class="error" role="alert"></div>
  `;

  quoteArea.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const confirmBox = quoteArea.querySelector('#confirm-number');
  const payButton = quoteArea.querySelector('#pay-button');
  if (confirmBox) {
    confirmBox.addEventListener('change', () => {
      payButton.disabled = !confirmBox.checked;
    });
  }

  if (payButton) {
    payButton.addEventListener('click', async () => {
      try {
        const order = await withLoading(payButton, 'Paying…', () => callApi('/essentials/buy', {
          quoteId: quote.quoteId,
          confirmedByUser: confirmBox ? confirmBox.checked : false
        }));
        drawVoucher(screenArea, order);
      } catch (error) {
        quoteArea.querySelector('#pay-error').textContent = error.message;
      }
    });
  }
}

function drawVoucher(screenArea, order) {
  const isAirtime = order.type === 'airtime';
  const forText = order.forName === 'New number' ? 'the recipient' : escapeHtml(order.forName);

  screenArea.innerHTML = `
    <img class="big-tick" src="img/logo.svg" alt="" />
    <h1 class="center">${isAirtime ? 'Airtime sent' : 'Electricity token ready'}</h1>
    <p class="center">${order.flag} ${order.amountLocal} ${escapeHtml(order.currency)} of ${escapeHtml(order.providerName)}${isAirtime ? ' airtime' : ''} for ${forText}</p>

    ${isAirtime
      ? `<section class="card card-highlight"><strong>Loaded to the number ending ${escapeHtml(order.account.slice(-3))}.</strong></section>`
      : `<section class="card voucher">
           <p class="label">${escapeHtml(order.unitName)}</p>
           <p class="voucher-token">${escapeHtml(order.token)}</p>
           <p class="muted">${forText === 'the recipient' ? 'Share this token with the recipient.' : `${forText} can also see this token on her phone.`}</p>
         </section>`}

    <section class="card">
      <dl class="summary">
        <div class="summary-row"><dt>Paid</dt><dd>${formatUsd(order.totalUsdCents)} USDT</dd></div>
        <div class="summary-row"><dt>Reference</dt><dd>${escapeHtml(order.reference)}</dd></div>
      </dl>
      ${order.simulated ? `<p class="muted">${copy.simulatedVoucherNote}</p>` : ''}
    </section>

    <button class="btn btn-primary" id="buy-another">Buy something else</button>
    <button class="btn btn-secondary" id="done">Done</button>
  `;

  screenArea.querySelector('#buy-another').addEventListener('click', () => drawForm(screenArea));
  screenArea.querySelector('#done').addEventListener('click', () => goTo('home'));
}
