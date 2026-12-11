// stripe-hold.js
//
// Every Stripe call for the $199 homeowner hold, in one file.
//
// WHY ONE FILE: three callers touch this money — book-slot.js places the
// hold, consultation-reminder-sweep.js resolves it, and create-hold-setup.js
// opens the card form. Three files each holding their own idea of what
// "release" means is how a homeowner gets charged twice.
//
// ── THE SHAPE, AND WHY ───────────────────────────────────────
//
// TWO PHASES, deliberately. Card entry and authorization are separate
// events:
//
//   1. SetupIntent at the card form. Saves the card. Nothing appears on
//      the homeowner's statement and no money is reserved.
//   2. PaymentIntent, server-side, AFTER book-slot.js has resolved the
//      slot collision. This is the hold.
//
// book-slot.js reserved that ordering before any of this existed: "the
// $199 authorization fires AFTER this resolution, never before. Charging
// first means the loser of a race holds an authorization against a
// booking they don't have." A client-confirmed PaymentIntent from Stripe
// Elements would exist before the server ever sees the claim, so Elements
// confirms a SETUP, and the hold is placed here once the slot is won.
//
// ── WHY THE CARD IS SAVED ────────────────────────────────────
//
// A manual-capture authorization does NOT last a week on every card.
// Stripe's validity windows (docs: place-a-hold-on-a-payment-method):
//
//   Visa, merchant-initiated      4 days 18 hours
//   Visa, customer-initiated      7 days
//   Mastercard / Amex / Discover  7 days
//
// Our hold is placed off_session, after the homeowner has left the card
// form, so on Visa it can count as merchant-initiated. Stripe classifies
// by cardholder signals, not by the flag alone, so the only honest source
// is the capture_before date Stripe reports on each charge — which is why
// placeHold returns it and book-slot.js stores it on the deal.
//
// The booking band is five business days from acceptance, which reaches
// seven calendar days in the worst case — accept Friday, book the
// following Friday — and adjudication runs ten minutes after the start.
// On Visa, any booking more than ~4.75 days out outlives its own hold.
//
// Tightening the band was the obvious fix and it is wrong: five business
// days is the MINIMUM that reaches every standing availability day from
// every acceptance day. At four, an architect silently loses their own
// weekday roughly three days in seven.
//
// So the card is retained, and used twice over:
//
//   1. RE-AUTHORIZATION (21 Sep 2026). A day before capture_before, the
//      reminder sweep voids the old hold and places a fresh one on the
//      same saved card (reauthorizeHold below). A new authorization is
//      good for another full window, which covers every slot in the
//      band. Stripe offers no way to extend an authorization in place;
//      void-and-replace is the documented pattern.
//   2. OFF-SESSION CHARGE, as the last resort. If a capture still finds
//      the authorization gone, the saved method is charged for the same
//      amount (chargeSavedCard). Same amount, same reason, different
//      call; the homeowner cannot tell the difference.
//
// usage: 'off_session' on the SetupIntent forces the 3DS challenge WHILE
// THE HOMEOWNER IS PRESENT. That is the whole point of doing it at setup:
// a challenge cannot be answered later, and clearing it now also shifts
// chargeback liability.

const { HOLD_AMOUNT_CENTS, CURRENCY } = require('../../../../payment-config.cjs'); // $199 hold. Terms state this figure.

const isLive = (process.env.STRIPE_MODE || '').toLowerCase() === 'live';
const stripe = require('../../../../stripe.cjs');

// Hold states. Mirrors the qpo_hold_status dropdown in HubSpot exactly —
// HubSpot rejects an entire PATCH on an unknown enum value, so a typo here
// fails loudly rather than inventing a fifth state nobody handles.
const HOLD = {
  NONE:        'none',
  AUTHORIZED:  'authorized',
  CAPTURED:    'captured',
  RELEASED:    'released',
  EXPIRED:     'auth-expired',
  OFFSESSION:  'charged-offsession',
  FAILED:      'failed',
};

/**
 * Card form, phase 1. Finds or creates the Customer and opens a
 * SetupIntent against it.
 *
 * Customer is keyed on EMAIL ALONE, not email+zip. The QPO dedup key is
 * email+zip because one person can scope two properties; a saved card
 * belongs to the person, not the property, and making them re-enter it
 * for their second project would be theatre.
 */
async function openCardForm({ email, name, dealId }) {
  if (!email) throw new Error('openCardForm: email required');

  const existing = await stripe.customers.list({ email, limit: 1 });
  const customer = existing.data[0]
    || await stripe.customers.create({ email, name: name || undefined });

  const setupIntent = await stripe.setupIntents.create({
    customer: customer.id,
    // Forces authentication now rather than at charge time. An off-session
    // charge cannot present a challenge, so an unauthenticated card would
    // simply decline later, silently, at the moment it mattered.
    usage: 'off_session',
    payment_method_types: ['card'],
    metadata: { dealId: String(dealId || ''), purpose: 'consultation-hold' },
  });

  return {
    customerId: customer.id,
    clientSecret: setupIntent.client_secret,
    setupIntentId: setupIntent.id,
  };
}

