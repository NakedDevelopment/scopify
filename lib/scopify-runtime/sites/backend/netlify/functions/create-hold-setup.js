// create-hold-setup.js
//
// Opens the card form. Phase 1 of the $199 consultation hold.
//
// Saves the homeowner's card against a Stripe Customer and hands the
// browser a SetupIntent client secret. NO MONEY MOVES HERE and nothing
// appears on their statement — the hold itself is placed by book-slot.js
// once the slot collision has resolved in their favour.
//
// That split is deliberate and book-slot.js reserved it long before this
// existed: "the $199 authorization fires AFTER this resolution, never
// before. Charging first means the loser of a race holds an authorization
// against a booking they don't have." A PaymentIntent confirmed by Stripe
// Elements would exist before the server ever saw the claim, so Elements
// confirms a SETUP and the authorization happens server-side.
//
// ── WHY NO PAYMENT IDENTIFIER TRAVELS THROUGH THE BROWSER ────
//
// The customer id and setup intent id are written to the DEAL here, and
// book-slot.js reads them from the deal — never from its request body.
// If book-slot accepted a setupIntentId from the client, anyone who
// learned another homeowner's setup id could attach that person's saved
// card to their own booking and have the victim's card authorized. The
// browser gets a client secret, which is scoped to one SetupIntent and
// useless for anything else.
//
// Auth model matches book-slot.js: the dealId IS the capability.
// Homeowners have no password, and the id arrives in an emailed link.
// The homeowner's email is read off the deal, never accepted from the
// caller — it decides which Stripe Customer the card lands on.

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
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'POST only' }) };
  }

  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  try {
    const { dealId } = JSON.parse(event.body || '{}');
    if (!dealId) return bad(400, 'dealId required');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      // Every property enumerated. HubSpot returns ONLY what is asked
      // for, and a missing name comes back undefined with no error — an
      // omitted qpo_hold_status would read as "no hold" and authorize a
      // second card against a booking that already has one.
      deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
        'qpo_homeowner_email', 'qpo_homeowner_name',
        'qpo_hold_status', 'qpo_hold_payment_intent_id',
        'qpo_hold_customer_id', 'qpo_hold_setup_intent_id',
        // Funnel stamp guards (3 Oct 2026) — see the stamp after the write below.
        'qpo_slot_start_at', 'qpo_sched_card_form_at',
      ]);
    } catch (e) {
      return bad(404, 'QPO not found');
    }

    const p = deal.properties || {};

    if (!p.qpo_homeowner_email) {
      // Without an email there is no Customer to attach a card to, and
      // guessing one would silently put this card on somebody else's
      // Stripe record.
      return bad(409, 'This QPO has no homeowner email on file.');
    }

    // An authorized hold already exists. Re-opening the card form would
    // create a second Customer-attached card while the first hold is
    // still live, and the homeowner would see two pending $199 charges.
    // Rescheduling releases the old hold and places a new one against the
    // SAME saved card — it does not come back through here.
    if (p.qpo_hold_status === StripeHold.HOLD.AUTHORIZED && p.qpo_hold_payment_intent_id) {
      return bad(409, 'A hold is already in place for this consultation.', {
        holdStatus: p.qpo_hold_status,
      });
    }

    const setup = await StripeHold.openCardForm({
      email: p.qpo_homeowner_email,
      name: p.qpo_homeowner_name || undefined,
      dealId,
    });

    // Written BEFORE the browser confirms the card. If the homeowner
    // abandons the form these are simply unused — an unconfirmed
    // SetupIntent costs nothing and expires on its own. Writing them
    // afterwards would mean trusting the browser to report back, and a
    // closed tab between confirm and report would leave a saved card
    // this system could never find again.
    await hubspotClient.crm.deals.basicApi.update(dealId, {
      properties: {
        qpo_hold_customer_id: setup.customerId,
        qpo_hold_setup_intent_id: setup.setupIntentId,
        qpo_hold_status: StripeHold.HOLD.NONE,
      },
    });

        // Funnel stamp (3 Oct 2026, reporting only): the moment the $199 hold
    // terms and the card field were put in front of the homeowner. Once,
    // and only before a booking — the same form reopens to repair a
    // declined card on a booked consultation, which is not the funnel.
    // Its own write, after the one above, and never fatal: if the
    // property is missing in HubSpot the whole PATCH is rejected, and a
    // report gap must never cost a homeowner their card form.
    if (!p.qpo_sched_card_form_at && !p.qpo_slot_start_at) {
      try {
        await hubspotClient.crm.deals.basicApi.update(dealId, {
          properties: { qpo_sched_card_form_at: new Date().toISOString() },
        });
      } catch (e) {
        console.error(`create-hold-setup: funnel stamp failed on deal ${dealId}:`, e.message);
      }
    }

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        clientSecret: setup.clientSecret,
        // Sent from the server so the card form's mode always follows
        // STRIPE_MODE. Hardcoding it in qpo.html would let a live card
        // form talk to a test backend after a mode flip — which fails by
        // silently taking no money.
        publishableKey: StripeHold.isLive
          ? process.env.STRIPE_PUBLISHABLE_KEY_LIVE
          : process.env.STRIPE_PUBLISHABLE_KEY_TEST,
        // For the disclosure line above the card field. Read from the
        // same constant that charges it, so the number a homeowner is
        // shown cannot drift from the number taken.
        amountCents: StripeHold.HOLD_AMOUNT_CENTS,
      }),
    };

  } catch (err) {
    console.error('create-hold-setup error:', err);
    return bad(500, 'Could not start card setup. Please try again.');
  }
};
