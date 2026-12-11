// ══════════════════════════════════════════════════════════════
// DAILY-API.JS — Daily.co room + meeting token helper
// ══════════════════════════════════════════════════════════════
// Subdomain: scopify  →  rooms live at https://scopify.daily.co/<name>
//
// Neither party ever sees that URL. Both join through room.html on
// app.scopifyapp.com, which embeds Daily Prebuilt in an iframe. The
// daily.co URL appears only in API calls and webhook payloads.
//
// ── Why rooms are PRIVATE with per-party tokens ──────────────
// A public room's join webhook can't say WHO joined. The entire
// attendance model — qpo_consult_outcome, the no-show branches, and
// the money that will hang off them — depends on telling the
// homeowner apart from the architect. A meeting token carries
// user_name and user_id, so the webhook is unambiguous.
//
// ── Why nbf and exp are set on the ROOM, not just the token ──
// They make Daily itself refuse an early or late join. Our own
// gates in get-room.js are the first line; these are the backstop
// for a leaked or bookmarked URL.
// ══════════════════════════════════════════════════════════════

const crypto = require('crypto');
const { inspectVideoEnv, dailyAllowlist } = require('../../../../service-modes.cjs');
const { hostBlocked } = require('../../../../blocked-hosts.cjs');

const DAILY_API = 'https://api.daily.co/v1';
const DAILY_SUBDOMAIN = process.env.DAILY_SUBDOMAIN || 'scopify';
const fakeRooms = new Map();

// The room opens 15 minutes early — the same threshold the join pill
// uses on the QPO page. Keep these in step or a homeowner will see a
// live "Join Meeting" button that Daily then refuses.
const OPEN_EARLY_MINUTES = 15;

// Grace past the scheduled end before Daily ejects. The consult is
// 60 minutes and the arc doesn't care about duration — only that it
// happened — so cutting two people off mid-sentence buys nothing.
const CLOSE_GRACE_MINUTES = 10;

function authHeaders() {
  const key = process.env.DAILY_API_KEY;
  if (!key) throw new Error('DAILY_API_KEY is not set');
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
}

