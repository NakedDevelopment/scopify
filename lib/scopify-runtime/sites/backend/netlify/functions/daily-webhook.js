// ══════════════════════════════════════════════════════════════
// DAILY-WEBHOOK.JS — the attendance signal
// ══════════════════════════════════════════════════════════════
// This endpoint is why the consultation room exists at all. The
// architect never clicks "held". If an affirmative signal from the
// architect triggered their own charge, silence would be free and
// the ghost architect would be REWARDED by the design. Join events
// come from Daily, so nobody self-reports.
//
// ── Two hard rules from Daily's own docs ────────────────────
// 1. ALWAYS RETURN 200. Three non-200 responses and Daily flips a
//    circuit breaker and stops sending events entirely — the whole
//    attendance model goes dark and nothing tells us. Errors are
//    logged, never surfaced as a status code.
// 2. RESPOND FAST. Daily treats a slow endpoint as a failure. Work
//    here is a getById plus one update; no searches, no loops.
//
// ── Why getById, never search ───────────────────────────────
// user_id carries "<party>:<dealId>", set when the token was minted.
// Fetching by ID is read-after-write consistent; HubSpot's SEARCH
// index is not, and lagged by minutes today. A join event arriving
// seconds after a booking must not miss the deal that was just
// written.
//
// ── Two events, two different jobs ──────────────────────────
// participant.joined  → WHO showed up. Stamps the join times and,
//   once both are in, the outcome. It does NOT start the draft clock.
// meeting.ended       → WHEN the consultation finished. This is what
//   stamps qpo_discovery_held_at and hands the pen to the architect.
//
// The draft clock runs from the END of the consult, not its start.
// Anchoring on the second join would charge the architect's drafting
// window for the hour they spent in the meeting.
//
// ── Absence is not observed here ────────────────────────────
// This endpoint records what DID happen. No-shows are the absence of
// an event, which no webhook can deliver — the T+10 adjudication
// lives in the reminder sweep. That sweep is also the backstop if
// meeting.ended never arrives: both-joined with no held stamp past
// the scheduled end means close it out from the scheduled end.
// Webhooks observe presence; cron observes absence.
// ══════════════════════════════════════════════════════════════

const crypto = require('crypto');
const hubspot = require('../../../../hubspot.cjs');
const StageConfig = require('./stage-config');

const ok = (body) => ({
  statusCode: 200,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || { received: true }),
});

// Daily's documented scheme: HMAC-SHA256 over `${timestamp}.${body}`
// keyed with the base64-DECODED secret, compared base64.
//
// Their example signs JSON.stringify(parsedEvent), not the raw body.
// Those differ whenever key order or whitespace survives transit, so
// both are accepted — rejecting a genuine event over a re-serialised
// space would silently break attendance.
function verifySignature(rawBody, timestamp, signature) {
  const secret = process.env.DAILY_WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: 'no-secret' };
  if (!timestamp || !signature) return { ok: false, reason: 'no-headers' };

  const key = Buffer.from(secret, 'base64');
  const candidates = [rawBody];
  try { candidates.push(JSON.stringify(JSON.parse(rawBody))); } catch (e) { /* not JSON */ }

  for (const c of candidates) {
    const computed = crypto.createHmac('sha256', key).update(`${timestamp}.${c}`).digest('base64');
    const a = Buffer.from(computed, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return { ok: true };
  }
  return { ok: false, reason: 'mismatch' };
}

function headerOf(headers, name) {
  if (!headers) return null;
  const lower = name.toLowerCase();
  for (const k of Object.keys(headers)) if (k.toLowerCase() === lower) return headers[k];
  return null;
}

exports.handler = async (event) => {
  // Live HubSpot attendance stays off unless DAILY_LIVE_ATTENDANCE=enabled,
  // which is not a committed default. The switch is BLOCKED. See
  // docs/cutover/payments-video-live-switch.md. The default handler is
  // HMAC verification, idempotency, and sandbox deal state only.
  if (process.env.DAILY_LIVE_ATTENDANCE !== 'enabled') {
    return require('../../../../daily-webhook.cjs').handleDailyWebhook(event);
  }
  return legacyDailyHandler(event);
};

