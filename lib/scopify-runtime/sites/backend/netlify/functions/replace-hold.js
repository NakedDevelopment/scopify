// replace-hold.js
//
// Repairs the $199 hold on a booking that already exists.
//
// The only path that places a hold is book-slot.js, and it places one as
// part of claiming a slot. That leaves one case with nowhere to go: the
// sweep's day-before re-authorization was DECLINED (qpo_hold_status
// 'failed'), so the booking stands, the architect's hour is still
// blocked, and there is no live authorization behind it. Before this
// endpoint the homeowner's only repair was to rebook — giving up their
// time to fix their card.
//
// The homeowner saves a new card through create-hold-setup.js exactly as
// they did the first time (that endpoint refuses only when a hold is
// already AUTHORIZED, which by definition this one is not), and then
// calls here. The slot never moves.
//
// ── WHAT THIS REFUSES ─────────────────────────────────────────
//   • no booking on the deal              — nothing to hold against
//   • the slot has already started        — adjudication owns it now
//   • a hold is already authorized        — never two live holds
//   • archived / declined / cancelled     — dead consultations
//
// Auth model matches book-slot.js and create-hold-setup.js: the dealId
// IS the capability, and no payment identifier is accepted from the
// browser. The setup intent and customer are read off the DEAL, so
// learning someone else's setup id buys nothing.
const hubspot = require('../../../../hubspot.cjs');
const StripeHold = require('./stripe-hold');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  try {
    const body = JSON.parse(event.body || '{}');
    const dealId = String(body.dealId || '').trim();
    if (!dealId) return bad(400, 'dealId is required');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      // Enumerated for the usual reason: HubSpot returns only what is
      // asked for, and an omitted qpo_hold_status reads as undefined —
      // indistinguishable from "no hold" — which would let this place a
      // second live authorization on top of a good one.
      deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
        'qpo_homeowner_email', 'qpo_slot_start_at', 'qpo_slot_end_at',
        'qpo_status', 'qpo_archived', 'qpo_consult_outcome',
        'qpo_hold_status', 'qpo_hold_payment_intent_id',
        'qpo_hold_customer_id', 'qpo_hold_setup_intent_id',
        'qpo_hold_payment_method_id',
      ]);
    } catch (e) {
      return bad(404, 'QPO not found');
    }

    const p = deal.properties || {};

    if (p.qpo_archived === 'true') return bad(409, 'This consultation is no longer active.');
    if (p.qpo_status === 'declined') return bad(409, 'This consultation is no longer active.');
    if (p.qpo_consult_outcome === 'Cancelled') return bad(409, 'This consultation was cancelled.');

    const startMs = Number(p.qpo_slot_start_at) || Date.parse(p.qpo_slot_start_at || '');
    if (!startMs) return bad(409, 'There is no booked time on this consultation.', { needsBooking: true });

    // A slot already underway belongs to the sweep's verdict. Placing an
    // authorization now would be money reserved against a consultation
    // whose outcome is being decided this minute.
    if (startMs <= Date.now()) {
      return bad(409, 'This consultation has already started.');
    }

    if (p.qpo_hold_status === StripeHold.HOLD.AUTHORIZED && p.qpo_hold_payment_intent_id) {
      return bad(409, 'A hold is already in place for this consultation.', {
        holdStatus: p.qpo_hold_status,
      });
    }

    // The card the homeowner just saved. paymentMethodFromSetup returns
    // null on a setup that was never confirmed OR on a stale id from a
    // different Stripe mode (it swallows the 404 rather than throwing),
    // so a null here means "open the card form again", not an outage.
    let card = { customerId: p.qpo_hold_customer_id || '', paymentMethodId: p.qpo_hold_payment_method_id || '' };
    if (p.qpo_hold_setup_intent_id) {
      const fromSetup = await StripeHold.paymentMethodFromSetup(p.qpo_hold_setup_intent_id);
      if (fromSetup && fromSetup.paymentMethodId) {
        card = {
          customerId: fromSetup.customerId || card.customerId,
          paymentMethodId: fromSetup.paymentMethodId,
        };
      }
    }

    if (!card.paymentMethodId || !card.customerId) {
      return bad(409, 'Your card was not saved. Please add it again.',
        { reason: 'card-setup-incomplete', needsCardSetup: true });
    }

    const hold = await StripeHold.placeHold({
      customerId: card.customerId,
      paymentMethodId: card.paymentMethodId,
      dealId,
      homeownerEmail: p.qpo_homeowner_email || '',
    });

    if (!hold.ok) {
      // The booking is NOT touched. A declined repair leaves exactly the
      // state that brought the homeowner here — 'failed', slot intact —
      // so they can try another card without losing their time.
      console.error(`HOLD REPAIR DECLINED on deal ${dealId}: ${hold.error}`);
      return bad(402,
        'That card was declined too. Try a different card.',
        { reason: 'hold-declined', needsCardSetup: true });
    }

    await hubspotClient.crm.deals.basicApi.update(dealId, {
      properties: {
        qpo_hold_payment_intent_id: hold.paymentIntentId,
        qpo_hold_payment_method_id: card.paymentMethodId,
        qpo_hold_customer_id: card.customerId,
        qpo_hold_status: StripeHold.HOLD.AUTHORIZED,
        qpo_hold_amount: String(hold.amount),
        qpo_hold_authorized_at: Date.now(),          // epoch ms — HubSpot datetime
        qpo_hold_capture_before: hold.captureBefore || '',
        // Cleared so a timestamp from the failed cycle cannot make this
        // fresh authorization look already settled.
        qpo_hold_resolved_at: '',
        // The chase ladder is per-failure. Clearing it means a card that
        // declines again later gets chased again rather than silently.
        qpo_card_chase_24h_sent_at: '',
        qpo_card_chase_4h_sent_at: '',
      },
    });

    console.log(`HOLD repaired on deal ${dealId}: ${hold.paymentIntentId} ($${hold.amount / 100})`);

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        holdStatus: StripeHold.HOLD.AUTHORIZED,
        amountCents: hold.amount,
      }),
    };
  } catch (err) {
    console.error('replace-hold failed:', err && err.message);
    return bad(500, "We couldn't place the hold. Please try again.");
  }
};
