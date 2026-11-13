// ══════════════════════════════════════════════════════════════
// GET-SLOTS.JS — Live consultation availability for one architect
// ══════════════════════════════════════════════════════════════
// READ-ONLY. Writes nothing, charges nothing, holds nothing.
//
// Availability is COMPUTED, never materialised. The architect's
// scopify_day × scopify_slot_times cross-product is generated on
// every call and reduced by the deals already holding a slot. There
// are no slot records to create, garbage-collect, or reconcile when
// an architect changes their day.
//
// ── The band ─────────────────────────────────────────────────
// Near edge: now + 24 CALENDAR hours. Replaces the former 18-hour
//   cutoff (Aug 3 2026) and is now the only calendar-hour clock in
//   the system; everything else accrues Mon–Fri. Applied PER SLOT,
//   not per day — but because the slot span (12:30–4:30) is narrower
//   than the buffer, it usually lands on whole days anyway. Booking
//   Wed 10am keeps all of Thursday; booking Wed 6:30pm loses all of it.
//
// Far edge: the 5th business day at or after the day AFTER the
//   architect accepted, end of day. FROZEN AT ACCEPTANCE — it does
//   not slide with the homeowner. The list shrinks the longer they
//   wait, which is the intended pressure, and it gives the arc a
//   hard ceiling of five business days from acceptance rather than
//   36 hours of dawdle plus five.
//
// Counted from the day after, so acceptance on Friday yields Mon–Fri
// and acceptance on Monday yields Tue–Mon. Either way the window
// always contains at least one of every weekday, which is what keeps
// a Friday-only architect reachable from any acceptance day.
//
// The two clocks measure different things and must not be conflated:
// the homeowner has 36 BUSINESS hours to pick a time (the
// scheduling-discovery stage clock), while the horizon is how far
// FORWARD the list reaches. The horizon is not a deadline. Once they
// book, scheduling-discovery ends and nothing accrues until the
// consultation itself — scheduled-discovery has no clock at all.
//
// ── Two calendars: mode=virtual (default) and mode=onsite ────
// The architect publishes a SECOND grid — scopify_onsite_day ×
// scopify_onsite_slot_times — for site visits. It is a separate
// calendar, not a variant of the one above, and it differs in three
// ways that all follow from a site visit being a physical trip:
//
//   Times.  9:30-10:30 and 4:30-5:30 only. Most homeowners cannot host
//     a walkthrough mid-workday, so visits sit at the ends of it. 9:30
//     is the only AM start anywhere in the system.
//
//   Anchor. The band hangs off the END OF THE CONSULT, not acceptance.
//     A site visit is meaningless before the conversation that decides
//     it is needed, so nothing earlier can be offered. Far edge is five
//     business days past it — ONSITE_ADDITIONAL_HOURS expressed in days,
//     the same 120 that extends preparing-draft, so the visit window and
//     the clock it feeds cannot drift apart.
//
//   Days.   Wed/Thu/Fri only — the standing days, no overflow pass
//     beneath. Overflow throttles a busy virtual calendar by withholding
//     Tuesday; a site-visit grid has nothing to throttle, so Tuesday is
//     not offered at all rather than being promoted to a peer.
//
// update-profile.js guarantees the two grids never share a day+time
// cell, which is what lets each mode generate independently. Occupancy
// is still read across BOTH properties — see the note at the search.
//
// ── Tiers ────────────────────────────────────────────────────
// Wed/Thu/Fri are STANDING days. Tuesday is OVERFLOW and is held
// back unless the standing days come back empty (system fallthrough)
// or the caller asks for it (homeowner clicked "none of these work").
// The tier is a property of the VALUE — see scopify_day's options.
//
// ── Week offset (14 Oct 2026) ────────────────────────────────
// qpo_sched_week_offset on the clone: blank/0 = the band above;
// 1 = "next week", the 5 business days after it; 2 = "last chance",
// the 5 after that. Only next-week.js writes it, one step at a time,
// and it is capped at MAX_WEEK_OFFSET so a request can never sit in an
// architect's inbox for more than three weeks.
//
// A later week is the WHOLE week: standing and overflow days together,
// because by then the homeowner has already said the standing days of
// week one don't work. Earlier weeks are never shown again — the near
// edge is the day after the previous band, or now + 24h if later.
//
// ── Ordering ─────────────────────────────────────────────────
// Slots are sorted by absolute instant, NOT by the order HubSpot
// returns scopify_day. HubSpot serialises multi-checkbox values in
// its own order — a live record reads "Thursday;Wednesday" — so any
// day-name-order assumption produces a picker with Thursday above
// Wednesday. Sorting instants sidesteps it entirely.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const StageConfig = require('./stage-config');