async function legacyDailyHandler(event) {
  // Daily POSTs {"test":"test"} with no signature when the webhook is
  // created or re-activated, and requires a 200 or it refuses to
  // register the endpoint at all.
  const raw = event.body || '';

  let body;
  try { body = JSON.parse(raw); } catch (e) { return ok({ ignored: 'unparseable' }); }

  if (body && body.test === 'test') {
    console.log('Daily webhook verification ping received');
    return ok({ verified: true });
  }

  const sig = headerOf(event.headers, 'X-Webhook-Signature');
  const ts = headerOf(event.headers, 'X-Webhook-Timestamp');
  const check = verifySignature(raw, ts, sig);

  if (!check.ok) {
    // Strict mode is opt-in so the first live event can be compared
    // against the log before unsigned traffic starts being dropped.
    // Flip DAILY_WEBHOOK_STRICT=true once a real event verifies.
    console.error(`Daily webhook signature ${check.reason}` +
      ` | ts=${ts} | sig=${sig ? String(sig).slice(0, 12) + '…' : 'none'}`);
    if (process.env.DAILY_WEBHOOK_STRICT === 'true') {
      return ok({ ignored: 'bad-signature' });
    }
  }

  const type = body.type || '';
  const p = body.payload || {};

  if (type === 'meeting.ended') return handleMeetingEnded(p);

  if (type !== 'participant.joined') {
    console.log(`Daily event ${type} (room ${p.room || p.room_name || '?'}) — noted, no action`);
    return ok({ ignored: type });
  }

  // user_id was set when the token was minted: "<party>:<dealId>".
  // Without a token there is no user_id, which is exactly why rooms
  // are private — a public room's join event can't say who arrived.
  const userId = String(p.user_id || '');
  const [party, dealId] = userId.split(':');
  if (!dealId || (party !== 'homeowner' && party !== 'architect')) {
    console.error(`Join event with unusable user_id "${userId}" (room ${p.room || '?'})`);
    return ok({ ignored: 'no-party' });
  }

  const joinedAt = p.joined_at ? p.joined_at * 1000 : Date.now();

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    const deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
      'qpo_homeowner_joined_at', 'qpo_architect_joined_at', 'qpo_discovery_held_at',
      'qpo_consult_outcome', 'qpo_homeowner_zip', 'qpo_workflow_stage',
      'qpo_slot_start_at', 'qpo_onsite_required',
    ]);
    const d = deal.properties || {};

    const already = party === 'homeowner' ? d.qpo_homeowner_joined_at : d.qpo_architect_joined_at;
    const props = {};

    // Idempotent: Daily may deliver duplicates, and a participant who
    // drops and rejoins fires again. FIRST arrival is the one that counts.
    if (!already) {
      props[party === 'homeowner' ? 'qpo_homeowner_joined_at' : 'qpo_architect_joined_at'] = joinedAt;
    }

    const homeownerIn = party === 'homeowner' || !!d.qpo_homeowner_joined_at;
    const architectIn = party === 'architect' || !!d.qpo_architect_joined_at;

    // ── Both present: the consultation is happening ─────────
    // Records the OUTCOME only. The draft clock does not start here —
    // it starts when the call ends, in handleMeetingEnded below.
    if (homeownerIn && architectIn && d.qpo_consult_outcome !== 'Both Attended') {
      props.qpo_consult_outcome = 'Both Attended';
    }

    if (Object.keys(props).length === 0) {
      return ok({ noop: true, party, dealId });
    }

    await hubspotClient.crm.deals.basicApi.update(dealId, { properties: props });

    console.log(
      `Join: ${party} on deal ${dealId} (room ${p.room || '?'})` +
      (props.qpo_consult_outcome ? ' → BOTH ATTENDED (clock starts when the call ends)' : '')
    );
    return ok({ recorded: party, dealId, outcome: props.qpo_consult_outcome || null });
  } catch (err) {
    // Swallow deliberately. A 500 here counts toward Daily's circuit
    // breaker, and three of them stop every future event.
    console.error(`daily-webhook failed for deal ${dealId} (${party}):`, err && err.message);
    return ok({ error: 'logged' });
  }
};

