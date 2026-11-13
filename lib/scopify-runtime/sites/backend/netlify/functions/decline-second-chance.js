// decline-second-chance.js
//
// The architect's opt-out from the one rebooking a homeowner no-show
// opens (locked 22 Sep 2026).
//
// ── WHY DEFAULT YES, WITH AN OPT-OUT ──────────────────────────
//
// A homeowner who misses a consultation may book once more with the
// same architect, inside the ordinary 36-business-hour scheduling
// window. That window starts the moment the missed-consultation email
// goes out, so requiring the architect to say YES first would spend the
// homeowner's clock waiting on an inbox — an architect who reads email
// the next afternoon would have eaten half of it.
//
// So it is yes by default and the architect can turn it off here. Most
// will leave it alone: they chose this project once already. The one
// who was genuinely wasted gets a way out that costs the homeowner
// nothing but the option.
//
// Declining ENDS the second chance immediately: get-slots returns no
// times, book-slot refuses a stale tab, and the homeowner's page says
// so plainly rather than showing an empty picker. The outline stays
// theirs and can go to other architects.
//
// Auth matches release-consultation.js and the architect side of
// update-qpo.js: the caller states the architect email and it must
// equal qpo_matched_architect on the deal.
const hubspot = require('../../../../hubspot.cjs');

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
    const claimed = String(body.architectEmail || '').trim().toLowerCase();
    if (!dealId) return bad(400, 'dealId is required');
    if (!claimed) return bad(400, 'architectEmail is required');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
        'qpo_matched_architect', 'qpo_second_chance', 'qpo_second_chance_declined',
        'qpo_slot_start_at', 'qpo_status', 'qpo_archived',
      ]);
    } catch (e) {
      return bad(404, 'Consultation not found');
    }

    const p = deal.properties || {};
    const architectEmail = String(p.qpo_matched_architect || '').trim().toLowerCase();
    if (!architectEmail || claimed !== architectEmail) {
      return bad(403, 'This consultation belongs to another architect.');
    }

    if (p.qpo_second_chance !== 'true') {
      return bad(409, 'There is no rebooking open on this consultation.');
    }
    // Already booked inside the window. The homeowner acted first, and a
    // booking the architect's own calendar accepted is not undone from
    // here — releasing it is what release-consultation.js is for.
    if (p.qpo_slot_start_at) {
      return bad(409, 'The homeowner has already booked. Release the consultation instead if you cannot attend.');
    }
    if (p.qpo_second_chance_declined === 'true') {
      return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, alreadyDeclined: true }) };
    }

    await hubspotClient.crm.deals.basicApi.update(dealId, {
      properties: { qpo_second_chance_declined: 'true' },
    });

    // No email to the homeowner. They are not being refused a service
    // they paid for — they missed a consultation, kept their outline,
    // and every other architect in their market is still open to them.
    // A notice here would read as a rebuke, and the page tells them the
    // moment they look.
    console.log(`SECOND CHANCE declined on deal ${dealId} by ${architectEmail}`);

    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error('decline-second-chance failed:', err && err.message);
    return bad(500, "We couldn't record that. Please try again.");
  }
};
