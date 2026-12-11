// Test-mode and sandbox-fake lifecycle for the $199 hold and the $399
// consultation fee. Amounts come from payment-config.cjs. Live mode and
// live keys are refused by the shared Stripe client before any call.

const { inspectStripeEnv } = require('./service-modes.cjs');
const { getDeal, writeDeal, publicDeal } = require('./payment-state.cjs');
const { CONSULT_FEE_CENTS, HOLD_AMOUNT_CENTS } = require('./payment-config.cjs');

function refusal(decision) {
  const error = new Error(decision.error);
  error.code = decision.code;
  return error;
}

function assertTestMode() {
  const decision = inspectStripeEnv();
  if (!decision.ok) throw refusal(decision);
  return decision;
}

async function captureOnAccept(dealId) {
  assertTestMode();
  const current = getDeal(dealId);
  if (current.holdStatus !== 'authorized' || !current.paymentIntentId) {
    return { ok: false, code: 'HOLD_NOT_AUTHORIZED', deal: publicDeal(current) };
  }
  const stripe = require('./stripe.cjs');
  const captured = await stripe.paymentIntents.capture(current.paymentIntentId);
  let feeId = current.consultFeePaymentIntentId;
  if (current.customerId && current.paymentMethodId) {
    const fee = await stripe.paymentIntents.create({
      amount: CONSULT_FEE_CENTS,
      currency: 'usd',
      customer: current.customerId,
      payment_method: current.paymentMethodId,
      confirm: true,
      off_session: true,
      description: `Scopify consultation fee — deal ${dealId}`,
      metadata: {
        dealId: String(dealId),
        purpose: 'consultation-fee',
      },
    });
    feeId = fee.id;
  }
  const deal = writeDeal(dealId, {
    holdStatus: 'captured',
    qpoStatus: 'accepted',
    consultFeeStatus: 'charged',
    consultFeeCents: CONSULT_FEE_CENTS,
    consultFeePaymentIntentId: feeId,
    holdAmountCents: captured.amount_received || captured.amount || HOLD_AMOUNT_CENTS,
    applyCount: current.applyCount + 1,
  });
  return { ok: true, deal, stripeStatus: captured.status };
}

async function releaseHold(dealId, resolution) {
  assertTestMode();
  const current = getDeal(dealId);
  if (current.holdStatus !== 'authorized' || !current.paymentIntentId) {
    return { ok: false, code: 'HOLD_NOT_AUTHORIZED', deal: publicDeal(current) };
  }
  const stripe = require('./stripe.cjs');
  await stripe.paymentIntents.cancel(current.paymentIntentId);
  const qpoStatus = resolution === 'expired' ? 'expired' : 'declined';
  if (current.roomName) {
    try {
      const Daily = require('./sites/backend/netlify/functions/daily-api');
      await Daily.finishRoom(current.roomName);
    } catch (error) {
      console.error(`releaseHold room finish failed: ${error && error.message ? error.message : 'error'}`);
    }
  }
  const deal = writeDeal(dealId, {
    holdStatus: 'released',
    qpoStatus,
    applyCount: current.applyCount + 1,
  });
  return { ok: true, deal };
}

async function refundCaptured(dealId) {
  assertTestMode();
  const current = getDeal(dealId);
  if (current.holdStatus !== 'captured' || !current.paymentIntentId) {
    return { ok: false, code: 'HOLD_NOT_CAPTURED', deal: publicDeal(current) };
  }
  const stripe = require('./stripe.cjs');
  await stripe.refunds.create({ payment_intent: current.paymentIntentId });
  if (current.consultFeePaymentIntentId) {
    await stripe.refunds.create({ payment_intent: current.consultFeePaymentIntentId });
  }
  const deal = writeDeal(dealId, {
    holdStatus: 'refunded',
    qpoStatus: 'refunded',
    consultFeeStatus: current.consultFeeStatus === 'charged' ? 'refunded' : current.consultFeeStatus,
    applyCount: current.applyCount + 1,
  });
  return { ok: true, deal };
}

module.exports = {
  captureOnAccept,
  releaseHold,
  refundCaptured,
};
