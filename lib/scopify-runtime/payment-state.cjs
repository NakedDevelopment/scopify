// In-memory deal payment state for the ZZQA sandbox deal.
// Documented states (holdStatus / qpoStatus / consultFeeStatus):
//   authorized / booked / none          — hold authorized, not captured
//   captured / accepted / charged       — architect accepted; hold captured; $399 fee recorded
//   released / declined / none          — QPO declined; hold canceled; nothing captured
//   released / expired / none           — hold expired or the QPO expired; hold canceled
//   refunded / refunded / refunded      — captured hold refunded (fee refunded when it was charged)
// consultationStatus 'ended' is set by the Daily meeting.ended webhook
// and does not by itself capture or release the hold.

const { updateRecord } = require('./sandbox-store.cjs');
const { CONSULT_FEE_CENTS, HOLD_AMOUNT_CENTS, formatMoney } = require('./payment-config.cjs');

const SANDBOX_DEAL_ID = 'zzqa-test-deal';
const MIRROR_DEAL_ID = 'zzqa-deal-home';

const deals = new Map();

function blank(dealId) {
  return {
    dealId,
    holdStatus: 'none',
    qpoStatus: 'open',
    consultFeeStatus: 'none',
    consultationStatus: 'none',
    holdAmountCents: HOLD_AMOUNT_CENTS,
    consultFeeCents: CONSULT_FEE_CENTS,
    paymentIntentId: null,
    consultFeePaymentIntentId: null,
    customerId: null,
    paymentMethodId: null,
    roomName: null,
    applyCount: 0,
    meetingEndedCount: 0,
  };
}

function isSandboxDeal(dealId) {
  return typeof dealId === 'string' && (dealId === SANDBOX_DEAL_ID || dealId.startsWith('zzqa'));
}

function getDeal(dealId) {
  const id = String(dealId || SANDBOX_DEAL_ID);
  if (!deals.has(id)) deals.set(id, blank(id));
  return deals.get(id);
}

function resetPaymentState() {
  deals.clear();
}

function messages(deal) {
  const fee = formatMoney(deal.consultFeeCents || CONSULT_FEE_CENTS);
  if (deal.qpoStatus === 'expired') {
    return {
      homeowner: 'The $199 hold was released because the consultation expired. Nothing was captured.',
      architect: 'Architect side: consultation expired. Hold released.',
    };
  }
  if (deal.qpoStatus === 'declined' || deal.holdStatus === 'released') {
    return {
      homeowner: 'The $199 hold was released. The authorization was canceled and nothing was captured.',
      architect: 'Architect side: consultation declined. Hold released.',
    };
  }
  if (deal.qpoStatus === 'refunded' || deal.holdStatus === 'refunded') {
    return {
      homeowner: 'The captured hold was refunded.',
      architect: 'Architect side: hold refunded.',
    };
  }
  if (deal.qpoStatus === 'accepted' || deal.holdStatus === 'captured') {
    return {
      homeowner: `Hold captured. Consult fee ${fee} recorded.`,
      architect: `Architect side: consultation accepted. Hold captured. Consult fee ${fee} recorded.`,
    };
  }
  if (deal.consultationStatus === 'ended') {
    return {
      homeowner: 'The consultation has ended.',
      architect: 'Architect side: consultation ended.',
    };
  }
  return { homeowner: '', architect: '' };
}

function publicDeal(deal) {
  const view = {
    dealId: deal.dealId,
    holdStatus: deal.holdStatus,
    qpoStatus: deal.qpoStatus,
    consultFeeStatus: deal.consultFeeStatus,
    consultationStatus: deal.consultationStatus,
    holdAmountCents: deal.holdAmountCents,
    consultFeeCents: deal.consultFeeCents,
    holdAmountLabel: formatMoney(deal.holdAmountCents),
    consultFeeLabel: formatMoney(deal.consultFeeCents),
    paymentIntentId: deal.paymentIntentId,
    roomName: deal.roomName,
    applyCount: deal.applyCount,
    meetingEndedCount: deal.meetingEndedCount,
  };
  const text = messages(deal);
  view.homeownerMessage = text.homeowner;
  view.architectMessage = text.architect;
  return view;
}

function mirror(deal) {
  if (deal.dealId !== SANDBOX_DEAL_ID && deal.dealId !== MIRROR_DEAL_ID) return;
  updateRecord('deals', MIRROR_DEAL_ID, {
    qpo_hold_status: deal.holdStatus,
    qpo_payment_state: deal.qpoStatus,
    qpo_consult_fee_status: deal.consultFeeStatus,
    qpo_consultation_status: deal.consultationStatus,
  });
}

function writeDeal(dealId, patch) {
  const deal = getDeal(dealId);
  Object.assign(deal, patch);
  mirror(deal);
  return publicDeal(deal);
}

function findByRoom(roomName) {
  for (const deal of deals.values()) {
    if (deal.roomName && deal.roomName === roomName) return deal;
  }
  return null;
}

module.exports = {
  SANDBOX_DEAL_ID,
  MIRROR_DEAL_ID,
  isSandboxDeal,
  getDeal,
  resetPaymentState,
  publicDeal,
  writeDeal,
  findByRoom,
  messages,
};
