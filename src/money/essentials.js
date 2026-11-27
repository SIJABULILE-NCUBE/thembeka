// src/money/essentials.js
// Airtime and prepaid electricity, paid in USDT.
//
// How a purchase works:
//   1. quote:  convert the local amount to USDT, add the fees, run the code rules
//   2. buy:    only after Tendai approves; the wallet pays the partner and the
//              partner returns a voucher (airtime top-up or electricity token)
//
// In the demo the partner is simulated, so the voucher is not valid for real use.
// A real version would call a licensed airtime and utility partner here.

import { readFileSync } from 'node:fs';
import { randomUUID, randomInt } from 'node:crypto';

const catalogue = JSON.parse(readFileSync(new URL('../../data/essentials.json', import.meta.url), 'utf8'));
const quoteMinutes = 10;

const quotes = new Map();
let orders = [];

export function getCatalogue() {
  return catalogue;
}

export function findCountry(countryCode) {
  return catalogue.countries.find((country) => country.code === countryCode) || null;
}

// For airtime the provider is the network; for electricity it is the country's utility.
export function findProvider(country, type, providerId) {
  if (type === 'electricity') {
    return country.electricity;
  }
  return country.networks.find((network) => network.id === providerId) || null;
}

// Fees: a small percentage service fee plus the (simulated) network fee.
export function priceInUsdCents(baseUsdCents) {
  const serviceFeeUsdCents = Math.ceil((baseUsdCents * catalogue.serviceFeePercent) / 100);
  const networkFeeUsdCents = catalogue.networkFeeUsdCents;
  return {
    baseUsdCents,
    serviceFeeUsdCents,
    networkFeeUsdCents,
    totalUsdCents: baseUsdCents + serviceFeeUsdCents + networkFeeUsdCents
  };
}

export function saveQuote(details) {
  const id = randomUUID();
  quotes.set(id, { ...details, id, expiresAt: Date.now() + quoteMinutes * 60 * 1000 });
  return id;
}

// Each quote can only be used once, and only for 10 minutes.
export function takeQuote(id) {
  const quote = quotes.get(id);
  if (!quote) {
    return null;
  }
  quotes.delete(id);
  return Date.now() > quote.expiresAt ? null : quote;
}

// Simulated partner: returns a voucher. Electricity tokens are 20 digits,
// shown in groups of 4, like real prepaid tokens.
export function issueVoucher(quote) {
  const reference = 'ESS-' + Math.random().toString(36).slice(2, 10).toUpperCase();

  if (quote.type === 'electricity') {
    let token = '';
    for (let index = 0; index < 20; index = index + 1) {
      token = token + randomInt(0, 10);
    }
    return { reference, token: token.match(/.{4}/g).join(' ') };
  }
  return { reference, token: null };
}

export function saveOrder(order) {
  orders.unshift(order);
}

export function listOrders() {
  return orders;
}

export function clearOrders() {
  orders = [];
  quotes.clear();
}
