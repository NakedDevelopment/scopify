// ══════════════════════════════════════════════════════════════
// stage-config.js — Single source of truth for QPO workflow timing
// ══════════════════════════════════════════════════════════════
// CHANGES (Jul 23, 2026):
//   1. COLLAPSED WEEK: the Scopify week is one continuous 120-hour
//      timeline. Friday 23:59 and Monday 00:00 are ADJACENT hours.
//      Saturday and Sunday are not skipped — they do not exist.
//   2. MONDAY FLOOR REMOVED. Monday morning is not a special case;
//      it is simply the hour after Friday night. Expiries now land
//      wherever the accrual puts them, including overnight hours.
//      The Sat/Sun ROLL is retained — it is the rule itself: an
//      accrual exiting at Sat 00:00 IS Mon 00:00.
//   3. subtractBusinessHours() added — walks the accrual BACKWARD.
//      computeReminderTimes now uses it. Previously reminders did a
//      raw -12h from expiry, which could land inside the weekend
//      hole (a Mon 06:00 expiry reminded at Sun 18:00 — not a time).
//   4. STAGE COLLAPSE: nine stages → seven. Post-discovery QPO
//      revision and contract preparation were always the same act
//      by the same party; they are now one beat (preparing-draft).
//      On-site is no longer a stage — it is a side-car keyed on
//      qpo_onsite_* properties, extending preparing-draft's clock.
//   5. TWO-PHASE CONTRACT: the auto-sent draft is NOT binding and
//      carries no signature capability. draft-under-review →
//      issuing-final-contract → awaiting-signature. E-signature is
//      required at the final beat only.
//   6. New expiryActions: 'auto-send' (ship the non-binding draft)
//      and 'escalate' (notify both parties + offer rematch; never
//      auto-issues a signable document).
//   7. LEGACY_STAGE_MAP added so deals in flight under the old
//      nine-stage model resolve instead of stalling.
// ══════════════════════════════════════════════════════════════
// MIRRORED FILE: physical copies live in BOTH repos
// (Calculator Backend + Scopify OS). Edit both when changing.
//
// Universal module: works in Node (require) and browser (script tag).
// In browser, exposed as `window.StageConfig`.
//
// Used by:
//   • update-qpo.js          — sets qpo_stage_expires_at on transitions
//   • get-consultation-status.js — lazy enforcement on page load
//   • send-qpo.js            — sets qpo_routing_expires_at on QPO send
//   • Scheduled cron         — reminder + expiry processing
//   • app.jsx                — stage dropdown labels + countdown UI
//   • qpo.html               — timeline countdown chips
//
// ── DEPLOY PREREQUISITE ────────────────────────────────────────
// The qpo_workflow_stage dropdown in HubSpot must carry the new
// internal names BEFORE this ships, or stage writes fail silently:
//   preparing-draft, draft-under-review, issuing-final-contract,
//   awaiting-signature
// Retired options should be RETAINED (not deleted) so in-flight
// deals keep resolving through LEGACY_STAGE_MAP.
//
// New Deal properties required:
//   qpo_onsite_required        (bool)  — architect signal at discovery close
//   qpo_discovery_completed_at (datetime)
//   qpo_onsite_completed_at    (datetime)
//   qpo_revision_rounds        (number) — audit counter, gates nothing
//   qpo_draft_dirty            (bool)  — guards auto-send mid-edit
// ══════════════════════════════════════════════════════════════

