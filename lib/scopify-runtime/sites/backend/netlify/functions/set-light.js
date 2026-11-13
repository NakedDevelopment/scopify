// ══════════════════════════════════════════════════════════════
// SET-LIGHT.JS — the homeowner's answer after a consultation (3 Nov 2026)
// ══════════════════════════════════════════════════════════════
// Calculator Backend (pre-alpha-scopify-backend): netlify/functions/.
//
// The homeowner is asked one question when the consultation ends:
//   "Considering your options and your situation, how ready are you to
//    take the next step with [Architect]?"  1–10   (Not ready … Very ready)
//
//   8–10  GREEN   The $399 applies and the draft goes ahead as it always has.
//   4–7   YELLOW  The architect chooses Pursue ($399) or Pass (no charge).
//   1–3   RED     No charge. The architect can still "Pursue anyway".
//
// The architect NEVER sees the number. They see the light and, on yellow
// and red, the reason the homeowner picked. The score is stored for
// Scopify alone.
//
// ── Who may answer ───────────────────────────────────────────
// The room key, not the myScopify session. The homeowner is asked on the
// way out of room.html, which already holds k (qpo_room_name) and p (the
// homeowner's party key, an HMAC on DAILY_API_KEY). The same pair is
// inside the roomUrl get-consultation-status hands qpo.html, so the
// reminder path uses it too. Only the HOMEOWNER key is accepted: an
// architect who opened this endpoint with their own key cannot rate
// themselves green.
//
// ── One answer ───────────────────────────────────────────────
// The first answer stands. A second POST returns the light already on
// file rather than overwriting it: the architect may already be acting
// on it, and a homeowner who could flip red to green after a phone call
// would turn the light into a negotiation.
//
// GET  ?k=&p=                         → state for the modal
// POST { k, p, score, reason, note }  → records the answer
//
// HOMEOWNER_LIGHTS_EPOCH (ISO date, this site's env AND the OS site's)
// switches the whole feature on. Consultations held before it are never
// asked, and bill exactly as before.
// ══════════════════════════════════════════════════════════════

const Daily = require('./daily-api');
const { sendNotification } = require('./send-notification');

const HUBSPOT_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN || process.env.HUBSPOT_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';
const hsHeaders = () => ({ Authorization: `Bearer ${HUBSPOT_TOKEN}`, 'Content-Type': 'application/json' });

// ── LIGHT RULES — MIRRORED ───────────────────────────────────
// Same block in update-qpo.js (both sites), stage-expiry-sweep.js,
// architect-billing.js and billing-plan.js (both sites). Change all.
const HELD = 'Both Attended';
function lightsEpoch() {
  const ms = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
  return Number.isFinite(ms) ? ms : null;
}
function toMs(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  const d = Date.parse(v);
  return Number.isFinite(d) ? d : null;
}
// Does this consultation fall under the lights at all?
function lightsApply(p) {
  const epoch = lightsEpoch();
  if (!epoch) return false;
  const at = toMs(p.qpo_discovery_held_at) || toMs(p.qpo_slot_start_at);
  return !!at && at >= epoch;
}
// 'counts'  — billable, draft may go
// 'pending' — no answer yet, or yellow/red with no architect decision
// 'free'    — the architect passed
function lightVerdict(p) {
  if (!lightsApply(p)) return 'counts';
  const decision = p.qpo_architect_light_decision || '';
  if (decision === 'pass') return 'free';
  if (decision === 'pursue') return 'counts';
  if (p.qpo_homeowner_light === 'green') return 'counts';
  return 'pending';
}
function lightForScore(n) {
  return n >= 8 ? 'green' : n >= 4 ? 'yellow' : 'red';
}
// ── end mirrored block ───────────────────────────────────────