async function dailyFetch(path, options) {
  const res = await fetch(`${DAILY_API}${path}`, Object.assign({ headers: authHeaders() }, options));
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; } catch (e) { body = { raw: text }; }
  if (!res.ok) {
    const err = new Error(body.info || body.error || `Daily API ${res.status}`);
    err.statusCode = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

// Unguessable. The room name is also the key in the room.html URL,
// so it must not be derivable from a deal ID — deal IDs are close
// enough to sequential to enumerate, and the identity card sits
// behind this URL.
function generateRoomName() {
  return 'qpo-' + crypto.randomBytes(12).toString('hex');
}

const toUnix = (d) => Math.floor(new Date(d).getTime() / 1000);

function windowFor(startAt, endAt) {
  return {
    nbf: toUnix(startAt) - OPEN_EARLY_MINUTES * 60,
    exp: toUnix(endAt) + CLOSE_GRACE_MINUTES * 60,
  };
}

function rememberRoom(name, startAt, endAt) {
  const w = windowFor(startAt, endAt);
  const room = { name, nbf: w.nbf, exp: w.exp, status: 'open' };
  fakeRooms.set(name, room);
  return room;
}

function roomRecord(name) {
  return fakeRooms.get(name) || null;
}

function resetFakeRooms() {
  fakeRooms.clear();
}

function placeholderRoom(name, startAt, endAt) {
  const tracked = rememberRoom(name, startAt, endAt);
  return {
    name,
    url: `/consultation-room.html?room=${encodeURIComponent(name)}`,
    mode: 'fake',
    sandbox: true,
    nbf: tracked.nbf,
    exp: tracked.exp,
  };
}

async function finishRoom(name) {
  const video = inspectVideoEnv();
  if (video.mode !== 'fake') {
    await deleteRoom(name);
  }
  const room = fakeRooms.get(name);
  if (room) room.status = 'expired';
  return { name, status: 'expired', mode: video.mode };
}

async function createRoom(startAt, endAt) {
  const name = generateRoomName();
  // No Daily key, or an empty domain allowlist: the sandbox still opens
  // a room on our own origin, labeled fake, with the same expiry window.
  if (inspectVideoEnv().mode === 'fake') {
    return placeholderRoom(name, startAt, endAt);
  }
  const w = windowFor(startAt, endAt);
  const roomHost = `${DAILY_SUBDOMAIN}.daily.co`.toLowerCase();
  if (hostBlocked(roomHost) || !dailyAllowlist().includes(roomHost)) {
    const error = new Error('Daily room host is not on the allowlist.');
    error.code = 'DAILY_HOST_REFUSED';
    throw error;
  }

  const room = await dailyFetch('/rooms', {
    method: 'POST',
    body: JSON.stringify({
      name,
      privacy: 'private',
      properties: {
        nbf: w.nbf,
        exp: w.exp,
        // Eject everyone when the room expires rather than leaving a
        // stale room joinable forever.
        eject_at_room_exp: true,
        // Camera/mic check before entering. Worth the extra click:
        // the most common way a consultation fails is someone
        // discovering their mic is broken while the other waits.
        enable_prejoin_ui: true,
        enable_chat: true,
        enable_screenshare: true,
        enable_knocking: false,
        // No recording in V1 — locked.
        enable_recording: false,
      },
    }),
  });

  const createdName = room.name || name;
  const tracked = rememberRoom(createdName, startAt, endAt);
  const url = room.url || `https://${DAILY_SUBDOMAIN}.daily.co/${createdName}`;
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { host = ''; }
  if (hostBlocked(host) || !dailyAllowlist().includes(host)) {
    const error = new Error('Daily room host is not on the allowlist.');
    error.code = 'DAILY_HOST_REFUSED';
    throw error;
  }
  return {
    name: createdName,
    url,
    mode: 'test',
    nbf: tracked.nbf,
    exp: tracked.exp,
  };
}

// Reschedule moves the window on the EXISTING room rather than making
// a new one, so a join link already sitting in someone's inbox keeps
// working instead of silently pointing at a dead room.
async function updateRoomWindow(name, startAt, endAt) {
  const w = windowFor(startAt, endAt);
  await dailyFetch(`/rooms/${encodeURIComponent(name)}`, {
    method: 'POST',
    body: JSON.stringify({ properties: { nbf: w.nbf, exp: w.exp } }),
  });
}

async function deleteRoom(name) {
  try {
    await dailyFetch(`/rooms/${encodeURIComponent(name)}`, { method: 'DELETE' });
  } catch (e) {
    // A room that's already gone is the desired end state.
    if (e.statusCode !== 404) throw e;
  }
}

// user_id is what the join webhook reports back, so it has to carry
// the party. Format: "<party>:<dealId>" — parseable on the way back.
async function createMeetingToken(roomName, party, displayName, dealId, startAt, endAt) {
  const w = windowFor(startAt, endAt);
  const body = await dailyFetch('/meeting-tokens', {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        room_name: roomName,
        user_name: displayName,
        user_id: `${party}:${dealId}`,
        // Neither party owns the room. An owner could eject the other,
        // and there is no host here — two people meet as equals.
        is_owner: false,
        nbf: w.nbf,
        exp: w.exp,
      },
    }),
  });
  return body.token;
}

// ── Party keys ──────────────────────────────────────────────
// Each party gets a distinct room.html link. The suffix is derived,
// not stored, so no extra HubSpot properties are needed and the two
// links can't be swapped: presenting the homeowner's key gets you the
// homeowner's view, and the architect's address disclosure is not in
// that payload at all.
//
// DAILY_API_KEY doubles as the HMAC secret. It never leaves the
// server and rotating it invalidates outstanding links, which for a
// 5-business-day booking horizon is an acceptable blast radius.
function partyKey(roomName, party) {
  return crypto
    .createHmac('sha256', process.env.DAILY_API_KEY || '')
    .update(`${roomName}:${party}`)
    .digest('hex')
    .slice(0, 16);
}

// Constant-time compare. These keys gate an identity disclosure.
function resolveParty(roomName, key) {
  const given = Buffer.from(String(key || ''), 'utf8');
  for (const party of ['homeowner', 'architect']) {
    const expected = Buffer.from(partyKey(roomName, party), 'utf8');
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return party;
  }
  return null;
}

function roomLink(roomName, party) {
  const base = process.env.SITE_URL || 'https://app.scopifyapp.com';
  return `${base}/room.html?k=${encodeURIComponent(roomName)}&p=${partyKey(roomName, party)}`;
}

module.exports = {
  OPEN_EARLY_MINUTES,
  CLOSE_GRACE_MINUTES,
  createRoom,
  updateRoomWindow,
  deleteRoom,
  finishRoom,
  roomRecord,
  resetFakeRooms,
  createMeetingToken,
  partyKey,
  resolveParty,
  roomLink,
};