// Slot start times, keyed by the HubSpot scopify_slot_times option.
// Values verified against portal 242039746 on Aug 3, 2026.
// All PM: mornings are excluded by design, so the labels carry no
// meridiem and the parser supplies it.
const SLOT_START = {
  '12:30-1:30': { hour: 12, minute: 30 },
  '2:30-3:30':  { hour: 14, minute: 30 },
  '4:30-5:30':  { hour: 16, minute: 30 },
};

// On-site starts. A LOOKUP, not a parser: an unrecognised key is
// filtered out silently rather than raising, so these strings must stay
// byte-identical to the scopify_onsite_slot_times options in HubSpot and
// to ONSITE_SLOT_TIME_OPTIONS in app.jsx. A typo here costs an architect
// their entire site-visit calendar with no error anywhere.
//
// NOT a slice of SLOT_START. 9:30 is AM; clockLabel already reads the
// hour rather than assuming afternoon, so the label renders correctly.
const ONSITE_SLOT_START = {
  '9:30-10:30': { hour: 9,  minute: 30 },
  '4:30-5:30':  { hour: 16, minute: 30 },
};

const SLOT_MINUTES = 60;

// scopify_day option → JS civil weekday (0 = Sunday).
const DAY_INDEX = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };

const STANDING_DAYS = ['Wednesday', 'Thursday', 'Friday'];
const OVERFLOW_DAYS = ['Tuesday'];

const BOOKING_CUTOFF_HOURS = 24;   // calendar hours, per slot
const BAND_BUSINESS_DAYS = 5;      // counted from the day after acceptance
const MAX_WEEK_OFFSET = 2;         // week 1, next week, last chance

// Blank, junk or out-of-range → a whole number in 0..MAX_WEEK_OFFSET.
function cleanWeekOffset(v) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_WEEK_OFFSET);
}

// Site-visit horizon, counted from the day after the consult ends.
// Derived from the arc constant rather than typed as 5, so the window a
// homeowner can book into and the clock the architect gets to draft in
// stay the same number by construction: 5 days to visit + 2 to draft =
// 7 business days = the 168 hours preparing-draft runs when extended.
const ONSITE_BAND_BUSINESS_DAYS = StageConfig.ONSITE_ADDITIONAL_HOURS / 24;

// HubSpot multi-value enumerations serialise SEMICOLON-delimited.
function splitEnum(raw) {
  return String(raw || '').split(';').map(s => s.trim()).filter(Boolean);
}

// Civil-date arithmetic in UTC. Safe because these are calendar
// dates, not instants — the zone is applied later by wallTimeToInstant.
function civilDatePlus(y, m, d, days) {
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay() };
}

// Last bookable civil date: the Nth weekday at or after the day
// following `today` (which is the ACCEPTANCE date, not now).
function farEdgeDate(today, businessDays) {
  let counted = 0;
  // 45 days covers the last-chance week (15 business days = 21 days).
  for (let i = 1; i <= 45; i++) {
    const c = civilDatePlus(today.y, today.m, today.d, i);
    if (c.wd >= 1 && c.wd <= 5) {
      counted++;
      if (counted === businessDays) return c;
    }
  }
  return civilDatePlus(today.y, today.m, today.d, 45); // unreachable guard
}