// ══════════════════════════════════════════════════════════════
// meeting.ended — the consultation is over, the pen changes hands
// ══════════════════════════════════════════════════════════════
// Fires when the last participant leaves. This is the honest anchor
// for the drafting window: a consult that finishes in 20 minutes
// starts the architect's clock 40 minutes earlier than one that runs
// the full hour, which is the correct behaviour in both directions.
//
// Unlike participant.joined, this payload carries no user_id — only
// the room. So the deal has to be found by search. That's acceptable
// here and nowhere else in this file: an hour has passed since the
// booking wrote the room name, so HubSpot's search index has long
// since caught up.
async function handleMeetingEnded(p) {
  const roomName = p.room || p.room_name || '';
  if (!roomName) return ok({ ignored: 'no-room' });

  // end_ts is Daily's own clock. Preferred over ours — it is the
  // instant the room actually emptied.
  const endedAt = p.end_ts ? p.end_ts * 1000 : Date.now();

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    const res = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'qpo_room_name', operator: 'EQ', value: roomName }] }],
      properties: [
        'qpo_homeowner_joined_at', 'qpo_architect_joined_at', 'qpo_discovery_held_at',
        'qpo_consult_outcome', 'qpo_homeowner_zip', 'qpo_onsite_required',
        'qpo_workflow_stage',
      ],
      limit: 1,
    });

    if (!res.results || res.results.length === 0) {
      console.error(`meeting.ended for unknown room ${roomName}`);
      return ok({ ignored: 'unknown-room' });
    }

    const deal = res.results[0];
    const d = deal.properties || {};

    // Idempotent: Daily may redeliver, and a room can end more than
    // once if everyone leaves and someone rejoins before expiry.
    if (d.qpo_discovery_held_at) {
      return ok({ noop: 'already-held', dealId: deal.id });
    }

    // Only one party present means this was a no-show, not a
    // consultation. The T+10 adjudication in the sweep owns that
    // verdict — closing it out here would overwrite it with the
    // wrong one.
    if (!d.qpo_homeowner_joined_at || !d.qpo_architect_joined_at) {
      console.log(`meeting.ended room ${roomName}: only one party joined — left for no-show adjudication`);
      return ok({ ignored: 'incomplete-attendance', dealId: deal.id });
    }

    const tz = StageConfig.timeZoneForZip(d.qpo_homeowner_zip);
    const hours = StageConfig.clockHoursForStage('preparing-draft', {
      onsiteRequired: d.qpo_onsite_required,
    });

    const props = {
      qpo_discovery_held_at: endedAt,
      qpo_discovery_completed_at: endedAt,
      qpo_locked_at: endedAt,
      qpo_consult_outcome: 'Both Attended',
      qpo_status: 'completed',
      qpo_workflow_stage: 'preparing-draft',
      qpo_stage_expires_at: hours
        ? StageConfig.addBusinessHours(new Date(endedAt), hours, tz).getTime()
        : '',
    };

    await hubspotClient.crm.deals.basicApi.update(deal.id, { properties: props });

    console.log(
      `Consultation ended: deal ${deal.id} (room ${roomName}) → preparing-draft, ` +
      `clock from ${new Date(endedAt).toISOString()}` +
      (hours ? ` (+${hours} business hours)` : ' (no clock)')
    );
    return ok({ closed: true, dealId: deal.id });
  } catch (err) {
    console.error(`meeting.ended failed for room ${roomName}:`, err && err.message);
    return ok({ error: 'logged' });
  }
}