/**
 * Phase 2. Places the actual hold — called by book-slot.js ONLY after the
 * slot collision has resolved in this homeowner's favour.
 *
 * confirm + off_session, because the homeowner has already left the card
 * form by the time the slot is claimed. The SetupIntent handled
 * authentication, so this should not challenge.
 */
async function placeHold({ customerId, paymentMethodId, dealId, homeownerEmail }) {
  if (!customerId || !paymentMethodId) {
    throw new Error('placeHold: customerId and paymentMethodId required');
  }
  try {
    const pi = await stripe.paymentIntents.create({
      amount: HOLD_AMOUNT_CENTS,
      currency: CURRENCY,
      customer: customerId,
      payment_method: paymentMethodId,
      capture_method: 'manual',
      confirm: true,
      off_session: true,
      // Shows on the homeowner's statement. The hold only works as a
      // commitment device if they can see what it is.
      statement_descriptor_suffix: 'CONSULT HOLD',
      description: `Scopify consultation hold — deal ${dealId}`,
      metadata: {
        dealId: String(dealId || ''),
        homeownerEmail: homeownerEmail || '',
        purpose: 'consultation-hold',
      },
      // The charge carries capture_before — the moment this hold dies.
      // Expanded here so the caller can store it without a second call.
      expand: ['latest_charge'],
    });
    return {
      ok: true,
      paymentIntentId: pi.id,
      status: HOLD.AUTHORIZED,
      amount: HOLD_AMOUNT_CENTS,
      captureBefore: captureBeforeOf(pi),   // epoch ms, or null
    };
  } catch (err) {
    // A decline here means the slot was won but the hold failed. The
    // caller must roll the booking back — a claimed slot with no hold is
    // an architect's hour given away for nothing.
    console.error(`placeHold FAILED for deal ${dealId}:`, err.message);
    return { ok: false, status: HOLD.FAILED, error: err.message, declineCode: err.decline_code || null };
  }
}

/**
 * Homeowner No-Show, or Neither Attended. Takes the money.
 *
 * Falls back to an off-session charge when the authorization is gone.
 * Expiry is read from the PaymentIntent's STATUS after a failed capture,
 * not guessed from the error text — Stripe's wording is not a contract,
 * and a regex that stops matching would turn every expired hold into a
 * silent failure.
 */
async function captureHold({ paymentIntentId, customerId, paymentMethodId, dealId }) {
  if (!paymentIntentId) return { ok: false, status: HOLD.FAILED, error: 'no paymentIntentId' };

  try {
    const pi = await stripe.paymentIntents.capture(paymentIntentId);
    return { ok: true, status: HOLD.CAPTURED, paymentIntentId: pi.id, amount: pi.amount_received };
  } catch (err) {
    let current = null;
    try { current = await stripe.paymentIntents.retrieve(paymentIntentId); }
    catch (e) { /* fall through with what the capture error told us */ }

    // Already captured — a retried sweep pass, not a failure.
    if (current && current.status === 'succeeded') {
      return { ok: true, status: HOLD.CAPTURED, paymentIntentId: current.id, amount: current.amount_received, note: 'already captured' };
    }

    if (current && current.status === 'canceled') {
      console.warn(`captureHold: authorization gone on deal ${dealId} (${current.cancellation_reason || 'canceled'}) — charging saved card off-session`);
      return chargeSavedCard({ customerId, paymentMethodId, dealId });
    }

    console.error(`captureHold FAILED for deal ${dealId}:`, err.message);
    return { ok: false, status: HOLD.FAILED, error: err.message };
  }
}

/**
 * The last resort: charge the saved card for the hold amount, with no
 * authorization behind it. Used when a capture finds the authorization
 * gone, and by the sweep when a re-authorization declined before the
 * slot and the homeowner then did not attend.
 *
 * Off-session charges cannot answer a 3DS challenge, so some cards will
 * refuse even after a clean setup. Recorded, not retried — this becomes
 * an email asking them to pay, not a silent loss.
 */
async function chargeSavedCard({ customerId, paymentMethodId, dealId }) {
  if (!customerId || !paymentMethodId) {
    console.error(`chargeSavedCard: no saved card on deal ${dealId}`);
    return { ok: false, status: HOLD.EXPIRED, error: 'no saved card' };
  }
  try {
    const pi = await stripe.paymentIntents.create({
      amount: HOLD_AMOUNT_CENTS,
      currency: CURRENCY,
      customer: customerId,
      payment_method: paymentMethodId,
      confirm: true,
      off_session: true,
      statement_descriptor_suffix: 'CONSULT MISS',
      description: `Scopify missed consultation — deal ${dealId}`,
      metadata: { dealId: String(dealId || ''), purpose: 'consultation-hold-expired-recapture' },
    });
    return { ok: true, status: HOLD.OFFSESSION, paymentIntentId: pi.id, amount: pi.amount_received };
  } catch (err) {
    console.error(`OFF-SESSION CHARGE FAILED for deal ${dealId}:`, err.message);
    return { ok: false, status: HOLD.EXPIRED, error: err.message };
  }
}