// The civil dates and instants of one scheduling week (14 Oct 2026).
// Week k runs from the business day after week k-1's last day through
// the 5th business day after that. Week 0 starts the day after
// acceptance. Shared with next-week.js so the week the page shows and
// the deadline the server sets cannot disagree.
function weekBand(acceptedAt, tz, k) {
  const ap = StageConfig.partsInZone(acceptedAt, tz);
  const anchor = { y: ap.year, m: ap.month, d: ap.day };
  // First business day of the week: the day after the previous week's
  // last business day (or after acceptance), skipping a weekend.
  const prevLast = k > 0 ? farEdgeDate(anchor, BAND_BUSINESS_DAYS * k) : anchor;
  const first = farEdgeDate(prevLast, 1);
  const last = farEdgeDate(anchor, BAND_BUSINESS_DAYS * (k + 1));
  // Midnight after prevLast — weekend days between contain no slots.
  const nd = civilDatePlus(prevLast.y, prevLast.m, prevLast.d, 1);
  return {
    anchor,
    first,
    last,
    startInstant: StageConfig.wallTimeToInstant(nd.y, nd.m, nd.d, 0, 0, tz),
    endInstant: StageConfig.wallTimeToInstant(last.y, last.m, last.d, 23, 59, tz),
    label: `${MONTH_NAME[first.m]} ${first.d}`,
  };
}

function pad(n) { return n < 10 ? '0' + n : String(n); }

