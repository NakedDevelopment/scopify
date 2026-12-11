// Single source for the consultation hold and the consultation fee.
// Do not change these figures here. The $199 hold is the homeowner
// authorization (Terms, the hold). The $399 fee is the consultation
// fee recorded when an architect accepts. Live charging of either
// amount is blocked; see docs/cutover/payments-video-live-switch.md.

const HOLD_AMOUNT_CENTS = 19900;
const CONSULT_FEE_CENTS = 39900;
const CURRENCY = 'usd';

function formatMoney(cents) {
  const amount = Number(cents);
  if (!Number.isFinite(amount)) return '$0.00';
  return `$${(amount / 100).toFixed(2)}`;
}

module.exports = {
  HOLD_AMOUNT_CENTS,
  CONSULT_FEE_CENTS,
  CURRENCY,
  formatMoney,
};
