// src/routes/api.js
// All the API routes the screens call. Each route checks its input, runs the
// code rules and local AI, and returns simple JSON.
// Only POST /send/approve can move money, and only for a prepared send.

import express from 'express';
import { checkKyc } from '../checks/kycCheck.js';
import { checkTransfer } from '../checks/transferFlags.js';
import { checkMessageWords } from '../checks/messageWarnings.js';
import { combineResult } from '../checks/combineResult.js';
import { compareCosts } from '../money/costCompare.js';
import { getBalance, prepareUsdtTransfer, sendUsdt, getWalletMode, resetSimulatedBalance } from '../money/wallet.js';
import { savePreparedSend, takePreparedSend, readHistory, addToHistory, markAsReceived, clearHistory } from '../money/sendStore.js';
import { getRates, currencies, localToUsdCents } from '../money/rates.js';
import {
  getCatalogue, findCountry, findProvider, priceInUsdCents,
  saveQuote, takeQuote, issueVoucher, saveOrder, listOrders, clearOrders
} from '../money/essentials.js';
import { checkEssentials } from '../checks/essentialsCheck.js';
import { logActivity, getActivity, clearActivity, maskNumber, startedAt } from '../activity.js';
import { findClosestScams } from '../ai/scamSearch.js';
import { classifyMessage } from '../ai/decision.js';
import { explainResult } from '../ai/explain.js';
import { getModelStatus } from '../ai/models.js';
import { loadProfiles, loadMessages, loadDemoRates } from '../data.js';
import { patternNames } from './patternNames.js';

const router = express.Router();
const profiles = loadProfiles();
const demoRates = loadDemoRates();
const providerName = 'Demo Licensed Provider';

// ---------- Status and demo data ----------

router.get('/status', (request, response) => {
  const models = getModelStatus();
  const modelsReady = models.explainer || models.embedder || models.decider;
  response.json({ ok: true, modelsReady, models, walletMode: getWalletMode(), providerName });
});

router.get('/demo', (request, response) => {
  response.json({
    sender: profiles.tendai,
    recipients: [profiles['grandma-moyo'], profiles['unknown-sender']],
    messages: loadMessages(),
    providerName
  });
});

// ---------- KYC pre-check (on the device) ----------

router.post('/kyc/check', async (request, response) => {
  const details = request.body.details || {};
  const check = checkKyc(details, profiles.tendai.accountName);

  const fallbackText = kycFallbackText(check.result);
  const explained = await explainResult('KYC pre-check of ID details', check, fallbackText);

  logActivity({
    actor: 'Code rules',
    kind: 'rules',
    title: `KYC pre-check: ${resultWord(check.result)}`,
    detail: `Checked the ${details.documentType || 'document'} ending ${maskNumber(details.documentNumber)}: required fields, expiry date, age, number format and name match. ${check.reasons.join(' ')}`,
    tone: check.result
  });
  logExplanation(explained);

  response.json({ ...check, ...explained, checkedBy: 'Thembeka' });
});

// Sending to the provider is the only KYC step that needs the internet.
// In the demo the provider's answer is simulated, and the app says so.
router.post('/kyc/submit', (request, response) => {
  const details = request.body.details || {};
  const check = checkKyc(details, profiles.tendai.accountName);

  if (check.result === 'stop') {
    response.status(400).json({ error: 'Please correct your details before submitting.' });
    return;
  }

  logActivity({
    actor: `${providerName} (simulated)`,
    kind: 'partner',
    title: 'Official KYC verification: verified',
    detail: 'Only this step needs the internet. The licensed provider does the official KYC under FICA. In the demo its answer is simulated.',
    tone: 'pass',
    onDevice: false
  });

  response.json({ status: 'verified', provider: providerName, simulated: true });
});

// ---------- True-cost comparison (code only) ----------

router.post('/cost', (request, response) => {
  const amountCents = Number(request.body.amountCents);
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    response.status(400).json({ error: 'Please enter a valid amount.' });
    return;
  }

  const comparison = compareCosts(amountCents, demoRates);

  logActivity({
    actor: 'Cost engine (code)',
    kind: 'rules',
    title: `Compared ${comparison.options.length} ways to send R${(amountCents / 100).toLocaleString('en-US')}`,
    detail: `With Thembeka the recipient receives ${formatUsd(comparison.best.receivedUsdCents)} in USDT. The fee is fixed and shown before sending. The informal carrier can only be shown as a range.`,
    tone: 'info'
  });

  response.json({ ...comparison, summary: costSummary(comparison) });
});

