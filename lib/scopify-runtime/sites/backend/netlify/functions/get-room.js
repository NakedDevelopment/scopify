// ══════════════════════════════════════════════════════════════
// GET-ROOM.JS — Consultation room access + identity disclosure
// ══════════════════════════════════════════════════════════════
// Called by room.html with ?k=<qpo_room_name>&p=<party key>.
//
// ── The identity gate is HERE, not in the page ───────────────
// Full name and street address are revealed IN the consultation,
// not before. That means the fields must be absent from the payload
// until the meeting starts — rendering them into the HTML and
// hiding them with CSS is theatre, and view-source defeats it.
//
// Three separate gates, each doing a different job:
//   1. party key       — who is asking (HMAC, constant-time compare)
//   2. join window     — may they enter at all (T-15 → end + grace)
//   3. identity window — may they see the other's details (T-0 → end)
//
// Gate 3 is strictly tighter than gate 2. A homeowner who arrives 15
// minutes early gets a room and a countdown, not an address.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const Daily = require('./daily-api');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  const q = event.queryStringParameters || {};
  const roomName = (q.k || '').trim();
  const key = (q.p || '').trim();
  // room.html polls this endpoint every 20s for the presence line.
  // Minting a throwaway Daily token on each poll would burn API
  // quota for a string nobody joins with.
  const presenceOnly = q.presence === '1';

  if (!roomName || !key) return bad(400, 'This link is incomplete.');

  // Resolve the party BEFORE touching HubSpot. A bad key should cost
  // a hash, not a CRM search.
  const party = Daily.resolveParty(roomName, key);
  if (!party) return bad(403, 'This link is not valid.');

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    const res = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'qpo_room_name', operator: 'EQ', value: roomName }] }],
      properties: [
        'qpo_room_name', 'qpo_room_url', 'qpo_slot_start_at', 'qpo_slot_end_at',
        'qpo_homeowner_name', 'qpo_homeowner_address', 'homeowner_city',
        'qpo_homeowner_zip', 'qpo_matched_architect', 'qpo_status', 'qpo_archived',
        'qpo_consult_outcome', 'qpo_homeowner_joined_at', 'qpo_architect_joined_at',
        'qpo_homeowner_arrived_at', 'qpo_architect_arrived_at',
        'qpo_discovery_held_at',
        'qpo_source_deal_id',
        'qpo_hold_status',
      ],
      limit: 1,
    });

    if (!res.results || res.results.length === 0) return bad(404, 'This consultation could not be found.');

    const deal = res.results[0];
    const p = deal.properties;

    if (p.qpo_archived === 'true') return bad(409, 'This consultation is no longer active.');
    if (p.qpo_consult_outcome === 'Cancelled') return bad(409, 'This consultation was cancelled.');
    if (!p.qpo_slot_start_at) return bad(409, 'This consultation has no scheduled time.');

    // ── The hold is the key to the room (22 Sep 2026) ──────────
    // 'failed' means the re-authorization a day before the slot was
    // DECLINED and never repaired: the booking stands, the card on file
    // no longer holds anything, and the architect is about to clear an
    // hour with nothing behind it. The homeowner is refused until they
    // update the card from their QPO page (replace-hold.js), which
    // returns the status to 'authorized'.
    //
    // ONLY 'failed', and only for the homeowner. A booking from before
    // holds existed carries no status at all and must keep working, and
    // the architect is never punished for the other side's card.
    if (party === 'homeowner' && p.qpo_hold_status === 'failed') {
      return bad(402,
        'Your card was declined, so the $199 hold for this consultation is not in place. ' +
        'Update your card from your QPO page to open the room.');
    }

    const startMs = Number(p.qpo_slot_start_at) || Date.parse(p.qpo_slot_start_at);
    const endMs = p.qpo_slot_end_at
      ? (Number(p.qpo_slot_end_at) || Date.parse(p.qpo_slot_end_at))
      : startMs + 60 * 60 * 1000;
    const now = Date.now();

    const opensAt = startMs - Daily.OPEN_EARLY_MINUTES * 60 * 1000;
    const closesAt = endMs + Daily.CLOSE_GRACE_MINUTES * 60 * 1000;

    // ── Architect profile ───────────────────────────────────
    const archEmail = (p.qpo_matched_architect || '').toLowerCase().trim();
    let architect = { name: archEmail, firm: '' };
    if (archEmail) {
      const c = await hubspotClient.crm.contacts.searchApi.doSearch({
        filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: archEmail }] }],
        properties: ['firstname', 'lastname', 'company'],
        limit: 1,
      });
      if (c.results && c.results.length) {
        const cp = c.results[0].properties;
        architect = {
          name: [cp.firstname, cp.lastname].filter(Boolean).join(' ') || archEmail,
          firm: cp.company || '',
        };
      }
    }

    const homeownerFull = p.qpo_homeowner_name || 'Homeowner';
    const firstName = homeownerFull.split(' ')[0];
    const lastInitial = (homeownerFull.split(' ')[1] || '').charAt(0);
    const maskedHomeowner = lastInitial ? `${firstName} ${lastInitial}.` : firstName;

    const base = {
      success: true,
      party,
      startAt: new Date(startMs).toISOString(),
      endAt: new Date(endMs).toISOString(),
      opensAt: new Date(opensAt).toISOString(),
      architect,
      // Always masked in the base payload. The unmasked value is
      // added below only when the meeting is actually underway.
      homeownerName: maskedHomeowner,
      town: p.qpo_homeowner_zip || '',
      qpoDealId: p.qpo_source_deal_id || deal.id,

      // ── Attendance facts, present in EVERY state ────────────
      // consult-wrapup.html loads on the way OUT of the room and has
      // been asserting that the consultation was recorded without ever
      // checking. These are what it needs to tell the truth.
      //
      // They live in `base`, not in the open-state payload, because an
      // architect who lands here after the close grace has expired
      // still deserves an accurate page.
      //
      // Booleans and a verdict only — nothing nameable, so this adds
      // no identity surface.
      consultOutcome: p.qpo_consult_outcome || '',
      heldAt: p.qpo_discovery_held_at || null,
      homeownerJoined: !!p.qpo_homeowner_joined_at,
      architectJoined: !!p.qpo_architect_joined_at,
      homeownerArrived: !!p.qpo_homeowner_arrived_at,
      architectArrived: !!p.qpo_architect_arrived_at,
      // Homeowner lights (3 Nov 2026): consult-wrapup.html tells the
      // architect a light is coming. A boolean, nothing nameable.
      lightsOn: (function () {
        const epoch = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
        return Number.isFinite(epoch) && startMs >= epoch;
      })(),
    };

    // ── Gate 2: may they enter? ─────────────────────────────
    if (now < opensAt) {
      return {
        statusCode: 200, headers: corsHeaders,
        body: JSON.stringify(Object.assign({}, base, { state: 'early', roomUrl: null, token: null })),
      };
    }
    if (now > closesAt) {
      return {
        statusCode: 200, headers: corsHeaders,
        body: JSON.stringify(Object.assign({}, base, { state: 'ended', roomUrl: null, token: null })),
      };
    }

    // ── Mint a token ────────────────────────────────────────
    // The display name is what the OTHER party sees in the call tray.
    // Before the start instant the homeowner is still masked there
    // too — Daily's own UI must not leak what the card withholds.
    const identityOpen = now >= startMs;
    const displayName = party === 'architect'
      ? (architect.firm || architect.name)
      : (identityOpen ? homeownerFull : maskedHomeowner);

    let token = null;
    if (!presenceOnly) {
      try {
        token = await Daily.createMeetingToken(
          p.qpo_room_name, party, displayName, deal.id,
          new Date(startMs), new Date(endMs)
        );
      } catch (e) {
        console.error(`Token mint failed for room ${roomName}:`, e.message, e.body || '');
        return bad(502, "We couldn't open the meeting room. Please refresh in a moment.");
      }
    }

    // ── Arrival ─────────────────────────────────────────────
    // Reaching this line means the party key checked out, the deal
    // is live, and we are inside the join window — so the next
    // thing this person sees is Daily's prejoin screen. That is the
    // earnest-attempt signal. Whether they then beat their own
    // microphone is a different question, and not one a no-show
    // verdict has any business answering.
    //
    // Best-effort: a failed stamp must never cost someone a room.
    const arrivedProp = party === 'homeowner' ? 'qpo_homeowner_arrived_at' : 'qpo_architect_arrived_at';
    if (!p[arrivedProp]) {
      try {
        await hubspotClient.crm.deals.basicApi.update(deal.id, {
          properties: { [arrivedProp]: Date.now() },
        });
      } catch (e) {
        console.error(`Arrival stamp failed for deal ${deal.id} (${party}):`, e && e.message);
      }
    }

    // What the OTHER side is doing. Drives the presence line in
    // room.html: someone sitting in an empty room otherwise cannot
    // tell "fighting a permission dialog" from "not coming."
    const otherArrived = party === 'architect' ? p.qpo_homeowner_arrived_at : p.qpo_architect_arrived_at;
    const otherJoined = party === 'architect' ? p.qpo_homeowner_joined_at : p.qpo_architect_joined_at;

    const payload = Object.assign({}, base, {
      state: 'open',
      roomUrl: p.qpo_room_url,
      token,
      identityRevealed: identityOpen,
      other: { arrived: !!otherArrived, joined: !!otherJoined },
    });

    // ── Gate 3: identity ────────────────────────────────────
    // Both parties see the other's full name. The architect also
    // sees the street address — name and address move together,
    // since public records turn either into the other.
    if (identityOpen) {
      payload.homeownerName = homeownerFull;
      if (party === 'architect') {
        payload.address = [
          p.qpo_homeowner_address,
          [p.homeowner_city, p.qpo_homeowner_zip].filter(Boolean).join(' '),
        ].filter(Boolean).join(', ');
      }
    }

    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify(payload) };
  } catch (err) {
    console.error('get-room error:', err && err.message);
    return bad(500, "We couldn't load this consultation. Please try again.");
  }
};