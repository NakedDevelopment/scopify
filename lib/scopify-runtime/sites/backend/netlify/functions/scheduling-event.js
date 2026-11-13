// scheduling-event.js
//
// Funnel stamps for the homeowner's scheduling step (3 Oct 2026).
// REPORTING ONLY: nothing in the homeowner page, Scopify OS or any sweep
// reads these properties, so nothing here can change what anyone sees or
// what anyone is charged. They exist so Scopify can tell WHERE a homeowner
// stopped between "the architect accepted" and "the consultation is booked"
// — the question that prompted them (Chris Sarro, Eric Speck, Sep 2026)
// could only be answered by inference from Stripe.
//
// The chain, in order (each a deal datetime, written ONCE — the first time):
//
//   qpo_sched_viewed_at          the time picker loaded       (+ qpo_sched_view_count, every load)
//   qpo_sched_more_days_at       "None of these work for me"
//   qpo_sched_slot_picked_at     first click on a time
//   qpo_sched_card_form_at       $199 hold terms + card field shown   ← written by create-hold-setup.js
//   qpo_sched_card_submitted_at  "Save card and continue"
//   qpo_sched_card_failed_at     LATEST card failure (+ qpo_sched_card_fail_reason)
//   qpo_hold_authorized_at       booked — already written by book-slot.js
//
//   qpo_sched_not_now_at         "Not right now" — written by not-right-now.js
//
// ── WHY ONE ENDPOINT WITH A WHITELIST ───────────────────────────
// get-slots.js is read-only by design and book-slot.js refuses without
// writing; neither should grow side effects for the sake of a report.
// The browser calls this instead, fire-and-forget. The step name is
// checked against a fixed list, so a caller can only ever write the
// properties below — never an arbitrary one.
//
// ── WHY IT ONLY RECORDS BEFORE A BOOKING ────────────────────────
// The same picker reopens for a reschedule, and the same card form opens
// to repair a declined card on a booked consultation. Those are not the
// funnel. Stamps are written only while the deal is unbooked, still open,
// and not closed by the homeowner.
//
// Auth model matches book-slot.js: the dealId is the capability.
// The request body arrives as text/plain (the page sends it that way so
// the browser skips the CORS preflight on a fire-and-forget call).
//
// Never returns an error the page acts on. A failed stamp is a gap in a
// report, not a problem for the homeowner.

const hubspot = require('../../../../hubspot.cjs');

// step → the property it writes once. card-failed and viewed are handled
// separately below (latest-wins and a counter respectively).
const ONCE = {
  'viewed':         'qpo_sched_viewed_at',
  'more-days':      'qpo_sched_more_days_at',
  'slot-picked':    'qpo_sched_slot_picked_at',
  'card-submitted': 'qpo_sched_card_submitted_at',
};
const STEPS = new Set(Object.keys(ONCE).concat(['card-failed']));

// Only these consultations are in the scheduling funnel. 'purchased' is
// the legacy pre-'scheduling' value qpo.html still treats as unbooked.
const OPEN_STATUSES = new Set(['purchased', 'scheduling']);

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const ok = (extra) => ({
    statusCode: 200,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: true }, extra || {})),
  });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'POST only' }) };
  }

  let body = {};
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : (event.body || '{}');
    body = JSON.parse(raw);
  } catch (e) {
    return ok({ recorded: false, why: 'unreadable body' });
  }

  const dealId = String(body.dealId || '').trim();
  const step = String(body.step || '').trim();
  if (!/^\d+$/.test(dealId) || !STEPS.has(step)) {
    return ok({ recorded: false, why: 'unknown deal or step' });
  }

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      // Every property enumerated — HubSpot returns only what is asked for,
      // and a missing name reads as empty with no error.
      deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
        'qpo_status', 'qpo_slot_start_at', 'qpo_trashed_by_architect',
        'qpo_sched_not_now_at', 'qpo_sched_view_count',
        'qpo_sched_viewed_at', 'qpo_sched_more_days_at',
        'qpo_sched_slot_picked_at', 'qpo_sched_card_submitted_at',
      ]);
    } catch (e) {
      return ok({ recorded: false, why: 'deal not found' });
    }
    const p = deal.properties || {};

    // Pre-booking funnel only (see header).
    if (!OPEN_STATUSES.has(p.qpo_status)) return ok({ recorded: false, why: 'not scheduling' });
    if (p.qpo_slot_start_at) return ok({ recorded: false, why: 'already booked' });
    if (p.qpo_trashed_by_architect === 'true' || p.qpo_sched_not_now_at) {
      return ok({ recorded: false, why: 'closed' });
    }

    const nowIso = new Date().toISOString();
    const props = {};

    if (step === 'card-failed') {
      // Latest wins: the most recent failure is the one that explains
      // where they stopped. 100 chars is plenty for a Stripe code pair.
      props.qpo_sched_card_failed_at = nowIso;
      props.qpo_sched_card_fail_reason = String(body.reason || 'unknown').slice(0, 100);
    } else {
      const prop = ONCE[step];
      if (!p[prop]) props[prop] = nowIso;
      if (step === 'viewed') {
        props.qpo_sched_view_count = String((parseInt(p.qpo_sched_view_count, 10) || 0) + 1);
      }
    }

    if (Object.keys(props).length === 0) return ok({ recorded: false, why: 'already stamped' });

    await hubspotClient.crm.deals.basicApi.update(dealId, { properties: props });
    return ok({ recorded: true });

  } catch (err) {
    // Most likely cause: a property in the 'Scopify funnel' group was not
    // created in HubSpot, which makes HubSpot reject the whole PATCH.
    console.error(`scheduling-event ${step} on deal ${dealId} failed:`, err.message);
    return ok({ recorded: false, why: 'write failed' });
  }
};
