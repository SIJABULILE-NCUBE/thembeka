// src/money/rates.js
// Exchange rates for the currency converter and for airtime and electricity.
//
// When the laptop or server is online, I fetch live rates (US dollar base) from
// ExchangeRate-API's free open endpoint and keep them for 30 minutes.
// When it is offline, or the request fails, I use the demo rates in
// data/demoRates.json, and the screen says "Demo rates".
//
// I treat 1 USDT as 1 US dollar. USDT is designed to track the dollar,
// but a licensed provider would quote the exact rate before a real purchase.

import { loadDemoRates } from '../data.js';

const liveUrl = 'https://open.er-api.com/v6/latest/USD';
const cacheMinutes = 30;
const timeoutMs = 4000;

const demoRates = loadDemoRates();

// The currencies Thembeka shows, in the order the converter lists them.
export const currencies = [
  { code: 'USD', name: 'US dollar', short: 'US dollar', symbol: '$', country: 'Zimbabwe (USD)' },
  { code: 'ZAR', name: 'South African rand', short: 'rand', symbol: 'R', country: 'South Africa' },
  { code: 'MZN', name: 'Mozambican metical', short: 'metical', symbol: 'MT', country: 'Mozambique' },
  { code: 'MWK', name: 'Malawian kwacha', short: 'kwacha', symbol: 'MK', country: 'Malawi' },
  { code: 'ZMW', name: 'Zambian kwacha', short: 'kwacha', symbol: 'K', country: 'Zambia' },
  { code: 'KES', name: 'Kenyan shilling', short: 'shilling', symbol: 'KSh', country: 'Kenya' },
  { code: 'TZS', name: 'Tanzanian shilling', short: 'shilling', symbol: 'TSh', country: 'Tanzania' },
  { code: 'BWP', name: 'Botswana pula', short: 'pula', symbol: 'P', country: 'Botswana' }
];

let cache = null;

// Returns { source: 'live' | 'demo', updatedAt, perUsd: { ZAR: 18.1, ... } }
export async function getRates() {
  const cacheIsFresh = cache && Date.now() - cache.fetchedAt < cacheMinutes * 60 * 1000;
  if (cacheIsFresh) {
    return cache.rates;
  }

  try {
    const response = await fetch(liveUrl, { signal: AbortSignal.timeout(timeoutMs) });
    const data = await response.json();

    if (data.result !== 'success' || !data.rates) {
      throw new Error('Rate service returned no rates');
    }

    const perUsd = {};
    for (const currency of currencies) {
      const rate = Number(data.rates[currency.code]);
      // If the live list is missing a currency, I fall back to the demo rate for it.
      perUsd[currency.code] = rate > 0 ? rate : demoRates.perUsd[currency.code];
    }

    const rates = {
      source: 'live',
      provider: 'ExchangeRate-API',
      providerUrl: 'https://www.exchangerate-api.com',
      updatedAt: data.time_last_update_utc ? new Date(data.time_last_update_utc).toISOString() : new Date().toISOString(),
      perUsd
    };
    cache = { rates, fetchedAt: Date.now() };
    return rates;
  } catch (error) {
    console.log(`Live rates unavailable, using demo rates: ${error.message}`);
    // I don't cache the demo rates, so the next request tries live again.
    return demoRateSet();
  }
}

export function demoRateSet() {
  return {
    source: 'demo',
    provider: 'Demo rates',
    updatedAt: null,
    perUsd: { ...demoRates.perUsd }
  };
}

// Converts an amount in a local currency (in whole units, like 1500 rand)
// to US cents. I round up, so the person never pays less than the real price.
export function localToUsdCents(amountLocal, currencyCode, rates) {
  const perUsd = rates.perUsd[currencyCode];
  if (!perUsd) {
    throw new Error(`No rate for ${currencyCode}`);
  }
  return Math.ceil((amountLocal / perUsd) * 100);
}

// The other way: US cents to a local amount, rounded to 2 decimals.
export function usdCentsToLocal(usdCents, currencyCode, rates) {
  const perUsd = rates.perUsd[currencyCode];
  return Math.round((usdCents / 100) * perUsd * 100) / 100;
}