// ---------- Scam and money mule check (on the device) ----------

router.post('/scam/check', async (request, response) => {
  const { recipientId, amountCents, message } = request.body;
  const transfer = { recipientId, amountCents: Number(amountCents) };

  // 1. Code rules: always run, even with no AI.
  const transferCheck = checkTransfer(transfer, profiles.tendai, readHistory());
  const messageCheck = checkMessageWords(message);
  const flags = [...transferCheck.flags, ...messageCheck.flags];

  // 2. Scam library search (embeddings) and 3. decision model.
  const closestScams = await findClosestScams(message);
  const closestScam = closestScams ? closestScams[0] : null;
  const decision = await classifyMessage(message);

  // 4. Combine everything. The AI can only make the result stricter.
  const result = combineResult({ flags, scamMatch: closestScam, decision });
  const reasons = flags.map((flag) => flag.reason);

  // 5. Plain-language explanation.
  const explained = await explainResult(
    'safety check of a request for money',
    { result, reasons },
    scamFallbackText(result)
  );

  logActivity({
    actor: 'Code rules',
    kind: 'rules',
    title: flags.length > 0 ? `Found ${flags.length} warning sign${flags.length === 1 ? '' : 's'}` : 'No warning signs found',
    detail: flags.length > 0 ? reasons.join(' ') : 'Checked the recipient, the amount, how often Tendai sends, and the wording of the message.',
    tone: flags.some((flag) => flag.serious) ? 'stop' : flags.length > 0 ? 'review' : 'pass'
  });

  if (closestScam) {
    const percent = Math.round(closestScam.score * 100);
    logActivity({
      actor: 'EmbeddingGemma (on device)',
      kind: 'ai',
      title: `Closest known scam: ${patternNames[closestScam.pattern] || closestScam.pattern}`,
      detail: `${percent}% similar in meaning to a scam in the library of 18 examples. A match of 80% or more means High risk, 65% or more means Review.`,
      tone: closestScam.score >= 0.8 ? 'stop' : closestScam.score >= 0.65 ? 'review' : 'info'
    });
  } else {
    logActivity({ actor: 'EmbeddingGemma (on device)', kind: 'ai', title: 'Scam library search skipped', detail: 'The AI model is not loaded, so the code rules decide on their own.', tone: 'info' });
  }

  if (decision) {
    logActivity({
      actor: 'Laya (on device)',
      kind: 'ai',
      title: 'Risk assessment',
      detail: `Low risk ${Math.round(decision.pass * 100)}%, review ${Math.round(decision.review * 100)}%, high risk ${Math.round(decision.stop * 100)}%.`,
      tone: 'info'
    });
  }

  logActivity({
    actor: 'Thembeka decision',
    kind: 'rules',
    title: `Final result: ${resultWord(result)}`,
    detail: 'The code rules decide. The AI can only make the result stricter, never safer.',
    tone: result
  });
  logExplanation(explained);

  response.json({
    result,
    reasons,
    closestScam,
    decision,
    explanation: explained.explanation,
    aiUsed: Boolean(closestScam || decision || explained.aiUsed),
    checkedBy: 'Thembeka'
  });
});

// ---------- Wallet ----------

router.get('/wallet/balance', async (request, response) => {
  try {
    response.json(await getBalance());
  } catch (error) {
    response.status(503).json({ error: error.message });
  }
});

// ---------- Send: prepare, approve, confirm ----------

