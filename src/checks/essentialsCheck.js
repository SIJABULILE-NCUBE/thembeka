// src/checks/essentialsCheck.js
// Code rules for buying airtime or electricity. Same idea as the send checks:
// clear rules decide the result, and every reason is written in plain words.
//
//   stop:   the number is not valid, or the amount is outside the limits
//   review: a number Tendai has not used before, or a bigger amount than usual
//   pass:   nothing unusual

export function checkEssentials({ type, country, account, amountLocal, totalUsdCents }, savedAccounts, usualMaxUsdCents) {
  const flags = [];
  const digits = String(account || '').replace(/\D/g, '');

  if (type === 'airtime') {
    // People often type the leading 0 (0771234567), so I accept it and drop it.
    const withoutZero = digits.startsWith('0') ? digits.slice(1) : digits;
    if (withoutZero.length !== country.phoneDigits) {
      flags.push({
        id: 'bad_phone',
        serious: true,
        reason: `This does not look like a valid ${country.name} mobile number (${country.phonePrefix} and ${country.phoneDigits} digits).`
      });
    }
  } else if (digits.length < 11 || digits.length > 13) {
    flags.push({
      id: 'bad_meter',
      serious: true,
      reason: 'A prepaid meter number is usually 11 to 13 digits. Please check the number on the meter.'
    });
  }

  if (!(amountLocal >= country.minAmount && amountLocal <= country.maxAmount)) {
    flags.push({
      id: 'amount_limits',
      serious: true,
      reason: `Please choose an amount between ${country.minAmount} and ${country.maxAmount} ${country.currency}.`
    });
  }

  const isSaved = savedAccounts.some((saved) => normalise(saved.account) === normalise(digits) && saved.type === type);
  if (!isSaved) {
    flags.push({
      id: 'new_account',
      serious: false,
      reason: 'You have not paid for this number before. Please confirm it with the person first.'
    });
  }

  if (totalUsdCents > usualMaxUsdCents) {
    flags.push({
      id: 'large_amount',
      serious: false,
      reason: 'This is a larger amount than usual for airtime or electricity.'
    });
  }

  let result = 'pass';
  if (flags.some((flag) => flag.serious)) {
    result = 'stop';
  } else if (flags.length > 0) {
    result = 'review';
  }

  return { result, flags, reasons: flags.map((flag) => flag.reason) };
}

function normalise(number) {
  const digits = String(number || '').replace(/\D/g, '');
  return digits.startsWith('0') ? digits.slice(1) : digits;
}