// Reason codes and the exact words the homeowner chose from. The label is
// what the architect is quoted; the code is what the admin tally counts.
// Yellow reasons double as feedback on Scopify: each names something the
// outline could have surfaced before the meeting.
const REASONS = {
  yellow: {
    'scope-cost':  'A clearer picture of our full scope and cost before the consultation',
    'site-zoning': "Knowing our site's limits and zoning rules before the consultation",
    'timeline':    'Knowing how long it takes and how it fits our life before the consultation',
    'other':       'Something else',
  },
  red: {
    'out-of-reach':     'The project is out of reach for us right now',
    'not-fit':          "The architect wasn't the right fit",
    'other':            'Something else',
  },
};
// What the ARCHITECT reads for each reason (3 Nov 2026). The homeowner's
// options are written as feedback on Scopify ("what should we have known
// before?"); quoted to an architect verbatim they read as cryptic. These
// say what the answer means for this project, in the homeowner's voice,
// and each yellow line leaves the door open — yellow is a maybe, and the
// wording should make Pursue worth weighing. The homeowner's own note is
// never appended to these; it is stored separately and shown underneath
// as "In their words". 'other' has no line: the note is the whole answer.
//
// There is deliberately no "we'd like to hear from other architects"
// reason. Comparing architects is the nature of Scopify, and it must
// never be handed to an architect as a reason to pass.
const ARCHITECT_LINES = {
  yellow: {
    'scope-cost':  "The scope and cost we talked through in the consultation are more than we expected. We'd like to keep going if there's a version of the project that works for us.",
    'site-zoning': "We're concerned the zoning information we learned about in the consultation will hinder our project, but understand you may be willing to work with us on that.",
    'timeline':    "The timeline we heard in the consultation is longer than we planned for. We'd like to understand how the work could fit around our family before we commit.",
  },
  red: {
    'out-of-reach': 'After the consultation, the project feels like more than we can take on right now.',
    'not-fit':      "We don't think we're the right fit for each other on this project.",
  },
};
const MAX_NOTE = 600;

const PROPS = [
  'qpo_room_name', 'qpo_matched_architect', 'qpo_homeowner_name', 'qpo_source_deal_id',
  'qpo_archived', 'qpo_status', 'qpo_consult_outcome', 'qpo_workflow_stage',
  'qpo_homeowner_joined_at', 'qpo_architect_joined_at',
  'qpo_discovery_held_at', 'qpo_slot_start_at',
  'qpo_homeowner_light', 'qpo_homeowner_answered_at', 'qpo_architect_light_decision',
];