(function (root) {
  'use strict';

  // ── Routing window (qpo_status, pre-acceptance) ─────────────
  // Architect's window to accept/decline a routed QPO.
  const ROUTING_WINDOW_HOURS = 36;

  // ── Reminder cadence ────────────────────────────────────────
  // BUSINESS hours before expiry at which to fire reminder emails.
  const REMINDER_HOURS_BEFORE_EXPIRY = [12];

  // ── Default timezone ────────────────────────────────────────
  // Fallback when a zip can't be resolved. Scopify's center of gravity.
  const DEFAULT_TZ = 'America/New_York';

  // ── On-site extension ───────────────────────────────────────
  // When the architect signals an on-site is required at discovery
  // close, preparing-draft's clock extends by one work week to cover
  // scheduling + holding the visit. 5 business days × 24h = 120.
  // This is a CAP, not an allowance — the compressed arc is the product.
  const ONSITE_ADDITIONAL_HOURS = 120;

  // ── Revision round cap ──────────────────────────────────────
  // ── Draft review round cap ──────────────────────────────────
  // The homeowner gets TWO reviews of the non-binding draft. This is the
  // ONLY revision cap in the system as of Aug 2026.
  //
  // MAX_FINAL_ISSUES REMOVED. It capped a post-issue comeback at two final
  // issues. Issuing the final contract is now terminal: revisions happen
  // here, at draft-under-review, while nothing signable exists. After
  // issue the homeowner signs or the window expires. canRequestRevision()
  // and the request-revision action went with it.
  //
  // Counted off the comment thread, not off qpo_revision_rounds — that
  // property still increments on each issue but is audit only and gates
  // nothing. contract.html once displayed one while labelling it the
  // other; do not merge them again.

  // Uncapped by decision. The 120-business-hour review window is the only
  // constraint on a draft negotiation — a round count that also expired
  // would let a homeowner run out of turns with days still on the clock,
  // on the one document they most need to get right. Kept as a number so
  // callers that render "N of M" have something to read; set high rather
  // than removed so nothing has to change shape.
  const MAX_DRAFT_ROUNDS = Infinity;

  // ── Workflow stages ─────────────────────────────────────────
  // Keyed by qpo_workflow_stage internal name (lowercase-hyphenated).
  //
  // Schema per stage:
  //   label               — Display label (matches HubSpot label)
  //   court               — 'homeowner' | 'architect' | null (no clock)
  //   clockHours          — Stage duration in BUSINESS hours; null = no clock
  //   expiryAction        — What happens at 100% elapsed:
  //                           'auto-archive' → qpo_status = archived
  //                           'auto-proceed' → flip to autoExpiryNextStage
  //                           'auto-lock'    → set qpo_locked_at + flip
  //                           'auto-send'    → ship non-binding draft + flip
  //                           'escalate'     → notify both + offer rematch
  //                           'nudge-only'   → email + OVERDUE badge, no flip
  //                           null           — no clock, no expiry
  //   nextStage           — Natural progression target on user action
  //   autoExpiryNextStage — Stage to flip TO on expiry (if auto-*)
  //   extendable          — true if clockHours can be extended at entry
  //                         (currently on-site only)

  const STAGE_CONFIG = {
    'scheduling-discovery': {
      label: 'Scheduling Discovery',
      court: 'homeowner',
      clockHours: 36,
      expiryAction: 'auto-archive',
      nextStage: 'scheduled-discovery',
      autoExpiryNextStage: null,
      extendable: false,
    },
    'scheduled-discovery': {
      label: 'Scheduled Discovery',
      court: null,
      clockHours: null,
      expiryAction: null,
      nextStage: 'preparing-draft',
      autoExpiryNextStage: null,
      extendable: false,
    },
    // The architect holds the pen here: revising QPO scope AND building
    // the contract are one act. Clock starts at discovery close.
    // On expiry the draft ships — non-binding, no signature capability —
    // so a disengaged architect cannot strand the homeowner.
    'preparing-draft': {
      label: 'Preparing Draft',
      court: 'architect',
      clockHours: 48,
      expiryAction: 'auto-send',
      nextStage: 'draft-under-review',
      autoExpiryNextStage: 'draft-under-review',
      extendable: true,
    },
    // Homeowner reads and comments. Clock does NOT stop for comments —
    // the window measures decision momentum, not document freshness.
    'draft-under-review': {
      label: 'Draft Under Review',
      court: 'homeowner',
      clockHours: 72,
      expiryAction: 'auto-issue',
      nextStage: 'issuing-final-contract',
      autoExpiryNextStage: null,
      extendable: false,
    },
    // Architect's mandatory due-diligence gate. Dispositions every
    // homeowner comment (accepted / declined-with-reason / modified)
    // and issues the signable contract. NEVER auto-issues.
    'issuing-final-contract': {
      label: 'Issuing Final Contract',
      court: 'architect',
      clockHours: 24,
      expiryAction: 'auto-issue-or-escalate',
      nextStage: 'awaiting-signature',
      autoExpiryNextStage: null,
      extendable: false,
    },
    // Exits TWO ways: sign → client-converted; silence → AUTO-ARCHIVE at
    // the end of the window. There is no third. The comment route back to
    // issuing-final-contract was removed Aug 2026 — issuing the final
    // contract is terminal, and contract revisions belong to
    // draft-under-review.
    //
    // ── AUG 2026: restored to auto-archive, 36 hours ─────────────
    // This beat was previously nudge-only at clockHours 24, on the
    // reasoning that a signable offer is the highest-value state in the
    // funnel and should stand until signed or withdrawn. That produced a
    // contract the platform would accept a signature on indefinitely —
    // sign-contract's only precondition is the stage, so a homeowner
    // could sign in March against January construction pricing and the
    // architect was bound to it.
    //
    // An expiring OFFER is not a killed deal. The architect re-issues.
    // What expires is the price, which is the thing that actually goes
    // stale.
    //
    // 36 hours, deliberately tight — the same window as routing. The
    // single nudge lands at REMINDER_HOURS_BEFORE_EXPIRY (12) before the
    // end, i.e. hour 24. The old clockHours of 24 was the NUDGE POINT
    // that got collapsed into the window when this flipped to nudge-only.
    //
    // Contract Part 6 clause A renders this same window, so the document
    // and the system state one thing.
    //
    // BOTH ENFORCERS must agree — runContractSweep() in
    // stage-expiry-sweep.js and get-consultation-status.js, which reads
    // expiryAction from here and skips on 'nudge-only'. Do not change one
    // without the other; a mismatch means the end state depends on
    // whether the homeowner happened to load a page.
    'awaiting-signature': {
      label: 'Awaiting Signature',
      court: 'homeowner',
      clockHours: 36,
      expiryAction: 'auto-archive',
      nextStage: 'client-converted',
      autoExpiryNextStage: null,
      extendable: false,
    },
    'client-converted': {
      label: 'Client Converted',
      court: null,
      clockHours: null,
      expiryAction: null,
      nextStage: null,
      autoExpiryNextStage: null,
      extendable: false,
    },
  };

  // ── Legacy stage resolution ─────────────────────────────────
  // Deals in flight under the nine-stage model must not stall.
  // Retired keys resolve to their nearest surviving equivalent.
  // Retain the retired options in the HubSpot dropdown; do not delete.
  const LEGACY_STAGE_MAP = {
    'revising-qpo-post-discovery': 'preparing-draft',
    'scheduling-onsite': 'preparing-draft',
    'scheduled-onsite': 'preparing-draft',
    'revising-qpo-post-onsite': 'preparing-draft',
    'preparing-contract': 'preparing-draft',
    'contract-sent': 'draft-under-review',
  };

  // Map any stage key (current or retired) to a current key.
  function resolveStageKey(stageKey) {
    if (!stageKey) return null;
    if (STAGE_CONFIG[stageKey]) return stageKey;
    return LEGACY_STAGE_MAP[stageKey] || null;
  }

  // ── Timezone resolution (homeowner zip → IANA zone) ─────────
  // Keyed by floor(zip / 1000) — the same 2-digit bucket convention
  // already used in generate-report.js. Buckets 0–99 cover the US.
  //
  // A handful of buckets straddle a timezone line; each is assigned its
  // DOMINANT zone (noted inline). If a market opens in a split bucket and
  // the boundary matters, refine that bucket to 3-digit prefixes here —
  // this is the only place timezone logic lives.
  const ZIP_BUCKET_TZ = {
    0:  'America/New_York',    // 00xxx PR/VI/NY (PR is AST; low volume → ET)
    1:  'America/New_York',    // MA
    2:  'America/New_York',    // MA/RI
    3:  'America/New_York',    // NH
    4:  'America/New_York',    // ME
    5:  'America/New_York',    // VT
    6:  'America/New_York',    // CT
    7:  'America/New_York',    // NJ
    8:  'America/New_York',    // NJ
    9:  'America/New_York',    // military AE
    10: 'America/New_York',    // NY
    11: 'America/New_York',    // NY
    12: 'America/New_York',    // NY
    13: 'America/New_York',    // NY
    14: 'America/New_York',    // NY (incl. Ithaca/Tompkins)
    15: 'America/New_York',    // PA
    16: 'America/New_York',    // PA
    17: 'America/New_York',    // PA
    18: 'America/New_York',    // PA
    19: 'America/New_York',    // PA/DE
    20: 'America/New_York',    // DC/VA/MD
    21: 'America/New_York',    // MD
    22: 'America/New_York',    // VA
    23: 'America/New_York',    // VA
    24: 'America/New_York',    // VA/WV
    25: 'America/New_York',    // WV
    26: 'America/New_York',    // WV
    27: 'America/New_York',    // NC
    28: 'America/New_York',    // NC
    29: 'America/New_York',    // SC
    30: 'America/New_York',    // GA
    31: 'America/New_York',    // GA
    32: 'America/New_York',    // FL (panhandle 323–325 is CT → ET dominant)
    33: 'America/New_York',    // FL
    34: 'America/New_York',    // FL
    35: 'America/Chicago',     // AL
    36: 'America/Chicago',     // AL
    37: 'America/Chicago',     // TN (377–379 ET → CT dominant)
    38: 'America/Chicago',     // TN/MS
    39: 'America/Chicago',     // MS
    40: 'America/New_York',    // KY (Louisville/Lexington ET)
    41: 'America/New_York',    // KY
    42: 'America/Chicago',     // KY (western, CT)
    43: 'America/New_York',    // OH
    44: 'America/New_York',    // OH
    45: 'America/New_York',    // OH
    46: 'America/New_York',    // IN (DST, ET dominant)
    47: 'America/New_York',    // IN (Evansville 477 CT → ET dominant)
    48: 'America/New_York',    // MI
    49: 'America/New_York',    // MI
    50: 'America/Chicago',     // IA
    51: 'America/Chicago',     // IA (incl. NW Iowa 51xxx)
    52: 'America/Chicago',     // IA
    53: 'America/Chicago',     // WI
    54: 'America/Chicago',     // WI
    55: 'America/Chicago',     // MN (incl. Minneapolis)
    56: 'America/Chicago',     // MN
    57: 'America/Chicago',     // SD (Rapid City 577 MT → CT dominant)
    58: 'America/Chicago',     // ND (western MT → CT dominant)
    59: 'America/Denver',      // MT (Montana)
    60: 'America/Chicago',     // IL
    61: 'America/Chicago',     // IL
    62: 'America/Chicago',     // IL
    63: 'America/Chicago',     // MO
    64: 'America/Chicago',     // MO
    65: 'America/Chicago',     // MO
    66: 'America/Chicago',     // KS (678–679 MT → CT dominant)
    67: 'America/Chicago',     // KS
    68: 'America/Chicago',     // NE (eastern)
    69: 'America/Denver',      // NE (western, MT)
    70: 'America/Chicago',     // LA
    71: 'America/Chicago',     // LA/AR
    72: 'America/Chicago',     // AR
    73: 'America/Chicago',     // OK
    74: 'America/Chicago',     // OK
    75: 'America/Chicago',     // TX
    76: 'America/Chicago',     // TX
    77: 'America/Chicago',     // TX
    78: 'America/Chicago',     // TX
    79: 'America/Chicago',     // TX (El Paso 798–799 MT → CT dominant)
    80: 'America/Denver',      // CO (incl. Denver south metro)
    81: 'America/Denver',      // CO
    82: 'America/Denver',      // WY
    83: 'America/Denver',      // ID (panhandle 838 PT → MT dominant)
    84: 'America/Denver',      // UT
    85: 'America/Phoenix',     // AZ (no DST)
    86: 'America/Phoenix',     // AZ (no DST)
    87: 'America/Denver',      // NM
    88: 'America/Denver',      // NM
    89: 'America/Los_Angeles', // NV
    90: 'America/Los_Angeles', // CA
    91: 'America/Los_Angeles', // CA
    92: 'America/Los_Angeles', // CA
    93: 'America/Los_Angeles', // CA
    94: 'America/Los_Angeles', // CA (incl. East Bay / Peninsula / SF)
    95: 'America/Los_Angeles', // CA
    96: 'America/Los_Angeles', // CA/HI (967–968 HI → PT dominant; see caveat)
    97: 'America/Los_Angeles', // OR
    98: 'America/Los_Angeles', // WA
    99: 'America/Los_Angeles', // WA/AK (995–999 AK → PT dominant; see caveat)
  };

  // Resolve a homeowner zip to an IANA timezone. Falls back to DEFAULT_TZ
  // for blank/invalid zips or buckets with no entry.
  function timeZoneForZip(zip) {
    if (zip === undefined || zip === null) return DEFAULT_TZ;
    const digits = String(zip).trim().slice(0, 5);
    const n = parseInt(digits, 10);
    if (!Number.isFinite(n)) return DEFAULT_TZ;
    const bucket = Math.floor(n / 1000);
    return ZIP_BUCKET_TZ[bucket] || DEFAULT_TZ;
  }

  // ── Next move ───────────────────────────────────────────────
  // Locked 9–10 Sep 2026: the clock's audience is the homeowner, and
  // every live surface says WHO moves next, WHAT they do, and BY WHEN —
  // never a countdown. "Your next move" appears only in the viewer's
  // own court; the other side's line is a statement, not a prompt
  // (architects get the arc once, not a nag). One table here so
  // qpo.html, the OS dashboard and the emails render the same sentence.
  //
  //   nextMove(deal, viewer, opts) → null | {
  //     stage, court ('you' | 'them' | null), what, by (ISO|epoch|null),
  //     byLabel ('Fri 3:00 PM EDT'), headline
  //   }
  //
  // `deal` may be raw HubSpot properties (qpo_*) or the shape
  // get-consultation-status.js returns (camelCase); both are read.
  // `opts`: { zip | timeZone, firm, homeownerName } — each viewer sees
  // their own zone, so pass the viewer's zip, not the deal's.
  const NEXT_MOVE_COPY = {
    // key: [court, what-when-it's-you, what-when-it's-them]
    'routing':                 ['architect', 'accept or pass',                              '{firm} answers'],
    'scheduling-discovery':    ['homeowner', 'book your consultation',                      '{name} books'],
    'preparing-draft':         ['architect', 'send the draft',                              '{firm} sends your draft'],
    'draft-under-review':      ['homeowner', 'review and comment — or it issues as final',  '{name} reviews'],
    'issuing-final-contract':  ['architect', 'answer the comments and issue the final',     '{firm} answers your comments and issues the final'],
    'awaiting-signature':      ['homeowner', 'sign — or the file closes',                   '{name} signs'],
  };

  // "Fri 3:00 PM EDT" inside the next six days, "Sep 24, 3:00 PM EDT"
  // beyond. Zone always labelled — a bare time is how a window quietly
  // loses hours for anyone outside Eastern. Accepts ISO or epoch-ms.
  function formatDeadline(when, timeZone) {
    if (when === undefined || when === null || when === '') return '';
    const raw = String(when).trim();
    const d = /^\d+$/.test(raw) ? new Date(parseInt(raw, 10)) : new Date(raw);
    if (isNaN(d.getTime())) return '';
    const tz = timeZone || DEFAULT_TZ;
    const near = (d.getTime() - Date.now()) < 6 * 24 * 3600 * 1000;
    const base = { hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short', timeZone: tz };
    if (near) {
      return new Intl.DateTimeFormat('en-US', Object.assign({ weekday: 'short' }, base))
        .format(d).replace(', ', ' ');
    }
    return new Intl.DateTimeFormat('en-US', Object.assign({ month: 'short', day: 'numeric' }, base)).format(d);
  }

  function nextMove(deal, viewer, opts) {
    deal = deal || {}; opts = opts || {};
    const p = deal.properties || deal;
    const me = viewer === 'architect' ? 'architect' : 'homeowner';

    const status   = String(p.status || p.qpo_status || '');
    const archived = p.archived === true || p.qpo_archived === 'true';
    if (archived || /^(converted|declined|expired|archived|withdrawn)$/.test(status)) return null;

    const firm = opts.firm || p.architectFirm || p.architectName || 'Your architect';
    const name = opts.homeownerName || p.homeownerName || p.qpo_homeowner_name || 'The homeowner';
    const tz   = opts.timeZone || (opts.zip ? timeZoneForZip(opts.zip) : DEFAULT_TZ);

    const stageKey = resolveStageKey(p.workflowStage || p.qpo_workflow_stage || '');

    // No clock, but a fact worth stating.
    if (stageKey === 'scheduled-discovery') {
      const label = p.slotDateLabel
        ? p.slotDateLabel + (p.slotTimeLabel ? ' at ' + p.slotTimeLabel : '')
        : 'booked';
      const headline = 'Consultation ' + label;
      return { stage: stageKey, court: null, what: headline, by: null, byLabel: '', headline: headline };
    }
    if (stageKey === 'client-converted') return null;

    let key, by;
    if (stageKey && NEXT_MOVE_COPY[stageKey]) {
      key = stageKey;
      by  = p.stageExpiresAt || p.qpo_stage_expires_at;
    } else if (!stageKey && status === 'consultation-requested') {
      key = 'routing';
      by  = p.expiresAt || p.qpo_routing_expires_at;
    } else {
      return null;
    }
    if (!by) return null;

    const row     = NEXT_MOVE_COPY[key];
    const court   = row[0] === me ? 'you' : 'them';
    const fill    = (t) => t.replace('{firm}', firm).replace('{name}', name);
    const what    = court === 'you' ? row[1] : fill(row[2]);
    const byLabel = formatDeadline(by, tz);
    const headline = court === 'you'
      ? 'Your next move by ' + byLabel + ': ' + what
      : what + ' by ' + byLabel;
    return { stage: key, court: court, what: what, by: by, byLabel: byLabel, headline: headline };
  }

  // Look up a stage's config. Resolves retired keys automatically.
  function getStageConfig(stageKey) {
    const key = resolveStageKey(stageKey);
    return key ? STAGE_CONFIG[key] : null;
  }

  // ── Timezone-aware date primitives (no external deps) ───────
  // Extract wall-clock parts of an absolute instant in a given zone.
  function partsInZone(instant, timeZone) {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const out = {};
    for (const p of dtf.formatToParts(instant)) {
      if (p.type !== 'literal') out[p.type] = p.value;
    }
    return {
      weekday: out.weekday,                 // 'Mon' … 'Sun'
      year: parseInt(out.year, 10),
      month: parseInt(out.month, 10),       // 1–12
      day: parseInt(out.day, 10),
      hour: parseInt(out.hour, 10),         // 0–23
      minute: parseInt(out.minute, 10),
      second: parseInt(out.second, 10),
    };
  }

  // The zone's UTC offset (ms) at a given instant.
  function zoneOffsetMs(instant, timeZone) {
    const p = partsInZone(instant, timeZone);
    const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return asUTC - instant.getTime();
  }

  // Construct the absolute instant for a wall-clock time in a given zone.
  // DST-safe via a single offset correction.
  function wallTimeToInstant(year, month, day, hour, minute, timeZone) {
    const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
    let off = zoneOffsetMs(new Date(utcGuess), timeZone);
    let instant = utcGuess - off;
    const off2 = zoneOffsetMs(new Date(instant), timeZone);
    if (off2 !== off) instant = utcGuess - off2;
    return new Date(instant);
  }

  function isWeekendInZone(instant, timeZone) {
    const wd = partsInZone(instant, timeZone).weekday;
    return wd === 'Sat' || wd === 'Sun';
  }

  // Roll a weekend instant forward to the same wall time on Monday.
  // This is the collapsed-week rule itself: an accrual exiting at
  // Sat 00:00 IS Mon 00:00, because Fri 23:59 and Mon 00:00 are adjacent.
  function rollWeekendForward(instant, timeZone) {
    const HOUR = 60 * 60 * 1000;
    let cursor = instant;
    let p = partsInZone(cursor, timeZone);
    if (p.weekday === 'Sat') {
      cursor = wallTimeToInstant(p.year, p.month, p.day, p.hour, p.minute, timeZone);
      cursor = new Date(cursor.getTime() + 2 * 24 * HOUR);
    } else if (p.weekday === 'Sun') {
      cursor = wallTimeToInstant(p.year, p.month, p.day, p.hour, p.minute, timeZone);
      cursor = new Date(cursor.getTime() + 1 * 24 * HOUR);
    }
    return cursor;
  }

  // Roll a weekend instant BACKWARD to the same wall time on Friday.
  // Mirror of rollWeekendForward, for reverse accrual.
  function rollWeekendBackward(instant, timeZone) {
    const HOUR = 60 * 60 * 1000;
    let cursor = instant;
    const p = partsInZone(cursor, timeZone);
    if (p.weekday === 'Sat') {
      cursor = wallTimeToInstant(p.year, p.month, p.day, p.hour, p.minute, timeZone);
      cursor = new Date(cursor.getTime() - 1 * 24 * HOUR);
    } else if (p.weekday === 'Sun') {
      cursor = wallTimeToInstant(p.year, p.month, p.day, p.hour, p.minute, timeZone);
      cursor = new Date(cursor.getTime() - 2 * 24 * HOUR);
    }
    return cursor;
  }

  // ── Waking-hours clamp ──────────────────────────────────────
  // NOTHING EXPIRES WHILE EVERYONE IS ASLEEP.
  //
  // Homeowners act 24/7/365 — nothing here blocks or defers an action.
  // This governs only the moment a CLOCK RUNS OUT. A window that lapses
  // at 3am lapsed while its owner was asleep, which is not a decision
  // they declined to make; it is one they were never awake to take.
  // Carlos Martins' signature window closed Mon 03:34 and produced this
  // rule.
  //
  // FORWARD ONLY, to the NEXT 09:00 — never backward, for two reasons.
  // The expiry has already been stated to the homeowner in email copy
  // under the time-window disclosure rule, and Contract Part 6 clause A
  // renders the same window; moving it earlier would contradict both.
  // Later is always safe: actual >= stated.
  //
  // NEXT 09:00, not the following day's. Carlos moves 03:34 -> 09:00 the
  // SAME morning (+5.4h), not Tuesday (+29.5h). A whole extra day was
  // considered and rejected as too large a grant.
  //
  // Weekends are belt-and-braces. rollWeekendForward already runs at the
  // end of every accrual, so a raw expiry should never land Sat/Sun — but
  // a Friday 23:30 landing would otherwise clamp to Saturday 09:00, so
  // the dead test carries the weekday check too and walks on to Monday.
  //
  // This fires often, not rarely: ~58% of 24/48/72h windows and ~30% of
  // 36h ones, granting +6 to +7.5 hours on average. Effective windows
  // therefore run longer than nominal. That is why homeowner copy states
  // an ABSOLUTE DEADLINE ("until Monday at 9:00 AM") and never a
  // duration — a stated "36 hours" would no longer be true.
  var WAKE_HOUR = 9;    // first hour a clock may expire in
  var SLEEP_HOUR = 23;  // first hour it may not

  function isDeadHour(instant, timeZone) {
    var p = partsInZone(instant, timeZone);
    if (p.weekday === 'Sat' || p.weekday === 'Sun') return true;
    return p.hour >= SLEEP_HOUR || p.hour < WAKE_HOUR;
  }

  // Roll forward to the next WAKE_HOUR:00:00 if the instant is unusable.
  // Returns the instant untouched when it already sits in waking hours,
  // so the common case costs one comparison.
  function clampToWakingHours(instant, timeZone) {
    var tz = timeZone || DEFAULT_TZ;
    var HOUR = 60 * 60 * 1000;
    var cursor = new Date(instant.getTime());
    if (!isDeadHour(cursor, tz)) return cursor;

    var guard = 0;
    while (isDeadHour(cursor, tz) && guard++ < 400) {
      cursor = new Date(cursor.getTime() + HOUR);
    }
    // Land exactly on 09:00:00.000 rather than inheriting the original
    // minutes, so the deadline reads as a clean hour to the homeowner.
    var p = partsInZone(cursor, tz);
    return wallTimeToInstant(p.year, p.month, p.day, WAKE_HOUR, 0, tz);
  }

  // ── Core: business-hours accrual (forward) ──────────────────
  // Advance `hours` business hours from `fromTime`, counting only Mon–Fri
  // hours in `timeZone`. The hour-block starting at `cursor` counts if
  // `cursor` is a weekday hour. Result is rolled off any weekend landing.
  // No floors or ceilings — inside a working day, all 24 hours tick.
  function addBusinessHours(fromTime, hours, timeZone) {
    const tz = timeZone || DEFAULT_TZ;
    const HOUR = 60 * 60 * 1000;
    let cursor = new Date(fromTime ? new Date(fromTime).getTime() : Date.now());
    let remaining = hours;

    let guard = 0;
    const maxIter = (hours + 72) * 24 + 1000;
    while (remaining > 0 && guard++ < maxIter) {
      if (!isWeekendInZone(cursor, tz)) {
        remaining--;
      }
      cursor = new Date(cursor.getTime() + HOUR);
    }

    // Clamp LAST, after the weekend roll, so the two cannot fight: the
    // roll can deposit a Monday 00:00 landing, which is precisely a dead
    // hour and must still move to 09:00.
    //
    // Applied HERE rather than in computeExpiresAt because five other
    // files — update-qpo, book-slot, send-qpo, daily-webhook and
    // consultation-reminder-sweep — call addBusinessHours directly to
    // write an expiry. Clamping upstream would have covered three
    // callers and silently missed the rest.
    //
    // subtractBusinessHours is deliberately NOT clamped. It anchors
    // reminders by walking back from an expiry that is already clamped,
    // so nudges inherit the correction; clamping it too would push a
    // reminder forward into its own deadline.
    return clampToWakingHours(rollWeekendForward(cursor, tz), tz);
  }

  // ── Core: business-hours accrual (reverse) ──────────────────
  // Walk `hours` business hours BACKWARD from `fromTime`. Exact mirror of
  // addBusinessHours: step back one hour, then count it if it's a weekday.
  // Used for reminder anchoring so a nudge never lands in the weekend hole.
  //   Mon 06:00 − 12 business hours = Fri 18:00  (not Sun 18:00)
  function subtractBusinessHours(fromTime, hours, timeZone) {
    const tz = timeZone || DEFAULT_TZ;
    const HOUR = 60 * 60 * 1000;
    let cursor = new Date(fromTime ? new Date(fromTime).getTime() : Date.now());
    let remaining = hours;

    let guard = 0;
    const maxIter = (hours + 72) * 24 + 1000;
    while (remaining > 0 && guard++ < maxIter) {
      cursor = new Date(cursor.getTime() - HOUR);
      if (!isWeekendInZone(cursor, tz)) {
        remaining--;
      }
    }

    return rollWeekendBackward(cursor, tz);
  }

  // ── Clock duration, including extensions ────────────────────
  // Returns the business-hour duration for a stage, applying the on-site
  // extension when the architect has signalled one is required.
  // opts: { onsiteRequired: bool }
  function clockHoursForStage(stageKey, opts) {
    const config = getStageConfig(stageKey);
    if (!config || !config.clockHours) return null;

    let hours = config.clockHours;
    const o = opts || {};

    // HubSpot returns booleans as the STRINGS "true"/"false" via API.
    const onsite = o.onsiteRequired === true || o.onsiteRequired === 'true';
    if (config.extendable && onsite) {
      hours += ONSITE_ADDITIONAL_HOURS;
    }
    return hours;
  }

  // Compute the ISO timestamp at which a stage's clock expires.
  // Returns null if the stage has no clock.
  // fromTime defaults to now; timeZone defaults to DEFAULT_TZ.
  // opts: { onsiteRequired: bool } — extends preparing-draft.
  function computeExpiresAt(stageKey, fromTime, timeZone, opts) {
    const hours = clockHoursForStage(stageKey, opts);
    if (!hours) return null;
    return addBusinessHours(fromTime, hours, timeZone).toISOString();
  }

  // Compute reminder timestamps for a stage given its start time.
  // Returns [{ hoursBefore: 12, at: ISO }] — one per REMINDER_HOURS_BEFORE_EXPIRY.
  // Reminders anchor to the expiry and walk BACK through the same accrual,
  // so they never land in the weekend hole. Returns [] if the stage has no
  // clock; filters out reminders at/before the stage start.
  function computeReminderTimes(stageKey, fromTime, timeZone, opts) {
    const expiryISO = computeExpiresAt(stageKey, fromTime, timeZone, opts);
    if (!expiryISO) return [];
    const expiry = new Date(expiryISO);
    const start = fromTime ? new Date(fromTime) : new Date();

    return REMINDER_HOURS_BEFORE_EXPIRY
      .map(function (hoursBefore) {
        return {
          hoursBefore: hoursBefore,
          at: subtractBusinessHours(expiry, hoursBefore, timeZone),
        };
      })
      .filter(function (r) { return r.at > start; })
      .map(function (r) { return { hoursBefore: r.hoursBefore, at: r.at.toISOString() }; });
  }

  // ── Auto-issue gate (issuing-final-contract expiry) ─────────
  // An architect who answered every comment has already authored the
  // document — issuing is delivery, not a second decision. So the final
  // contract fires on their own signature when the window closes, but
  // ONLY behind all four gates. Any miss falls through to escalate.
  //
  //   dispositionedAt   — every homeowner comment answered. Without this
  //                       the system issues a contract that ignores them.
  //   feeRate           — a fee-blank contract is worse than no contract.
  //   paymentUrl        — payment link is required AT issue, not optional.
  //   draftDirty        — never ship mid-edit.
  //
  // Caller passes plain values; this module does no I/O.
  function canAutoIssueFinal(o) {
    o = o || {};
    if (o.draftDirty === true || o.draftDirty === 'true') return false;
    if (!o.feeRate || Number(o.feeRate) <= 0) return false;
    // PAYMENT LINK NO LONGER REQUIRED. It gated the one case auto-issue
    // exists for — the architect who has gone quiet, and so never added a
    // link — turning a stalled deal into the default outcome instead of a
    // signed contract. update-qpo.js waives the same requirement on the
    // autoIssue path; both had to move together or this pre-check would
    // simply refuse earlier. The homeowner still hears: the signature mail
    // has a no-link branch, and set-payment-url notifies them when a link
    // arrives afterwards.
    //
    // feeRate above STAYS required — without it there is no fee to freeze
    // and contract-render refuses to draw a feeless document.

    // Disposition must be NEWER than the last homeowner comment, or an
    // architect who dispositioned round 1 auto-issues over round 2.
    var d = o.dispositionedAt ? new Date(o.dispositionedAt).getTime() : 0;
    var c = o.lastHomeownerCommentAt ? new Date(o.lastHomeownerCommentAt).getTime() : 0;
    if (!d) return false;
    if (c && c > d) return false;

    return true;
  }

  // Court helpers. Resolve retired keys automatically.
  function isHomeownerCourt(stageKey) {
    const c = getStageConfig(stageKey);
    return !!c && c.court === 'homeowner';
  }
  function isArchitectCourt(stageKey) {
    const c = getStageConfig(stageKey);
    return !!c && c.court === 'architect';
  }

  // ── Draft review rounds ─────────────────────────────────────
  // A round is a homeowner TURN, not a message. A run of consecutive
  // homeowner entries is ONE round however many times they hit send, and
  // a new round does not open until the architect has replied.
  //
  // That is the point of counting turns rather than posts: a homeowner
  // cannot burn a review by writing three short messages instead of one,
  // and an architect who never replies cannot consume the homeowner's
  // allowance by staying silent.
  //
  // Derived from the thread on every read. There is no stored counter,
  // so there is nothing to drift out of step with the thread itself.
  // System-generated entries are NOT turns. A scope revision posts itself
  // to the thread so the homeowner has a record of what moved and when,
  // but nobody has answered anything — it is not the architect taking a
  // turn. Left in the count it closes an open homeowner round, and the
  // homeowner spends a review on an entry they never asked for; two
  // revisions exhaust the allowance without a single reply. Dropped from
  // BOTH functions below. Genuine architect replies still close rounds.
  // Entries written before revision posting existed carry no `kind` and
  // are therefore counted, unchanged.
  function conversationalTurns(thread) {
    if (!Array.isArray(thread)) return [];
    return thread.filter(function (e) { return e && e.kind !== 'revision'; });
  }

  function countDraftRounds(thread) {
    const t = conversationalTurns(thread);
    let n = 0;
    for (let i = 0; i < t.length; i++) {
      const e = t[i];
      if (e.author !== 'homeowner') continue;
      const prev = i > 0 ? t[i - 1] : null;
      if (!prev || prev.author !== 'homeowner') n++;
    }
    return n;
  }

  // Whether the homeowner may post right now on ROUNDS alone. Adding to a
  // round already open is always allowed; opening a NEW one spends an
  // unused review. The stage and the review window are separate gates,
  // checked by the caller — this answers only the round question.
  function canHomeownerComment(thread) {
    const t = conversationalTurns(thread);
    const last = t.length ? t[t.length - 1] : null;
    if (last && last.author === 'homeowner') return true;
    return countDraftRounds(t) < MAX_DRAFT_ROUNDS;
  }

  // Ordered list of stage options for UI dropdowns. Current stages only —
  // retired keys resolve for reading but are never offered for writing.
  function getStageOptions() {
    return Object.keys(STAGE_CONFIG).map(function (value) {
      return { value: value, label: STAGE_CONFIG[value].label };
    });
  }

  // ── Export (universal) ──────────────────────────────────────
  const api = {
    STAGE_CONFIG: STAGE_CONFIG,
    LEGACY_STAGE_MAP: LEGACY_STAGE_MAP,
    ROUTING_WINDOW_HOURS: ROUTING_WINDOW_HOURS,
    REMINDER_HOURS_BEFORE_EXPIRY: REMINDER_HOURS_BEFORE_EXPIRY,
    DEFAULT_TZ: DEFAULT_TZ,
    ONSITE_ADDITIONAL_HOURS: ONSITE_ADDITIONAL_HOURS,
    MAX_DRAFT_ROUNDS: MAX_DRAFT_ROUNDS,
    countDraftRounds: countDraftRounds,
    canHomeownerComment: canHomeownerComment,
    canAutoIssueFinal: canAutoIssueFinal,
    resolveStageKey: resolveStageKey,
    getStageConfig: getStageConfig,
    timeZoneForZip: timeZoneForZip,
    // Wall-clock primitives. Exported Aug 3 2026 for get-slots.js,
    // which builds consultation slots at a fixed local time on a
    // given date ("Wednesday 12:30 PM in the homeowner's zone").
    // Reimplementing the DST correction in a second file is how
    // two clocks end up an hour apart twice a year.
    partsInZone: partsInZone,
    wallTimeToInstant: wallTimeToInstant,
    isWeekendInZone: isWeekendInZone,
    addBusinessHours: addBusinessHours,
    // Exported so qpo.html / qpo-detail.html can render a deadline that
    // matches the stored one exactly, without a second implementation.
    clampToWakingHours: clampToWakingHours,
    subtractBusinessHours: subtractBusinessHours,
    clockHoursForStage: clockHoursForStage,
    computeExpiresAt: computeExpiresAt,
    computeReminderTimes: computeReminderTimes,
    isHomeownerCourt: isHomeownerCourt,
    isArchitectCourt: isArchitectCourt,
    getStageOptions: getStageOptions,
    // Next-move headline (locked 9–10 Sep 2026). See nextMove() above.
    formatDeadline: formatDeadline,
    nextMove: nextMove,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;          // Node (Netlify Functions)
  } else if (root) {
    root.StageConfig = api;        // Browser (window.StageConfig)
  }
})(typeof window !== 'undefined' ? window : this);