router.post('/send/prepare', async (request, response) => {
  const { recipientId, amountCents, message, scamResult, kycStatus } = request.body;
  const recipient = profiles[recipientId];

  if (!recipient) {
    response.status(400).json({ error: 'Please select a recipient.' });
    return;
  }

  // I run the code rules again here, so the screen can't skip the safety check.
  const flags = [
    ...checkTransfer({ recipientId, amountCents: Number(amountCents) }, profiles.tendai, readHistory()).flags,
    ...checkMessageWords(message).flags
  ];
  const codeResult = combineResult({ flags });
  const safetyResult = stricter(codeResult, scamResult || 'pass');

  const comparison = compareCosts(Number(amountCents), demoRates);
  const thembeka = comparison.options.find((option) => option.id === 'thembeka');

  try {
    const quote = await prepareUsdtTransfer(recipient.walletAddress, thembeka.receivedUsdCents);

    const preparedId = savePreparedSend({
      recipientId,
      recipientName: recipient.accountName,
      recipientAddress: recipient.walletAddress,
      amountRandCents: Number(amountCents),
      amountUsdCents: thembeka.receivedUsdCents,
      feeRandCents: thembeka.feeCents,
      networkFeeUsdCents: quote.networkFeeUsdCents,
      safetyResult,
      kycStatus: kycStatus || 'not checked'
    });

    logActivity({
      actor: 'Thembeka',
      kind: 'rules',
      title: `Transfer prepared: ${formatUsd(thembeka.receivedUsdCents)} to ${recipient.accountName}`,
      detail: `The code rules ran again on the server, so the safety check cannot be skipped. Result: ${resultWord(safetyResult)}. Waiting for Tendai's approval; this summary expires in 10 minutes.`,
      tone: safetyResult
    });

    response.json({
      preparedId,
      recipientName: recipient.accountName,
      amountRandCents: Number(amountCents),
      amountUsdCents: thembeka.receivedUsdCents,
      feeRandCents: thembeka.feeCents,
      networkFeeUsdCents: quote.networkFeeUsdCents,
      safetyResult,
      kycStatus: kycStatus || 'not checked',
      needsConfirmation: safetyResult !== 'pass',
      simulated: Boolean(quote.simulated)
    });
  } catch (error) {
    response.status(503).json({ error: error.message });
  }
});

// The only route that moves money. It needs a prepared send, and for a
// "check first" or "stop" result, the person's own confirmation.
router.post('/send/approve', async (request, response) => {
  const { preparedId, confirmedByUser } = request.body;
  const preparedSend = takePreparedSend(preparedId);

  if (!preparedSend) {
    response.status(400).json({ error: 'This transfer has expired. Please start again.' });
    return;
  }

  if (preparedSend.safetyResult !== 'pass' && confirmedByUser !== true) {
    response.status(400).json({ error: 'Please confirm that you have verified the request with the person.' });
    return;
  }

  try {
    const sent = await sendUsdt(preparedSend.recipientAddress, preparedSend.amountUsdCents);
    const record = {
      reference: sent.reference,
      date: new Date().toISOString(),
      recipientId: preparedSend.recipientId,
      recipientName: preparedSend.recipientName,
      amountRandCents: preparedSend.amountRandCents,
      amountUsdCents: preparedSend.amountUsdCents,
      safetyResult: preparedSend.safetyResult,
      confirmed: false,
      simulated: Boolean(sent.simulated)
    };
    addToHistory(record);

    logActivity({ actor: 'Tendai', kind: 'person', title: 'Approved the transfer', detail: preparedSend.safetyResult === 'pass' ? 'Nothing moves until the sender says yes.' : 'Tendai confirmed he had checked the request with the person first.', tone: 'info', onDevice: true });
    logActivity({
      actor: `WDK wallet (${record.simulated ? 'simulated' : 'testnet'})`,
      kind: 'wallet',
      title: `Sent ${(record.amountUsdCents / 100).toFixed(2)} USDT to ${record.recipientName}`,
      detail: `Reference ${record.reference}. ${record.simulated ? 'Demonstration transaction: no funds were transferred.' : ''}`,
      tone: 'pass',
      onDevice: false
    });

    response.json(record);
  } catch (error) {
    response.status(503).json({ error: `${error.message} No funds have been sent.` });
  }
});

router.post('/send/confirm', (request, response) => {
  const send = markAsReceived(request.body.reference);
  if (!send) {
    response.status(404).json({ error: 'This transfer could not be found.' });
    return;
  }

  logActivity({ actor: send.recipientName, kind: 'person', title: 'Confirmed receipt', detail: `Reference ${send.reference}. Tendai is notified, so both sides have a record.`, tone: 'pass' });
  response.json(send);
});

router.get('/history', (request, response) => {
  response.json(readHistory());
});


// ---------- Behind the scenes (demo page) ----------

router.get('/activity', (request, response) => {
  response.json({ startedAt, entries: getActivity(Number(request.query.since) || 0) });
});

// Resets the demo so every presentation starts the same way.
router.post('/demo/reset', (request, response) => {
  clearHistory();
  clearOrders();
  clearActivity();
  resetSimulatedBalance();
  logActivity({ actor: 'Thembeka', kind: 'rules', title: 'Demo reset', detail: 'History, vouchers and the demo wallet balance were reset.', tone: 'info' });
  response.json({ ok: true });
});

// ---------- Exchange rates ----------

router.get('/rates', async (request, response) => {
  const rates = await getRates();
  response.json({ ...rates, currencies, usdtNote: '1 USDT is treated as 1 US dollar.' });
});