/**
 * Both Attended, Architect No-Show, reschedule, or device trouble past
 * its grace. Voids the authorization — funds release immediately rather
 * than on a refund timetable, which is the advantage of never having
 * captured.
 *
 * Treats an already-cancelled intent as success. The sweep runs every
 * five minutes and a release is not worth a retry storm.
 */
async function releaseHold({ paymentIntentId, dealId }) {
  if (!paymentIntentId) return { ok: true, status: HOLD.RELEASED, note: 'nothing to release' };
  try {
    await stripe.paymentIntents.cancel(paymentIntentId);
    return { ok: true, status: HOLD.RELEASED };
  } catch (err) {
    if (/already canceled|already been captured/i.test(err.message || '')) {
      return { ok: true, status: HOLD.RELEASED, note: 'already resolved' };
    }
    console.error(`releaseHold FAILED for deal ${dealId}:`, err.message);
    return { ok: false, status: HOLD.FAILED, error: err.message };
  }
}

/**
 * When a hold dies, in epoch ms. Read from the PaymentIntent's charge,
 * which is the only place Stripe states it — the window depends on card
 * brand AND on how the network classified the authorization, so no
 * constant here could be right for every card.
 */
function captureBeforeOf(pi) {
  const charge = pi && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
  const secs = charge && charge.payment_method_details && charge.payment_method_details.card
    && charge.payment_method_details.card.capture_before;
  return secs ? secs * 1000 : null;
}

/**
 * A hold's current state at Stripe: its status, and when it dies. For
 * holds recorded without capture_before, and as the sweep's check that
 * an 'authorized' hold in HubSpot is still one at Stripe.
 */
async function holdExpiry(paymentIntentId) {
  if (!paymentIntentId) return { status: null, captureBefore: null };
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] });
  return { status: pi.status, captureBefore: captureBeforeOf(pi) };
}

/**
 * Void the old hold, place a fresh one on the same saved card. Called by
 * the sweep a day before capture_before when the slot is still ahead.
 *
 * VOID FIRST, THEN PLACE — never the other way round. Placing first means
 * two pending $199 authorizations on one statement for however long the
 * homeowner's bank takes to drop the voided one, and a homeowner who sees
 * $398 pending disputes both. The old hold is about to die before the
 * slot anyway, so voiding it first gives up nothing the capture could
 * have used.
 *
 * Refuses to touch a hold that has already been captured.
 */
async function reauthorizeHold({ paymentIntentId, customerId, paymentMethodId, dealId, homeownerEmail }) {
  if (paymentIntentId) {
    let old = null;
    try { old = await stripe.paymentIntents.retrieve(paymentIntentId); }
    catch (e) { console.error(`reauthorizeHold: could not read old hold on deal ${dealId}:`, e.message); }

    if (old && old.status === 'succeeded') {
      return { ok: false, status: HOLD.CAPTURED, error: 'hold already captured — not re-authorizing' };
    }
    if (old && old.status === 'requires_capture') {
      const rel = await releaseHold({ paymentIntentId, dealId });
      if (!rel.ok) {
        // Could not void it, so do not stack a second one on top.
        return { ok: false, status: HOLD.AUTHORIZED, error: `could not void old hold: ${rel.error}`, keepOld: true };
      }
    }
  }
  return placeHold({ customerId, paymentMethodId, dealId, homeownerEmail });
}

/**
 * The card a SetupIntent attached, so book-slot.js can place the hold
 * without the browser handing it a payment method id — a client-supplied
 * payment method is a client-supplied instruction about whose card to
 * charge.
 */
async function paymentMethodFromSetup(setupIntentId) {
  if (!setupIntentId) return null;
  // A SetupIntent Stripe cannot find is treated as NO card, never as an
  // error. The case that taught this (21 Sep 2026): a card form opened
  // in test mode, then STRIPE_MODE flipped to live. The deal still held
  // the sandbox seti_ id, the live key 404'd on it, and the exception
  // escaped book-slot AFTER the slot was claimed — a confirmed booking
  // with no hold behind it. Returning null sends book-slot down its
  // "card not saved" path, which rolls the slot back and reopens the
  // card form on whichever account is live now.
  let si;
  try {
    si = await stripe.setupIntents.retrieve(setupIntentId);
  } catch (err) {
    console.error(`paymentMethodFromSetup: could not read ${setupIntentId} (${err.code || err.statusCode || 'error'}): ${err.message}`);
    return null;
  }
  if (si.status !== 'succeeded') return null;
  return { paymentMethodId: si.payment_method, customerId: si.customer };
}

module.exports = {
  openCardForm,
  placeHold,
  captureHold,
  chargeSavedCard,
  reauthorizeHold,
  holdExpiry,
  releaseHold,
  paymentMethodFromSetup,
  HOLD,
  HOLD_AMOUNT_CENTS,
  isLive,
};