async function findDeal(roomName) {
  const res = await fetch(`${HS}/deals/search`, {
    method: 'POST',
    headers: hsHeaders(),
    body: JSON.stringify({
      filterGroups: [{ filters: [{ propertyName: 'qpo_room_name', operator: 'EQ', value: roomName }] }],
      properties: PROPS,
      limit: 1,
    }),
  });
  if (!res.ok) throw new Error(`deal search ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const hit = data.results && data.results[0];
  return hit ? { id: String(hit.id), p: hit.properties || {} } : null;
}

async function architectOf(email) {
  const out = { name: '', firm: '' };
  if (!email) return out;
  try {
    const res = await fetch(`${HS}/contacts/search`, {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: String(email).trim().toLowerCase() }] }],
        properties: ['firstname', 'lastname', 'company'],
        limit: 1,
      }),
    });
    const data = await res.json();
    const c = data.results && data.results[0] && data.results[0].properties;
    if (c) {
      out.name = [c.firstname, c.lastname].filter(Boolean).join(' ');
      out.firm = c.company || '';
    }
  } catch (e) {
    console.error('set-light: architect lookup failed:', e.message);
  }
  return out;
}

// The consultation happened. Joined stamps are enough: the homeowner is
// usually asked while the architect is still in the room, before
// daily-webhook has stamped held.
function consultationHappened(p) {
  return p.qpo_consult_outcome === HELD
    || (!!p.qpo_homeowner_joined_at && !!p.qpo_architect_joined_at);
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const reply = (code, body) => ({ statusCode: code, headers, body: JSON.stringify(body) });
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  let input = {};
  if (event.httpMethod === 'GET') input = event.queryStringParameters || {};
  else if (event.httpMethod === 'POST') {
    try { input = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { success: false, error: 'Bad request.' }); }
  } else return reply(405, { success: false, error: 'GET or POST only.' });

  const roomName = String(input.k || '').trim();
  const key = String(input.p || '').trim();
  if (!roomName || !key) return reply(400, { success: false, error: 'This link is incomplete.' });
  if (Daily.resolveParty(roomName, key) !== 'homeowner') {
    return reply(403, { success: false, error: 'This link is not valid.' });
  }

  try {
    const deal = await findDeal(roomName);
    if (!deal) return reply(404, { success: false, error: 'This consultation could not be found.' });
    const p = deal.p;

    const answered = !!p.qpo_homeowner_light;
    const eligible = lightsApply(p)
      && p.qpo_archived !== 'true'
      && p.qpo_status !== 'converted'
      && consultationHappened(p);

    if (event.httpMethod === 'GET') {
      const arch = eligible && !answered ? await architectOf(p.qpo_matched_architect) : { name: '', firm: '' };
      return reply(200, {
        success: true,
        eligible,
        answered,
        light: p.qpo_homeowner_light || null,
        architectName: arch.name,
        architectFirm: arch.firm,
        qpoDealId: p.qpo_source_deal_id || deal.id,
      });
    }

    // ── POST ─────────────────────────────────────────────────
    if (!eligible) {
      return reply(409, { success: false, error: 'This consultation is no longer asking for an answer.' });
    }
    if (answered) {
      return reply(200, { success: true, light: p.qpo_homeowner_light, alreadyAnswered: true });
    }

    const score = Number(input.score);
    if (!Number.isInteger(score) || score < 1 || score > 10) {
      return reply(400, { success: false, error: 'Choose a number from 1 to 10.' });
    }
    const light = lightForScore(score);

    let code = '';
    let label = '';
    const note = String(input.note || '').trim().slice(0, MAX_NOTE);
    if (light !== 'green') {
      code = String(input.reason || '').trim();
      label = REASONS[light][code];
      if (!label) return reply(400, { success: false, error: 'Choose the answer that fits best.' });
      if (code === 'other' && !note) {
        return reply(400, { success: false, error: 'Tell us a little more in the box.' });
      }
    }

    const now = Date.now();
    const props = {
      qpo_homeowner_light: light,
      qpo_homeowner_score: String(score),
      qpo_homeowner_answered_at: now,
      // qpo_homeowner_reason is the ARCHITECT's line (ARCHITECT_LINES),
      // empty for 'other'. The note rides in its own field and shows as
      // "In their words". The code is what the admin count reads, and it
      // maps back to the homeowner's own option wording via REASONS.
      qpo_homeowner_reason: light === 'green' ? '' : ((ARCHITECT_LINES[light] || {})[code] || ''),
      qpo_homeowner_note: light === 'green' ? '' : note,
      qpo_homeowner_reason_code: light === 'green' ? '' : `${light}-${code}`,
    };
    const res = await fetch(`${HS}/deals/${encodeURIComponent(deal.id)}`, {
      method: 'PATCH',
      headers: hsHeaders(),
      body: JSON.stringify({ properties: props }),
    });
    if (!res.ok) {
      console.error(`set-light: PATCH ${deal.id} failed ${res.status}: ${await res.text()}`);
      return reply(500, { success: false, error: "We couldn't save your answer. Please try again." });
    }

    // The architect hears about every light, green included: green is the
    // go-ahead they are waiting on. Best-effort.
    try {
      await sendNotification('architect-light', p.qpo_matched_architect, {
        homeownerName: p.qpo_homeowner_name || '',
        light,
        reason: props.qpo_homeowner_reason,
        note: props.qpo_homeowner_note,
        auto: false,
      });
    } catch (e) {
      console.error('set-light: architect notification failed:', e.message);
    }

    console.log(`set-light: deal ${deal.id} → ${light} (${score}) ${props.qpo_homeowner_reason_code}`);
    return reply(200, { success: true, light });
  } catch (err) {
    console.error('set-light error:', err && err.message);
    return reply(500, { success: false, error: "We couldn't load this consultation. Please try again." });
  }
};

exports.REASONS = REASONS;
exports.ARCHITECT_LINES = ARCHITECT_LINES;
exports.lightForScore = lightForScore;