// ---------- Airtime and electricity, paid in USDT ----------

router.get('/essentials/catalogue', (request, response) => {
  response.json(getCatalogue());
});

router.post('/essentials/quote', async (request, response) => {
  const { type, countryCode, providerId, account } = request.body;
  const amountLocal = Number(request.body.amountLocal);
  const country = findCountry(countryCode);

  if (type !== 'airtime' && type !== 'electricity') {
    response.status(400).json({ error: 'Please choose airtime or electricity.' });
    return;
  }
  if (!country) {
    response.status(400).json({ error: 'Please choose a country.' });
    return;
  }
  const provider = findProvider(country, type, providerId);
  if (!provider) {
    response.status(400).json({ error: 'Please choose a network.' });
    return;
  }
  if (!(amountLocal > 0)) {
    response.status(400).json({ error: 'Please enter a valid amount.' });
    return;
  }

  const rates = await getRates();
  const price = priceInUsdCents(localToUsdCents(amountLocal, country.currency, rates));
  const catalogue = getCatalogue();

  const check = checkEssentials(
    { type, country, account, amountLocal, totalUsdCents: price.totalUsdCents },
    catalogue.savedAccounts,
    catalogue.usualMaxUsdCents
  );

  const quoteId = check.result === 'stop' ? null : saveQuote({
    type, countryCode, countryName: country.name, flag: country.flag,
    providerId: provider.id, providerName: provider.name, unitName: provider.unitName || null,
    account: String(account).replace(/\D/g, ''), amountLocal, currency: country.currency,
    ratePerUsd: rates.perUsd[country.currency], rateSource: rates.source,
    ...price, safetyResult: check.result
  });

  logActivity({
    actor: rates.source === 'live' ? `Live rates (${rates.provider})` : 'Demo rates (offline)',
    kind: 'rates',
    title: `1 USDT = ${rates.perUsd[country.currency]} ${country.currency}`,
    detail: `${amountLocal} ${country.currency} of ${provider.name} ${type} costs ${(price.totalUsdCents / 100).toFixed(2)} USDT, including a ${getCatalogue().serviceFeePercent}% service fee and the network fee.`,
    tone: 'info',
    onDevice: rates.source !== 'live'
  });
  logActivity({
    actor: 'Code rules',
    kind: 'rules',
    title: `${type === 'airtime' ? 'Airtime' : 'Electricity'} check: ${resultWord(check.result)}`,
    detail: check.reasons.length > 0 ? check.reasons.join(' ') : `Checked the ${type === 'airtime' ? 'number' : 'meter number'} ending ${maskNumber(account)}, the amount limits and whether it is a saved number.`,
    tone: check.result
  });

  response.json({
    quoteId,
    type,
    country: { code: country.code, name: country.name, flag: country.flag, currency: country.currency, phonePrefix: country.phonePrefix },
    provider: { id: provider.id, name: provider.name },
    account: String(account).replace(/\D/g, ''),
    amountLocal,
    ratePerUsd: rates.perUsd[country.currency],
    rateSource: rates.source,
    rateProvider: rates.provider,
    ...price,
    safety: {
      result: check.result,
      reasons: check.reasons,
      explanation: essentialsFallbackText(check.result),
      checkedBy: 'Safety check by Thembeka'
    },
    needsConfirmation: check.result === 'review'
  });
});

