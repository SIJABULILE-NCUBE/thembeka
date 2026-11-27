// tests/essentials.test.js
// Checks the airtime and electricity rules and the currency maths.
// Run with: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEssentials } from '../src/checks/essentialsCheck.js';
import { getCatalogue, findCountry, priceInUsdCents } from '../src/money/essentials.js';
import { demoRateSet, localToUsdCents, usdCentsToLocal } from '../src/money/rates.js';

const catalogue = getCatalogue();
const zimbabwe = findCountry('zw');
const kenya = findCountry('ke');

function check(details) {
  return checkEssentials(details, catalogue.savedAccounts, catalogue.usualMaxUsdCents);
}

test("Gogo Moyo's saved ZESA meter gives Low risk", () => {
  const result = check({ type: 'electricity', country: zimbabwe, account: '04123456789', amountLocal: 10, totalUsdCents: 1020 });
  assert.equal(result.result, 'pass');
});

test("Gogo Moyo's saved number works with or without the leading 0", () => {
  const withZero = check({ type: 'airtime', country: zimbabwe, account: '0771234567', amountLocal: 5, totalUsdCents: 513 });
  const withoutZero = check({ type: 'airtime', country: zimbabwe, account: '771234567', amountLocal: 5, totalUsdCents: 513 });
  assert.equal(withZero.result, 'pass');
  assert.equal(withoutZero.result, 'pass');
});

test('a new number needs a review', () => {
  const result = check({ type: 'airtime', country: kenya, account: '0712345678', amountLocal: 100, totalUsdCents: 85 });
  assert.equal(result.result, 'review');
});

test('a phone number with the wrong length is High risk', () => {
  const result = check({ type: 'airtime', country: zimbabwe, account: '07712', amountLocal: 5, totalUsdCents: 513 });
  assert.equal(result.result, 'stop');
});

test('an amount over the limit is High risk', () => {
  const result = check({ type: 'electricity', country: zimbabwe, account: '04123456789', amountLocal: 5000, totalUsdCents: 507580 });
  assert.equal(result.result, 'stop');
});

test('a larger amount than usual needs a review', () => {
  const result = check({ type: 'electricity', country: zimbabwe, account: '04123456789', amountLocal: 100, totalUsdCents: 10155 });
  assert.equal(result.result, 'review');
});

test('R1,500 converts to 83.34 US dollars at the demo rate (rounded up)', () => {
  assert.equal(localToUsdCents(1500, 'ZAR', demoRateSet()), 8334);
});

test('converting back gives the local amount', () => {
  assert.equal(usdCentsToLocal(10000, 'KES', demoRateSet()), 12950);
});

test('fees: 1.5% service fee plus the network fee', () => {
  const price = priceInUsdCents(1000);
  assert.equal(price.serviceFeeUsdCents, 15);
  assert.equal(price.totalUsdCents, 1020);
});

test('every country has networks, an electricity provider and amounts', () => {
  for (const country of catalogue.countries) {
    assert.ok(country.networks.length > 0, country.name);
    assert.ok(country.electricity.name, country.name);
    assert.ok(country.airtimeAmounts.every((amount) => amount >= country.minAmount), country.name);
  }
});
