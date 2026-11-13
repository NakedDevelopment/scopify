// not-right-now.js
//
// The homeowner's "Not right now" on the scheduling card (3 Oct 2026).
//
// Before this, a homeowner who decided not to book had two ways out: say
// nothing and let the 36-hour window run (Eric Speck), or reply to a
// notification email (Chris Sarro: "not interested in a virtual consult at
// this time"). Neither is a decision recorded inside Scopify. This makes
// the decision an action on the page, with a reason, at the moment it is
// made.
//
// ── WHAT IT DOES — CLOSES FOR GOOD ──────────────────────────────
// Ruled 3 Oct 2026: closing is final. It ends exactly the way an expired
// scheduling window ends (stage-expiry-sweep.js), so every downstream
// reader already handles it:
//
//   • qpo_trashed_by_architect = 'true'  get-qpos.js hides the deal from
//                                         every architect view
//   • qpo_status LEFT AS IT IS           never flipped to declined or
//                                         archived, same as the expiry wipe
//   • qpo_close_reason = 'homeowner-not-now'
//   • qpo_sched_not_now_at / _reason / _note   the funnel record
//
// No email goes to anyone, matching the expiry wipe: the architect is not
// sent a notice for an outline that never became a consultation, and the
// homeowner sees the result on the page they are standing on.
//
// This outline cannot be sent to the same architect again — send-qpo.js
// refuses a duplicate on qpo_matched_architect. The page says so before
// they confirm.
//
// ── WHAT IT REFUSES ─────────────────────────────────────────────
//   • A booked consultation. Terms: bookings can't be cancelled, only
//     moved. The page never offers the link on a booked card; this is the
//     server's half of that rule.
//   • A deal not in scheduling, or already closed by the window. Already
//     closed by THIS endpoint returns success, so a double tap is harmless.
//
// Auth model matches book-slot.js: the dealId is the capability.

const hubspot = require('../../../../hubspot.cjs');

// Internal values of the qpo_sched_not_now_reason dropdown in HubSpot.
// HubSpot rejects the whole PATCH on an unknown enum value, so the list
// here and the dropdown must match exactly.
const REASONS = new Set(['not-ready', 'in-person', 'hold', 'times', 'other']);

const OPEN_STATUSES = new Set(['purchased', 'scheduling']);

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: '' };
  if (event.httpMethod !== 'POST') return bad(405, 'POST only');

  try {
    const { dealId, reason, note } = JSON.parse(event.body || '{}');
    if (!dealId || !/^\d+$/.test(String(dealId))) return bad(400, 'dealId required');
    if (!REASONS.has(reason)) return bad(400, 'Please choose a reason.');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      deal = await hubspotClient.crm.deals.basicApi.getById(String(dealId), [
        'qpo_status', 'qpo_slot_start_at', 'qpo_trashed_by_architect',
        'qpo_scheduling_expired_at', 'qpo_sched_not_now_at',
      ]);
    } catch (e) {
      return bad(404, 'Consultation not found.');
    }
    const p = deal.properties || {};

    if (p.qpo_sched_not_now_at) {
      return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, alreadyClosed: true }) };
    }
    if (p.qpo_slot_start_at) {
      return bad(409, 'This consultation is already booked. Bookings can be moved, but not cancelled.');
    }
    if (!OPEN_STATUSES.has(p.qpo_status) || p.qpo_trashed_by_architect === 'true' || p.qpo_scheduling_expired_at) {
      return bad(409, 'This consultation is no longer open for scheduling.');
    }

    const props = {
      qpo_trashed_by_architect: 'true',
      qpo_close_reason: 'homeowner-not-now',
      qpo_sched_not_now_at: new Date().toISOString(),
      qpo_sched_not_now_reason: reason,
    };
    const cleanNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (cleanNote) props.qpo_sched_not_now_note = cleanNote;

    await hubspotClient.crm.deals.basicApi.update(String(dealId), { properties: props });

    console.log(`not-right-now: closed deal ${dealId} — ${reason}${cleanNote ? ` (“${cleanNote}”)` : ''}`);
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true }) };

  } catch (err) {
    console.error('not-right-now error:', err.message);
    return bad(500, 'Something went wrong. Please try again.');
  }
};