router.post('/essentials/buy', async (request, response) => {
  const { quoteId, confirmedByUser } = request.body;
  const quote = takeQuote(quoteId);

  if (!quote) {
    response.status(400).json({ error: 'This quote has expired. Please get a new quote.' });
    return;
  }
  if (quote.safetyResult !== 'pass' && confirmedByUser !== true) {
    response.status(400).json({ error: 'Please confirm that you have checked the number with the person.' });
    return;
  }

  try {
    // The wallet pays the partner. In simulated mode this only lowers the demo balance.
    const payment = await sendUsdt('0xDEMO00000000000000000000000000000PARTNER', quote.totalUsdCents);
    const voucher = issueVoucher(quote);

    const order = {
      reference: voucher.reference,
      paymentReference: payment.reference,
      date: new Date().toISOString(),
      type: quote.type,
      countryName: quote.countryName,
      flag: quote.flag,
      providerName: quote.providerName,
      unitName: quote.unitName,
      account: quote.account,
      amountLocal: quote.amountLocal,
      currency: quote.currency,
      totalUsdCents: quote.totalUsdCents,
      token: voucher.token,
      forName: forName(quote),
      simulated: Boolean(payment.simulated)
    };
    saveOrder(order);

    logActivity({ actor: 'Tendai', kind: 'person', title: `Approved ${quote.type === 'airtime' ? 'the airtime' : 'the electricity'} purchase`, detail: 'Nothing is paid until the sender says yes.', tone: 'info' });
    logActivity({
      actor: `WDK wallet (${order.simulated ? 'simulated' : 'testnet'})`,
      kind: 'wallet',
      title: `Paid ${(quote.totalUsdCents / 100).toFixed(2)} USDT to the ${quote.countryName} partner`,
      detail: `Payment reference ${payment.reference}.`,
      tone: 'pass',
      onDevice: false
    });
    logActivity({
      actor: `${quote.providerName} partner (simulated)`,
      kind: 'partner',
      title: quote.type === 'airtime' ? `Airtime loaded: ${quote.amountLocal} ${quote.currency}` : `Token issued: ${quote.amountLocal} ${quote.currency} of electricity`,
      detail: quote.type === 'airtime'
        ? `Sent to the number ending ${maskNumber(quote.account)}. Gogo sees it on her phone straight away.`
        : `${quote.unitName} for the meter ending ${maskNumber(quote.account)}. It appears on Gogo's phone, ready to enter on the meter.`,
      tone: 'pass',
      onDevice: false
    });

    response.json(order);
  } catch (error) {
    response.status(503).json({ error: `${error.message} Nothing has been paid.` });
  }
});

router.get('/essentials/orders', (request, response) => {
  response.json(listOrders());
});

// ---------- Plain-language text written by code (used when the AI is off) ----------

function kycFallbackText(result) {
  if (result === 'pass') {
    return `Your details are complete and valid. You may submit them to ${providerName} for official verification.`;
  }
  if (result === 'review') {
    return 'Your details may be submitted, but please review the points below first.';
  }
  return 'Please correct the points below before submitting your details.';
}

function scamFallbackText(result) {
  if (result === 'pass') {
    return 'No warning signs were found. If anything seems unusual, contact the person before sending.';
  }
  if (result === 'review') {
    return 'Warning signs were found. Please contact the person on a number you already know before sending.';
  }
  return 'This request matches a known scam pattern. Do not send money until you have spoken to the person on a number you already know.';
}

function essentialsFallbackText(result) {
  if (result === 'pass') {
    return 'Everything looks correct. Review the total and approve when you are ready.';
  }
  if (result === 'review') {
    return 'Please check the points below with the person before you pay.';
  }
  return 'Please correct the points below before you continue.';
}

// Who the voucher is for, using the saved accounts (for example "Gogo").
function forName(quote) {
  const saved = getCatalogue().savedAccounts.find((item) => item.account.replace(/^0/, '') === quote.account.replace(/^0/, ''));
  if (!saved) {
    return 'New number';
  }
  return saved.label.replace(/'s (phone|meter)$/, '');
}

// Logs who wrote the explanation: the AI on the device, or the code.
function logExplanation(explained) {
  logActivity({
    actor: explained.aiUsed ? 'Qwen3 (on device)' : 'Code fallback',
    kind: explained.aiUsed ? 'ai' : 'rules',
    title: explained.aiUsed ? 'Wrote the plain-language explanation' : 'Used a code-written explanation',
    detail: explained.aiUsed ? 'The AI explains the result; it does not change it.' : 'The AI was not used for this step, so Thembeka used its own wording.',
    tone: 'info'
  });
}

function resultWord(result) {
  return { pass: 'Low risk', review: 'Review required', stop: 'High risk' }[result] || result;
}

function costSummary(comparison) {
  const best = comparison.best;
  const second = comparison.options[1];
  const differenceCents = best.receivedUsdCents - receivedFor(second);
  return `With ${best.name}, the recipient gets ${formatUsd(best.receivedUsdCents)}. This is ${formatUsd(differenceCents)} more than the next best option (${second.name}). The fee is fixed and disclosed before you send.`;
}

function receivedFor(option) {
  if (option.feeIsFixed) {
    return option.receivedUsdCents;
  }
  return option.receivedUsdCentsMax;
}

function formatUsd(cents) {
  return '$' + (cents / 100).toFixed(2);
}

function stricter(resultOne, resultTwo) {
  const order = ['pass', 'review', 'stop'];
  if (order.indexOf(resultTwo) > order.indexOf(resultOne)) {
    return resultTwo;
  }
  return resultOne;
}

export default router;
