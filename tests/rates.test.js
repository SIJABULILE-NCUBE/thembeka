// tests/rates.test.js
// Checks the currency maths for the converter (demo rates, so no internet needed).
// Run with: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoRateSet, localToUsdCents, usdCentsToLocal, currencies } from '../src/money/rates.js';

const rates = demoRateSet();

test('demo rates are marked as demo', () => {
  assert.equal(rates.source, 'demo');
});

test('R1,500 converts to 83.34 US dollars at the demo rate (rounded up)', () => {
  assert.equal(localToUsdCents(1500, 'ZAR', rates), 8334);
});

test('100 US dollars converts to 12,950 Kenyan shillings', () => {
  assert.equal(usdCentsToLocal(10000, 'KES', rates), 12950);
});

test('every currency in the converter has a demo rate', () => {
  for (const currency of currencies) {
    assert.ok(rates.perUsd[currency.code] > 0, currency.code);
  }
});

test('an unknown currency gives a clear error', () => {
  assert.throws(() => localToUsdCents(100, 'XYZ', rates), /No rate for XYZ/);
});
