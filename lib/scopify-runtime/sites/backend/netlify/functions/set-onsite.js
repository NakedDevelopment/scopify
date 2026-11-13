// ══════════════════════════════════════════════════════════════
// SET-ONSITE.JS — architect answers the on-site question
// ══════════════════════════════════════════════════════════════
// Called by consult-wrapup.html, which the architect lands on when
// they leave the consultation room.
//
// Authenticated by the same derived party key that gates the room:
// ?k=<qpo_room_name>&p=<architect key>. That key is an HMAC only the
// server can compute, and the HOMEOWNER's key is rejected here — the
// on-site call is the architect's alone.
//
// ── This endpoint never touches the clock ───────────────────
// preparing-draft was already anchored on qpo_discovery_held_at when
// meeting.ended fired. Answering here, or not answering at all, does
// not move that deadline. Silence costs the architect nothing and
// buys them nothing, which is the only arrangement where the answer
// is honest.
//
// The one thing it CAN do is extend the window — but only when 2+
// architects on the same source QPO have flagged an on-site, and
// then for everyone, so bids stay aligned. That aggregation is not
// implemented here; this records one architect's answer.
//
// ── The sequence this sits at the end of ─────────────────────
//   1. Homeowner books the virtual consult   → qpo_slot_start_at
//   2. Same session, homeowner picks an on-site day/time inside the
//      5 business days after the virtual ends
//                                            → qpo_onsite_slot_start_at
//   3. At close of the virtual, the architect says whether the visit
//      is needed. That is this endpoint.
//
// Step 2 is not conditional on step 3 — the date is chosen before
// anyone knows whether it will be used, because the architect can only
// answer once they have had the conversation, and by then the
// architect's calendar could be gone.
//
// ── What this endpoint does with that date ───────────────────
//   yes → the date the homeowner picked stands. It is the visit.
//   no  → the date is ERASED. qpo_onsite_slot_start_at is cleared.
//
// Erasing is not a courtesy, it is required. get-slots.js treats every
// written qpo_onsite_slot_start_at as an occupied instant, which is
// what stops two homeowners picking the same Thursday 9:30. Leave the
// date on a deal after the architect has said no visit is needed and
// that Thursday 9:30 stays blocked for every future homeowner, for a
// visit nobody is going to make. An architect who publishes two site
// visits a week and needs none of them would mortgage a fortnight of
// their own calendar to appointments that do not exist.
//
// ── Erasing is one-way ───────────────────────────────────────
// Flipping no → yes cannot bring the date back: once cleared, another
// homeowner can pick it, and handing out an appointment we no longer
// own is worse than admitting it is gone. The response says
// needsScheduling so the page can state that plainly rather than
// showing a confirmed visit that isn't one.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const Daily = require('./daily-api');
const StageConfig = require('./stage-config');
const { sendNotification } = require('./send-notification');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'POST only' }) };
  }

  const bad = (code, error) => ({
    statusCode: code, headers: corsHeaders,
    body: JSON.stringify({ success: false, error }),
  });

  try {
    const { k, p, onsite } = JSON.parse(event.body || '{}');
    const roomName = String(k || '').trim();
    const key = String(p || '').trim();

    if (!roomName || !key) return bad(400, 'This link is incomplete.');
    if (typeof onsite !== 'boolean') return bad(400, 'An on-site answer is required.');

    const party = Daily.resolveParty(roomName, key);
    if (party !== 'architect') return bad(403, 'This link is not valid.');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    const res = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'qpo_room_name', operator: 'EQ', value: roomName }] }],
      properties: [
        'qpo_onsite_required', 'qpo_discovery_held_at', 'qpo_stage_expires_at',
        'qpo_workflow_stage', 'qpo_homeowner_name', 'qpo_homeowner_zip', 'qpo_archived',
        'qpo_onsite_slot_start_at', 'qpo_homeowner_email', 'qpo_matched_architect',
        'qpo_architect_name', 'qpo_architect_firm',
      ],
      limit: 1,
    });

    if (!res.results || res.results.length === 0) return bad(404, 'This consultation could not be found.');

    const deal = res.results[0];
    const d = deal.properties || {};
    if (d.qpo_archived === 'true') return bad(409, 'This consultation is no longer active.');

    // The date the homeowner picked at booking. Normally present — they
    // are asked for it in the same session as the consult — but absent is
    // not an error: an architect who publishes no site-visit times has
    // nothing for them to pick from.
    const rawPick = d.qpo_onsite_slot_start_at;
    const pickMs = rawPick ? (Number(rawPick) || Date.parse(rawPick)) : NaN;
    const onsiteSlotAt = Number.isFinite(pickMs) && pickMs > 0
      ? new Date(pickMs).toISOString() : null;

    const properties = { qpo_onsite_required: onsite ? 'true' : 'false' };

    // Erase on "no". An empty string is how HubSpot clears a datetime;
    // null and 0 are both rejected outright, and a rejected PATCH takes
    // the whole write with it — qpo_onsite_required included — rather
    // than failing only on the field it disliked.
    //
    // Written unconditionally on "no", not only when a date is present.
    // Clearing an already-empty property is a no-op, and the alternative
    // is a read-then-decide that trusts a search index known to lag.
    if (!onsite) properties.qpo_onsite_slot_start_at = '';

    await hubspotClient.crm.deals.basicApi.update(deal.id, { properties });

    // "yes" with no date on the deal: either the architect publishes no
    // site-visit times so the homeowner was never asked for one, or an
    // earlier "no" already erased it. Either way there is no appointment,
    // and the caller must be told rather than left to infer it from null.
    const needsScheduling = onsite && !onsiteSlotAt;

    // ── Tell the homeowner ──────────────────────────────────
    // Non-blocking, and deliberately AFTER the write. The answer is
    // recorded either way; an email failure must not make the architect
    // think their answer didn't take and click again.
    //
    // The "no" path is the one that matters. We have just erased the date
    // on our side. If nobody says so it stays on the homeowner's calendar
    // and becomes a phantom appointment — someone waiting at home for an
    // architect who was told not to come.
    try {
      const hoEmail = d.qpo_homeowner_email;
      if (hoEmail && onsiteSlotAt) {
        const tz = StageConfig.timeZoneForZip(d.qpo_homeowner_zip);
        const at = new Date(onsiteSlotAt);
        const fmt = (o) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz }, o)).format(at);
        await sendNotification(onsite ? 'onsite-confirmed' : 'onsite-not-needed', hoEmail, {
          firstName: String(d.qpo_homeowner_name || 'there').trim().split(/\s+/)[0] || 'there',
          architectName: d.qpo_architect_name || 'your architect',
          architectFirm: d.qpo_architect_firm || '',
          dateLabel: fmt({ weekday: 'long', month: 'long', day: 'numeric' }),
          timeLabel: fmt({ hour: 'numeric', minute: '2-digit' }),
          timeZone: tz,
          qpoDealId: deal.id,
        });
      }
    } catch (e) {
      // Loud, because a missed "not needed" is a person sitting at home.
      console.error(`set-onsite: homeowner notice FAILED deal ${deal.id} onsite=${onsite}`, e && e.message);
    }

    console.log(
      `On-site answer: deal ${deal.id} → ${onsite}` +
      (onsite
        ? (onsiteSlotAt ? ` (visit stands ${onsiteSlotAt})` : ' (NO DATE ON DEAL — needs scheduling)')
        : (onsiteSlotAt ? ` (erased ${onsiteSlotAt})` : ' (no date to erase)'))
    );

    return {
      statusCode: 200, headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        onsite,
        // The date the homeowner picked at booking:
        //   onsite=true  → this is now the confirmed visit
        //   onsite=false → this is what was just erased, so the page can
        //                  name the date it is telling them to forget
        onsiteSlotAt,
        onsiteErased: !onsite && !!onsiteSlotAt,
        needsScheduling,
        // Returned so the page can tell the architect when the draft
        // is due without a second call. Unchanged by this answer.
        draftDueAt: d.qpo_stage_expires_at
          ? new Date(Number(d.qpo_stage_expires_at) || Date.parse(d.qpo_stage_expires_at)).toISOString()
          : null,
        stage: d.qpo_workflow_stage || null,
      }),
    };
  } catch (err) {
    console.error('set-onsite error:', err && err.message);
    return bad(500, "We couldn't save your answer. You can also set this from your dashboard.");
  }
};