// "12:30 PM" style label from 24h parts.
function clockLabel(hour, minute) {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}`;
}

const WEEKDAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAME = ['', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

// ══════════════════════════════════════════════════════════════
// SHARED: computeSlots()
// ══════════════════════════════════════════════════════════════
// Exported so book-slot.js validates a submitted time against the
// SAME generation that produced the picker. Two implementations of
// "what is bookable" will disagree eventually, and the disagreement
// shows up as a homeowner booking a slot the picker never offered.
//
// Returns everything the caller needs to render or validate:
//   { architect, paused, timeZone, tier, band, overflowAvailable, slots }
// ══════════════════════════════════════════════════════════════
async function computeSlots(hubspotClient, opts) {
  const { architectEmail, zip, acceptedAt, requestOverflow } = opts;

  // Which calendar is being read. Anything other than 'onsite' is the
  // virtual grid, so every existing caller keeps its behaviour untouched.
  const isOnsite = opts.mode === 'onsite';

  // ── Architect availability ──────────────────────────────
  const contactRes = await hubspotClient.crm.contacts.searchApi.doSearch({
    filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: architectEmail }] }],
    properties: ['email', 'firstname', 'lastname', 'company',
      'scopify_day', 'scopify_slot_times', 'scopify_paused', 'scopify_service_prefixes',
      'scopify_onsite_day', 'scopify_onsite_slot_times'],
    limit: 1,
  });

  if (!contactRes.results || contactRes.results.length === 0) {
    const e = new Error('Architect not found'); e.statusCode = 404; throw e;
  }
  const a = contactRes.results[0].properties;

  // Paused blocks new MATCHING, not an accepted clone's booking.
  // Reported so callers can surface it; it does not empty the slots.
  const paused = a.scopify_paused === 'true';

  const SLOT_TABLE = isOnsite ? ONSITE_SLOT_START : SLOT_START;
  const allDays = splitEnum(isOnsite ? a.scopify_onsite_day : a.scopify_day);
  const slotKeys = splitEnum(isOnsite ? a.scopify_onsite_slot_times : a.scopify_slot_times)
    .filter(k => SLOT_TABLE[k]);

  // ── Timezone ────────────────────────────────────────────
  // Homeowner's zip governs, per the locked rule that every clock
  // is homeowner-local. Architect and homeowner are in the same
  // zone in every real case; the guard below catches the day
  // they aren't rather than silently booking an 8am consult.
  const tz = StageConfig.timeZoneForZip(zip);
  const archPrefix = (a.scopify_service_prefixes || '').split(',')[0].trim();
  if (archPrefix) {
    const archTz = StageConfig.timeZoneForZip(archPrefix.padEnd(5, '0'));
    if (archTz !== tz) {
      console.warn(
        `TZ MISMATCH: homeowner zip ${zip} → ${tz}, architect ${architectEmail} ` +
        `prefix ${archPrefix} → ${archTz}. Slot labels are homeowner-local.`
      );
    }
  }

  // ── Band ────────────────────────────────────────────────
  // Near edge moves with now (24h buffer). Far edge is FROZEN on
  // the acceptance date. The gap between them narrows as the
  // homeowner waits, and closes entirely if they wait long enough —
  // which is the point.
  const now = new Date();
  const bufferEdge = new Date(now.getTime() + BOOKING_CUTOFF_HOURS * 60 * 60 * 1000);

  let nearEdge, farEdge, today, consultEnd = null, week = null;

  // Site visits have their own anchor and never move by week.
  const weekOffset = isOnsite ? 0 : cleanWeekOffset(opts.weekOffset);

  if (isOnsite) {
    // Anchored on the END of the consult. Nothing before it can be
    // offered — a walkthrough ahead of the conversation that decides it
    // is needed has nothing to look for. The 24h notice still applies on
    // top, so whichever edge is later wins: a consult two weeks out makes
    // the consult binding, one booked for tomorrow makes the buffer bind.
    //
    // Same-day is deliberately reachable. A 12:30 consult and a 4:30 visit
    // on one afternoon is a good day's work, and disjointness guarantees
    // the architect isn't double-booked at either end.
    consultEnd = new Date(opts.consultStartAt.getTime() + SLOT_MINUTES * 60 * 1000);
    nearEdge = new Date(Math.max(consultEnd.getTime(), bufferEdge.getTime()));

    const cp = StageConfig.partsInZone(consultEnd, tz);
    today = { y: cp.year, m: cp.month, d: cp.day };
    const far = farEdgeDate(today, ONSITE_BAND_BUSINESS_DAYS);
    farEdge = StageConfig.wallTimeToInstant(far.y, far.m, far.d, 23, 59, tz);
  } else {
    // Week 0 is the original band, unchanged. A later week moves both
    // edges forward; the 24h buffer still applies on top of the start.
    week = weekBand(acceptedAt, tz, weekOffset);
    nearEdge = weekOffset > 0
      ? new Date(Math.max(bufferEdge.getTime(), week.startInstant.getTime()))
      : bufferEdge;
    farEdge = week.endInstant;
    today = week.anchor;
  }

  // ── Slots already taken ─────────────────────────────────
  // A slot is held unless the deal is archived, declined, or the
  // consult was cancelled. Sparse booleans are pulled and tested
  // in JS — NEQ would drop every deal where the property is absent.
  // BOTH properties are read, in either mode. Disjointness means the two
  // grids never generate the same instant, so in the steady state the
  // cross-check finds nothing. It earns its keep when an architect EDITS
  // their calendars after bookings exist: moving 4:30 off the virtual grid
  // and onto the on-site one passes the save check — the clash is gone —
  // but a consult already booked at that instant is still on the books.
  // Generating against one property alone would cheerfully re-offer it.
  //
  // Filter groups are OR'd, filters within a group AND'd.
  const takenRes = await hubspotClient.crm.deals.searchApi.doSearch({
    filterGroups: [
      {
        filters: [
          { propertyName: 'qpo_matched_architect', operator: 'EQ', value: architectEmail },
          { propertyName: 'qpo_slot_start_at', operator: 'HAS_PROPERTY' },
        ],
      },
      {
        filters: [
          { propertyName: 'qpo_matched_architect', operator: 'EQ', value: architectEmail },
          { propertyName: 'qpo_onsite_slot_start_at', operator: 'HAS_PROPERTY' },
        ],
      },
    ],
    properties: ['qpo_slot_start_at', 'qpo_onsite_slot_start_at',
      'qpo_archived', 'qpo_status', 'qpo_consult_outcome'],
    limit: 100,
  });

  // The caller's own booking must not block them from rescheduling into an
  // adjacent slot — but only the booking of the KIND being rebooked. A deal
  // repicking its site visit must still see its own consult as occupied,
  // or it could put the visit on top of the meeting it follows.
  const selfProp = isOnsite ? 'qpo_onsite_slot_start_at' : 'qpo_slot_start_at';

  const taken = new Set();
  for (const d of (takenRes.results || [])) {
    const p = d.properties;
    if (p.qpo_archived === 'true') continue;
    if (p.qpo_status === 'declined') continue;
    if (p.qpo_consult_outcome === 'Cancelled') continue;
    const isSelf = opts.ignoreDealId && d.id === String(opts.ignoreDealId);
    for (const prop of ['qpo_slot_start_at', 'qpo_onsite_slot_start_at']) {
      if (isSelf && prop === selfProp) continue;
      const raw = p[prop];
      if (!raw) continue;
      const t = new Date(Number(raw) || raw);
      if (!isNaN(t.getTime())) taken.add(t.getTime());
    }
  }

  // ── Generate ────────────────────────────────────────────
  // Walk every civil date from the acceptance date to the far edge.
  // A date qualifies if its weekday is one the architect offers; each
  // of their slot times then becomes a candidate instant, kept only
  // if it falls inside the band and nobody holds it.
  // edges: optional { near, far } to generate a band other than this
  // call's — used only to ask whether the previous week still has times.
  function generate(dayNames, edges) {
    const lo = edges ? edges.near : nearEdge;
    const hi = edges ? edges.far : farEdge;
    const out = [];
    const wanted = new Set(dayNames.map(n => DAY_INDEX[n]).filter(i => i !== undefined));
    if (!wanted.size || !slotKeys.length) return out;

    for (let i = 0; i <= 45; i++) {
      const c = civilDatePlus(today.y, today.m, today.d, i);
      if (!wanted.has(c.wd)) continue;

      for (const key of slotKeys) {
        const sl = SLOT_TABLE[key];
        const start = StageConfig.wallTimeToInstant(c.y, c.m, c.d, sl.hour, sl.minute, tz);
        if (start < lo || start > hi) continue;
        if (taken.has(start.getTime())) continue;

        const end = new Date(start.getTime() + SLOT_MINUTES * 60 * 1000);
        out.push({
          slotKey: key,
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          dayName: WEEKDAY_NAME[c.wd],
          dateLabel: `${WEEKDAY_NAME[c.wd]}, ${MONTH_NAME[c.m]} ${c.d}`,
          timeLabel: `${clockLabel(sl.hour, sl.minute)} – ${clockLabel((sl.hour + 1) % 24, sl.minute)}`,
        });
      }
    }
    // Sort by INSTANT. See the ordering note in the header.
    return out.sort((x, y) => new Date(x.startAt) - new Date(y.startAt));
  }

  const standingOffered = allDays.filter(d => STANDING_DAYS.includes(d));
  const overflowOffered = isOnsite ? [] : allDays.filter(d => OVERFLOW_DAYS.includes(d));

  // Both modes generate from the standing days; on-site simply has no
  // overflow pass beneath it. update-profile.js won't accept Tuesday on the
  // on-site grid, and filtering here means a value written straight into
  // HubSpot can't be offered behind the picker's back either.
  let slots = generate(standingOffered);
  let tier = isOnsite ? 'onsite' : 'standing';

  // Fallthrough: system-detected (standing empty) or homeowner-asked.
  // A later week always includes overflow — see the week-offset note.
  const wantOverflow = requestOverflow || weekOffset > 0;
  if (!isOnsite && (slots.length === 0 || wantOverflow) && overflowOffered.length) {
    const overflow = generate(overflowOffered);
    if (slots.length === 0) {
      slots = overflow;
      tier = overflow.length ? 'overflow' : 'none';
    } else {
      slots = slots.concat(overflow).sort((x, y) => new Date(x.startAt) - new Date(y.startAt));
      tier = 'standing+overflow';
    }
  } else if (slots.length === 0) {
    tier = 'none';
  }

  // The metric that decides whether contention was ever real:
  // how often a matched architect has nothing bookable in the band.
  if (slots.length === 0) {
    // In on-site mode an empty grid is usually not a capacity problem at
    // all — it is an architect who doesn't do site visits, which is a
    // supported answer. Logged distinctly so it never pollutes the
    // contention metric the virtual line feeds.
    if (isOnsite && !standingOffered.length && !slotKeys.length) {
      console.log(`NO ONSITE CALENDAR: architect ${architectEmail} publishes no site-visit times`);
    } else {
    console.log(
      `${isOnsite ? 'NO ONSITE SLOTS' : 'NO SLOTS'}: architect ${architectEmail} zip ${zip} ` +
      `days=[${allDays.join(',')}] times=[${slotKeys.join(',')}] ` +
      `paused=${paused} band=${nearEdge.toISOString()}..${farEdge.toISOString()}`
    );
    }
  }

  return {
    architect: {
      email: a.email || architectEmail,
      name: [a.firstname, a.lastname].filter(Boolean).join(' ') || a.email,
      firm: a.company || '',
    },
    paused,
    timeZone: tz,
    tier,
    mode: isOnsite ? 'onsite' : 'virtual',
    // True when the architect publishes no site-visit calendar at all.
    // The caller must read this rather than inferring from an empty list:
    // "doesn't do site visits" and "has none left in the window" look
    // identical in `slots` and mean opposite things to the homeowner.
    onsiteOffered: isOnsite ? (standingOffered.length > 0 && slotKeys.length > 0) : undefined,
    band: {
      earliest: nearEdge.toISOString(),
      latest: farEdge.toISOString(),
      acceptedAt: acceptedAt ? acceptedAt.toISOString() : null,
      consultEndsAt: consultEnd ? consultEnd.toISOString() : null,
      // True when the 24h buffer has eaten the whole horizon — the
      // homeowner waited out their own window. Distinct from "architect
      // has no slots", which is a capacity problem.
      expired: nearEdge > farEdge,
    },
    // Only true when an overflow day actually falls inside the band and
    // hasn't been shown yet — an architect who offers Tuesday but has no
    // Tuesday left in the window no longer gets a link that finds nothing.
    overflowAvailable: !isOnsite && weekOffset === 0 && tier === 'standing'
      && overflowOffered.length > 0 && generate(overflowOffered).length > 0,
    // Week offset (14 Oct 2026). The page reads these to label the week
    // and to decide whether "None of these work" can offer another.
    weekOffset,
    maxWeekOffset: MAX_WEEK_OFFSET,
    nextWeekAvailable: !isOnsite && weekOffset < MAX_WEEK_OFFSET,
    // "Go back to previous week" (15 Oct 2026): offered only while that
    // week still has a bookable time — every day, standing and overflow,
    // since the homeowner has already seen them all.
    prevWeekAvailable: (function () {
      if (isOnsite || weekOffset === 0) return false;
      const pw = weekBand(acceptedAt, tz, weekOffset - 1);
      const near = weekOffset - 1 > 0
        ? new Date(Math.max(bufferEdge.getTime(), pw.startInstant.getTime()))
        : bufferEdge;
      return generate(standingOffered.concat(overflowOffered), { near, far: pw.endInstant }).length > 0;
    })(),
    weekLabel: week ? week.label : null,
    slots,
  };
}

exports.computeSlots = computeSlots;
exports.weekBand = weekBand;
exports.cleanWeekOffset = cleanWeekOffset;
exports.MAX_WEEK_OFFSET = MAX_WEEK_OFFSET;
exports.BOOKING_CUTOFF_HOURS = BOOKING_CUTOFF_HOURS;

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

  // `extra` was passed by the second-chance refusal below but dropped
  // here, so the page never saw its reason. Now carried through.
  const bad = (code, error, extra) => ({
    statusCode: code, headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  const q = event.queryStringParameters || {};
  // Homeowner asked to see the overflow day ("none of these work").
  const requestOverflow = q.includeOverflow === 'true' || q.includeOverflow === '1';
  const dealId = (q.dealId || '').trim();
  // ?mode=onsite reads the site-visit calendar. Absent or anything else
  // is the virtual grid, so no existing caller changes behaviour.
  const isOnsite = (q.mode || '').toLowerCase() === 'onsite';

  let architectEmail = (q.architectEmail || '').toLowerCase().trim();
  let zip = (q.zip || '').trim();
  let acceptedAt = null;
  let consultStartAt = null;
  // From the deal on the real path; ?weekOffset= on the test path.
  let weekOffset = cleanWeekOffset(q.weekOffset);
  let bookBy = null;

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ── Resolve the clone ───────────────────────────────────
    // dealId is the real-world path: the architect, the homeowner's
    // zip and the acceptance anchor all live on the clone. The
    // explicit-parameter path exists so the endpoint can be eyeballed
    // in a browser without a live deal.
    if (dealId) {
      let deal;
      try {
        deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
          'qpo_matched_architect', 'qpo_homeowner_zip', 'qpo_accepted_at',
          'qpo_sched_anchor_at',
          'qpo_workflow_stage', 'qpo_status', 'qpo_archived', 'qpo_slot_start_at',
          'qpo_onsite_slot_start_at',
          'qpo_second_chance', 'qpo_second_chance_declined',
          'qpo_sched_week_offset', 'qpo_stage_expires_at',
        ]);
      } catch (e) {
        return bad(404, 'QPO not found');
      }
      const p = deal.properties || {};
      architectEmail = (p.qpo_matched_architect || '').toLowerCase().trim();
      zip = (p.qpo_homeowner_zip || '').trim();
      weekOffset = cleanWeekOffset(p.qpo_sched_week_offset);
      // In a later week the stage deadline IS the book-by time (set by
      // next-week.js), so the page can quote it.
      if (weekOffset > 0 && p.qpo_stage_expires_at) {
        const ex = Number(p.qpo_stage_expires_at);
        const exD = new Date(Number.isFinite(ex) && ex > 0 ? ex : p.qpo_stage_expires_at);
        if (!isNaN(exD.getTime())) bookBy = exD.toISOString();
      }

      // ── The architect declined the rebooking (22 Sep 2026) ──
      // A homeowner no-show reopens scheduling for one more booking with
      // the same architect, default yes. An architect who says no gets a
      // page with no times rather than a page whose times book-slot
      // would refuse — the same answer, given before the homeowner
      // chooses rather than after.
      if (p.qpo_second_chance === 'true' && p.qpo_second_chance_declined === 'true') {
        return bad(409,
          'This architect is not available for another consultation on this project. ' +
          'You can send your outline to other architects.',
          { reason: 'second-chance-declined' });
      }

      // No acceptance stamp means the architect hasn't accepted, so
      // there is no horizon to anchor. Refuse rather than silently
      // falling back to now — a horizon anchored on the wrong instant
      // is worse than no slots, because it looks correct.
      if (!p.qpo_accepted_at) {
        return bad(409, 'This QPO has not been accepted yet, so there are no times to show.');
      }
      // The band hangs off qpo_sched_anchor_at when set (15 Oct 2026):
      // a no-show reopens scheduling and re-anchors there, so the second
      // booking gets a fresh five days instead of a band that closed with
      // the first. Acceptance is the anchor otherwise, as before.
      const anchorRaw = p.qpo_sched_anchor_at || p.qpo_accepted_at;
      const raw = Number(anchorRaw);
      acceptedAt = new Date(Number.isFinite(raw) && raw > 0 ? raw : anchorRaw);
      if (isNaN(acceptedAt.getTime())) return bad(500, 'Unreadable acceptance date on this QPO');

      // On-site hangs off the consult, so the consult must exist first.
      // Refuse rather than falling back to the acceptance anchor: that
      // would silently offer visit times BEFORE the meeting they follow.
      if (isOnsite) {
        if (!p.qpo_slot_start_at) {
          return bad(409, 'No consultation is booked on this QPO yet, so there is no site-visit window.');
        }
        const rawSlot = Number(p.qpo_slot_start_at);
        consultStartAt = new Date(Number.isFinite(rawSlot) && rawSlot > 0 ? rawSlot : p.qpo_slot_start_at);
        if (isNaN(consultStartAt.getTime())) {
          return bad(500, 'Unreadable consultation time on this QPO');
        }
      }
    } else if (q.acceptedAt) {
      acceptedAt = new Date(q.acceptedAt);
      if (isNaN(acceptedAt.getTime())) return bad(400, 'acceptedAt must be an ISO date');
      if (isOnsite) {
        if (!q.consultStartAt) {
          return bad(400, 'consultStartAt required when mode=onsite (or pass dealId)');
        }
        consultStartAt = new Date(q.consultStartAt);
        if (isNaN(consultStartAt.getTime())) return bad(400, 'consultStartAt must be an ISO date');
      }
    } else {
      return bad(400, 'dealId required (or architectEmail + zip + acceptedAt for testing)');
    }

    if (!architectEmail) return bad(400, 'architectEmail required');
    if (!/^\d{5}$/.test(zip)) return bad(400, 'A 5-digit zip is required');

    const result = await computeSlots(hubspotClient, {
      architectEmail, zip, acceptedAt, requestOverflow,
      mode: isOnsite ? 'onsite' : 'virtual',
      consultStartAt,
      ignoreDealId: dealId || null,
      weekOffset,
    });

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(Object.assign({ success: true, bookBy: isOnsite ? null : bookBy }, result)),
    };
  } catch (error) {
    console.error('get-slots error:', error);
    return bad(error.statusCode || 500, error.message);
  }
};