// ══════════════════════════════════════════════════════════════
// STAGE-EXPIRY-SWEEP.JS — Netlify Scheduled Function (cron)
// ══════════════════════════════════════════════════════════════
// Enforces qpo_stage_expires_at on clone deals — the thing nothing
// else does. get-consultation-status.js only fires when the HOMEOWNER
// loads their page, which a no-show by definition isn't doing, so
// expired scheduling clocks sat unenforced (Taylor Lee: 47 days).
//
// V1 SCOPE — homeowner-court scheduling-discovery ONLY.
//   A homeowner who was sent a scheduling link and never booked. The
//   architect accepted, the 36h clock ran out, no consultation ever
//   happened. Per the locked model this is NOT an archive: it never
//   became a consultation, so it's nothing the architect needs to
//   track. It is WIPED from the architect's view and the homeowner
//   gets a "file closed — start fresh" email.
//
//   Wiped, precisely, means:
//     • qpo_trashed_by_architect = 'true'  (get-qpos.js hides these
//       from every architect view — inbox, consultations, clients,
//       archive)
//     • qpo_scheduling_expired_at stamped  (durable funnel record;
//       the deal leaves the UI but the reception is still countable)
//     • qpo_status LEFT ALONE ('scheduling') — never flipped to
//       declined/archived, so it can't leak into archive routing
//     • homeowner emailed: scheduling-window-closed
//
// DELIBERATELY OUT OF V1:
//   • Architect-court expiries (preparing-draft auto-send,
//     issuing-final-contract escalate). Those need the two-phase
//     contract surface built first; declared in stage-config, not
//     yet firing. A later version handles them.
//   • Other homeowner-court stages (draft-under-review,
//     awaiting-signature). Those ARE post-consultation, so they
//     archive rather than wipe, with different copy. Added when the
//     contract flow ships.
//
// GUARDS (why this can't eat Shifra):
//   Acts on a deal ONLY when ALL hold:
//     • qpo_workflow_stage === 'scheduling-discovery'
//     • qpo_status === 'scheduling'   (Shifra is 'confirmed' → skipped)
//     • qpo_stage_expires_at is in the PAST (Shifra's is future → skipped)
//     • not already trashed, not already stamped expired
//   Status AND expiry must both agree. A deal whose stage drifted but
//   whose status or clock says otherwise is left untouched.
//
// Calculator Backend repo ONLY (SDK-free; raw fetch + token).
// Schedule via netlify.toml — see the block at the bottom of this file.
// ══════════════════════════════════════════════════════════════

const { sendNotification } = require('./send-notification');
const StageConfig = require('./stage-config');

// One nudge, this far before the clock runs out. Mirrors
// REMINDER_HOURS_BEFORE_EXPIRY in stage-config.
const REMIND_HOURS_BEFORE = 12;

// ── The halfway touch ───────────────────────────────────────
// scheduling-discovery runs 36 business hours and had exactly one
// nudge, at T-12. That is backwards relative to everything else: the
// pre-QPO idle ladder gives four touches to a homeowner with nothing
// at stake yet, while this one — who has a real architect holding
// real calendar slots — got one, and it arrives with two-thirds of
// the window already gone.
//
// 18 business hours in is the halfway mark. Two touches on a 36-hour
// window is the right density; three would be noise.
//
// This is also the last comfortable moment to say what booking
// involves, so it carries the forward-looking disclosure — the $199
// hold and the site-visit pick — rather than letting the scheduling
// modal be the first mention.
const HALFWAY_HOURS_IN = 18;

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN || process.env.HUBSPOT_ACCESS_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects/deals';
const authHeaders = {
  Authorization: `Bearer ${HUBSPOT_TOKEN}`,
  'Content-Type': 'application/json',
};

const firstNameOf = (name) => (name || '').trim().split(/\s+/)[0] || 'there';

// Parse a HubSpot datetime (epoch-ms string or ISO) to ms, or null.
function toMs(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) { const n = Number(s); return Number.isFinite(n) ? n : null; }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

async function runStageSweep() {
  const now = Date.now();

  // Pull scheduling-discovery clones that haven't been trashed yet. The
  // status + expiry guards are applied in-loop rather than in the query so
  // the skip reasons can be logged (and so a near-miss like Shifra is
  // visibly skipped, not silently filtered).
  const searchRes = await fetch(`${HS}/search`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      filterGroups: [{
        filters: [
          { propertyName: 'qpo_workflow_stage', operator: 'EQ', value: 'scheduling-discovery' },
          { propertyName: 'qpo_scheduling_expired_at', operator: 'NOT_HAS_PROPERTY' },
                    // Closed by the homeowner (3 Oct 2026). Already wiped, so they
          // would otherwise sit in this search as a skip every hour and
          // crowd the 100-result page.
          { propertyName: 'qpo_sched_not_now_at', operator: 'NOT_HAS_PROPERTY' },
        ],
      }],
      properties: [
        'qpo_workflow_stage', 'qpo_status', 'qpo_stage_expires_at',
        'qpo_homeowner_email', 'qpo_homeowner_name', 'qpo_matched_architect',
        'qpo_trashed_by_architect', 'qpo_scheduling_expired_at',
        // qpo_source_deal_id was referenced by the close-file email but
        // never fetched, so every 'Choose Your Time' link pointed at the
        // CLONE instead of the homeowner's own QPO.
        'qpo_source_deal_id',
        'qpo_homeowner_zip', 'qpo_scheduling_reminder_sent_at',
        'qpo_scheduling_halfway_sent_at', 'qpo_stage_entered_at',
      ],
      limit: 100,
    }),
  });

  if (!searchRes.ok) {
    console.error('stage-sweep: search failed', searchRes.status, await searchRes.text());
    return { statusCode: 500, body: 'search failed' };
  }

  const { results = [] } = await searchRes.json();
  let wiped = 0, skipped = 0, reminded = 0;

  for (const deal of results) {
    const p = deal.properties || {};

    // ── Guards. All must hold, or skip (logged). ──────────────
    if (p.qpo_workflow_stage !== 'scheduling-discovery') { skipped++; continue; }

    // Status must still be 'scheduling'. A 'confirmed' deal (Shifra) means
    // a consultation was booked — the stage field is stale, not the truth.
    if (p.qpo_status !== 'scheduling') {
      console.log(`stage-sweep: skip ${deal.id} (${p.qpo_homeowner_name}) — status is '${p.qpo_status}', not 'scheduling'`);
      skipped++;
      continue;
    }

    const expiresMs = toMs(p.qpo_stage_expires_at);
    if (expiresMs === null) {
      console.log(`stage-sweep: skip ${deal.id} — no expiry stamped`);
      skipped++;
      continue;
    }
    // ── Still inside the window: reminder territory ───────────
    // The homeowner got one email when the architect accepted and then
    // silence. This is the single nudge before the clock runs out.
    if (now <= expiresMs) {
      const alreadySent = !!p.qpo_scheduling_reminder_sent_at;
      const trashed = p.qpo_trashed_by_architect === 'true';

      if (!alreadySent && !trashed) {
        const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);

        // Walk BACK through business hours from the stored expiry rather
        // than subtracting 12 raw hours. A raw subtraction can land in the
        // weekend hole — a Monday 06:00 expiry would remind at Sunday
        // 18:00, which is not a time that exists in this system.
        let remindAtMs = null;
        try {
          remindAtMs = StageConfig
            .subtractBusinessHours(new Date(expiresMs), REMIND_HOURS_BEFORE, tz)
            .getTime();
        } catch (err) {
          console.error(`stage-sweep: reminder time failed for ${deal.id}`, err.message);
        }

        if (remindAtMs !== null && now >= remindAtMs) {
          const sent = await sendSchedulingReminder(deal.id, p, expiresMs);
          if (sent) {
            reminded++;
            continue;
          }
        }

        // ── Halfway touch ───────────────────────────────────
        // Walked BACK from the expiry, not forward from entry: the
        // expiry is the value actually stored, and deriving from it
        // means the two touches can never drift apart if the window
        // length changes. 36 - 18 = 18 business hours before expiry.
        //
        // Guarded on the T-12 stamp as well as its own. If a deal is
        // seen for the first time already inside the last 12 hours,
        // the T-12 nudge fires above and this one must not follow it
        // minutes later with a cheerier version of the same message.
        if (!p.qpo_scheduling_halfway_sent_at && !p.qpo_scheduling_reminder_sent_at
            && remindAtMs !== null && now < remindAtMs) {
          let halfwayMs = null;
          try {
            halfwayMs = StageConfig
              .subtractBusinessHours(new Date(expiresMs), HALFWAY_HOURS_IN, tz)
              .getTime();
          } catch (err) {
            console.error(`stage-sweep: halfway time failed for ${deal.id}`, err.message);
          }

          if (halfwayMs !== null && now >= halfwayMs) {
            const sent = await sendSchedulingHalfway(deal.id, p, expiresMs, tz);
            if (sent) {
              reminded++;
              continue;
            }
          }
        }
      }

      skipped++;
      continue;  // not yet expired (Shifra: future)
    }

    if (p.qpo_trashed_by_architect === 'true') { skipped++; continue; }
    if (p.qpo_scheduling_expired_at) { skipped++; continue; }

    // ── Wipe from the architect's view + durable funnel stamp ──
    // NOT an archive, and qpo_status is left as 'scheduling' so nothing
    // downstream routes it into declined/archive views.
    try {
      const patchRes = await fetch(`${HS}/${deal.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          properties: {
            qpo_trashed_by_architect: 'true',
            qpo_scheduling_expired_at: new Date(now).toISOString(),
            qpo_close_reason: 'scheduling-window-expired',
          },
        }),
      });
      if (!patchRes.ok) {
        console.error(`stage-sweep: patch ${deal.id} failed`, patchRes.status, await patchRes.text());
        continue;
      }
    } catch (err) {
      console.error(`stage-sweep: patch ${deal.id} threw`, err.message);
      continue;
    }

    // ── Close-file email to the homeowner (best-effort) ───────
    // "The architect has closed this file" — the ending is on the
    // architect (they accepted, the link went out, the clock ran), not a
    // rejection of the homeowner. Invites a fresh QPO to start over.
    const email = (p.qpo_homeowner_email || '').trim();
    if (email) {
      try {
        await sendNotification('scheduling-window-closed', email, {
          firstName: firstNameOf(p.qpo_homeowner_name),
          qpoDealId: p.qpo_source_deal_id || deal.id,
        });
      } catch (e) {
        console.error(`stage-sweep: email ${email} failed`, e.message);
      }
    }

    console.log(`stage-sweep: wiped ${deal.id} (${p.qpo_homeowner_name}) — scheduling window expired ${new Date(expiresMs).toISOString()}`);
    wiped++;
  }

  console.log(`stage-sweep: scanned ${results.length} | reminded ${reminded} | wiped ${wiped} | skipped ${skipped}`);
  return { statusCode: 200, body: `reminded:${reminded} wiped:${wiped} skipped:${skipped}` };
}

// ── The halfway nudge ───────────────────────────────────────
// Same send-then-stamp ordering as the T-12 reminder below, and for
// the same reason: stamping first would swallow a failed send
// permanently.
async function sendSchedulingHalfway(dealId, p, expiresMs, tz) {
  const email = (p.qpo_homeowner_email || '').trim();
  if (!email) return false;

  const arch = await lookupArchitect((p.qpo_matched_architect || '').trim());

  // The nominal figure, not a live computation. This fires the first
  // hourly pass at or after the halfway mark, so the real remainder is
  // HALFWAY_HOURS_IN minus at most an hour — and the copy says "about".
  //
  // BUSINESS hours, which is the whole point of quoting a number here.
  // Telling someone on a Friday that they have 18 hours, when what they
  // actually have is until Tuesday, is the kind of false urgency that
  // teaches people to ignore everything we send.
  const hoursLeft = HALFWAY_HOURS_IN;

  try {
    await sendNotification('scheduling-halfway', email, {
      firstName: firstNameOf(p.qpo_homeowner_name),
      architectName: arch.name,
      architectFirm: arch.firm,
      expiryLabel: new Intl.DateTimeFormat('en-US', {
        timeZone: tz, weekday: 'long', month: 'long', day: 'numeric',
        hour: 'numeric', minute: '2-digit',
      }).format(new Date(expiresMs)),
      hoursLeft,
      qpoDealId: p.qpo_source_deal_id || dealId,
    });
  } catch (err) {
    console.error(`stage-sweep: halfway email ${email} failed`, err.message);
    return false;
  }

  try {
    const r = await fetch(`${HS}/${dealId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        properties: { qpo_scheduling_halfway_sent_at: new Date().toISOString() },
      }),
    });
    if (!r.ok) {
      console.error(`stage-sweep: halfway STAMP ${dealId} failed ${r.status} — may re-send`);
    }
  } catch (err) {
    console.error(`stage-sweep: halfway stamp ${dealId} threw`, err.message);
  }

  console.log(`stage-sweep: halfway nudge sent for ${dealId}`);
  return true;
}

// ── The scheduling nudge ────────────────────────────────────
// Send FIRST, stamp SECOND. Stamping first would swallow a failed send
// permanently; this way a failure is retried on the next hourly pass.
// The cost of that ordering is a possible duplicate if the stamp fails
// after the mail goes — bounded, loud in the log, and the better trade.
async function sendSchedulingReminder(dealId, p, expiresMs) {
  const email = (p.qpo_homeowner_email || '').trim();
  if (!email) return false;

  const arch = await lookupArchitect((p.qpo_matched_architect || '').trim());

  try {
    await sendNotification('reminder-scheduling-discovery', email, {
      firstName: firstNameOf(p.qpo_homeowner_name),
      architectName: arch.name,
      architectFirm: arch.firm,
      expiresAt: new Date(expiresMs).toISOString(),
      qpoDealId: p.qpo_source_deal_id || dealId,
      timeZone: StageConfig.timeZoneForZip(p.qpo_homeowner_zip),
    });
  } catch (err) {
    console.error(`stage-sweep: reminder email ${email} failed`, err.message);
    return false;
  }

  try {
    const r = await fetch(`${HS}/${dealId}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        properties: { qpo_scheduling_reminder_sent_at: new Date().toISOString() },
      }),
    });
    if (!r.ok) {
      console.error(`stage-sweep: reminder STAMP ${dealId} failed`, r.status, await r.text(),
        '— this deal may be reminded again next pass');
    }
  } catch (err) {
    console.error(`stage-sweep: reminder STAMP ${dealId} threw`, err.message);
  }

  console.log(`stage-sweep: reminded ${dealId} (${p.qpo_homeowner_name}) — window closes ${new Date(expiresMs).toISOString()}`);
  return true;
}

// ── Auto-issue at T-0 ───────────────────────────────────────
// Calls update-qpo rather than reimplementing the issue. Everything that
// makes a contract valid — the terms gate, the fee guards, the retainer
// snapshot, the prose freeze, the architect's signature stamp — stays in
// one file, so the automatic path and the architect's own click cannot
// produce different documents.
//
// autoIssue:true is the consent marker. It asserts nothing new: the
// architect affirmed the same terms at send-draft, and the draft they
// wrote is what issues.
const UPDATE_QPO_URL =
  (process.env.FUNCTIONS_BASE_URL || process.env.URL || 'https://app.scopifyapp.com')
  + '/.netlify/functions/update-qpo';

async function autoIssueFinal(dealId) {
  try {
    const r = await fetch(UPDATE_QPO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId,
        action: 'issue-final-contract',
        data: { autoIssue: true },
      }),
    });
    if (r.ok) return { ok: true };
    let reason = `HTTP ${r.status}`;
    try {
      const body = await r.json();
      if (body && body.error) reason = body.error;
    } catch (e) { /* non-JSON body; the status is the reason */ }
    return { ok: false, reason };
  } catch (err) {
    // A network failure is NOT a gate refusal. Say so, so the log does not
    // read as though the contract itself was rejected.
    return { ok: false, reason: `could not reach update-qpo: ${err.message}` };
  }
}

// ── The review-window pair ──────────────────────────────────
// Two independent nudges on one stage, each with its own stamp. One
// shared stamp would mean the earlier send suppresses the later one.
//
// SEND FIRST, STAMP SECOND — the same trade sendSchedulingReminder makes.
// Stamping first swallows a failed send permanently; this way a failure
// retries next pass. The cost is a possible duplicate if the stamp fails
// after the mail goes, which is bounded, loud in the log, and far better
// than the silence this function exists to end.
//
// Both can fire in one pass if the sweep was down through both marks.
// That is correct: each is still true when it arrives.
async function sendDraftReviewNudges(dealId, p, expiresMs, now) {
  const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);

  // Whose move is it. A homeowner turn last means their points are
  // outstanding and the architect owes a reply; an architect turn last —
  // or an empty thread — means the ball is the homeowner's. Accurate
  // enough for both emails without per-entry disposition tracking.
  let lastTurn = null;
  if (p.qpo_draft_comments) {
    try {
      lastTurn = StageConfig.lastTurnAuthor(JSON.parse(p.qpo_draft_comments));
    } catch (e) {
      // An unreadable thread is not a reason to skip the warning. The
      // window is closing either way; the copy just degrades to neutral.
      console.error(`contract-sweep: unparseable thread on ${dealId}`);
    }
  }

  const markMs = (hoursBefore) => {
    try {
      return StageConfig
        .subtractBusinessHours(new Date(expiresMs), hoursBefore, tz)
        .getTime();
    } catch (err) {
      console.error(`contract-sweep: nudge time failed for ${dealId}`, err.message);
      return null;
    }
  };

  const expiresAtIso = new Date(expiresMs).toISOString();
  let sent = false;

  // ── T-24, homeowner ───────────────────────────────────────
  const hoMark = markMs(DRAFT_HOMEOWNER_REMIND_HOURS_BEFORE);
  const hoEmail = (p.qpo_homeowner_email || '').trim();
  if (hoMark !== null && now >= hoMark && !p.qpo_draft_homeowner_nudged_at && hoEmail) {
    const arch = await lookupArchitect((p.qpo_matched_architect || '').trim());
    try {
      await sendNotification('homeowner-draft-nudge', hoEmail, {
        firstName: firstNameOf(p.qpo_homeowner_name),
        architectName: arch.name,
        architectFirm: arch.firm,
        cloneDealId: dealId,
        expiresAt: expiresAtIso,
        timeZone: tz,
        awaitingArchitect: lastTurn === 'homeowner',
      });
      sent = true;
      if (!await patchDeal(dealId, { qpo_draft_homeowner_nudged_at: new Date(now).toISOString() })) {
        console.error(`contract-sweep: homeowner nudge STAMP ${dealId} failed — may re-send next pass`);
      }
      console.log(`contract-sweep: nudged homeowner ${dealId} — review closes ${expiresAtIso}`);
    } catch (e) {
      console.error(`contract-sweep: homeowner nudge ${hoEmail} failed`, e.message);
    }
  }

  // ── T-12, architect ───────────────────────────────────────
  const arMark = markMs(DRAFT_ARCHITECT_REMIND_HOURS_BEFORE);
  const arEmail = (p.qpo_matched_architect || '').trim();
  if (arMark !== null && now >= arMark && !p.qpo_draft_architect_nudged_at && arEmail) {
    try {
      await sendNotification('architect-draft-nudge', arEmail, {
        homeownerName: p.qpo_homeowner_name || 'Your homeowner',
        // An architect carrying several live drafts needs to know WHICH
        // one from the subject and heading alone.
        homeownerAddress: p.qpo_homeowner_address || '',
        expiresAt: expiresAtIso,
        timeZone: tz,
        commentsOutstanding: lastTurn === 'homeowner',
      });
      sent = true;
      if (!await patchDeal(dealId, { qpo_draft_architect_nudged_at: new Date(now).toISOString() })) {
        console.error(`contract-sweep: architect nudge STAMP ${dealId} failed — may re-send next pass`);
      }
      console.log(`contract-sweep: nudged architect ${dealId} — review closes ${expiresAtIso}`);
    } catch (e) {
      console.error(`contract-sweep: architect nudge ${arEmail} failed`, e.message);
    }
  }

  return sent;
}

// ── Architect display name (contact lookup) ─────────────────
// There is no association between a clone and the architect contact,
// so every notify needs this search. Falls back to the raw email.
async function lookupArchitect(email) {
  if (!email) return { name: '', firm: '' };
  try {
    const r = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
        properties: ['firstname', 'lastname', 'company'],
        limit: 1,
      }),
    });
    if (!r.ok) return { name: email, firm: '' };
    const { results = [] } = await r.json();
    const c = results[0]?.properties || {};
    const name = [c.firstname, c.lastname].filter(Boolean).join(' ').trim();
    return { name: name || email, firm: c.company || '' };
  } catch {
    return { name: email, firm: '' };
  }
}

async function patchDeal(id, properties) {
  const r = await fetch(`${HS}/${id}`, {
    method: 'PATCH', headers: authHeaders, body: JSON.stringify({ properties }),
  });
  if (!r.ok) {
    console.error(`stage-sweep: patch ${id} failed`, r.status, await r.text());
    return false;
  }
  return true;
}

// ══ PASS 2 — ROUTING EXPIRY ═══════════════════════════════════
// The architect's 36h accept/decline window. Previously enforced ONLY
// inside get-consultation-status.js, which runs when the HOMEOWNER loads
// their QPO page — so an architect who ignored a QPO left the homeowner
// staring at a stale countdown until they happened to return.
async function runRoutingSweep() {
  const now = Date.now();

  const res = await fetch(`${HS}/search`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      filterGroups: [{
        filters: [
          { propertyName: 'qpo_status', operator: 'EQ', value: 'consultation-requested' },
          { propertyName: 'qpo_routing_expires_at', operator: 'HAS_PROPERTY' },
        ],
      }],
      properties: [
        'qpo_status', 'qpo_routing_expires_at', 'qpo_source_deal_id',
        'qpo_homeowner_email', 'qpo_matched_architect',
      ],
      limit: 100,
    }),
  });

  if (!res.ok) {
    console.error('routing-sweep: search failed', res.status, await res.text());
    return 0;
  }

  const { results = [] } = await res.json();
  let declined = 0;
  const touchedSources = new Set();

  for (const deal of results) {
    const p = deal.properties || {};
    const expiresMs = toMs(p.qpo_routing_expires_at);
    if (expiresMs === null || now <= expiresMs) continue;

    if (!await patchDeal(deal.id, {
      qpo_status: 'declined',
      qpo_close_reason: 'architect-declined-routing',
    })) continue;

    const arch = await lookupArchitect(p.qpo_matched_architect);
    const email = (p.qpo_homeowner_email || '').trim();

    // remainingCount is resolved AFTER the write so the count the homeowner
    // reads reflects this decline, not the state one second earlier.
    let remaining = 0;
    if (p.qpo_source_deal_id) {
      touchedSources.add(p.qpo_source_deal_id);
      try {
        const sib = await fetch(`${HS}/search`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            filterGroups: [{
              filters: [
                { propertyName: 'qpo_source_deal_id', operator: 'EQ', value: p.qpo_source_deal_id },
                { propertyName: 'qpo_status', operator: 'EQ', value: 'consultation-requested' },
              ],
            }],
            properties: ['qpo_status'],
            limit: 10,
          }),
        });
        if (sib.ok) remaining = ((await sib.json()).results || []).length;
      } catch (e) {
        console.error('routing-sweep: sibling count failed', e.message);
      }
    }

    if (email) {
      try {
        await sendNotification('homeowner-declined', email, {
          architectName: arch.name,
          architectFirm: arch.firm,
          qpoDealId: p.qpo_source_deal_id || deal.id,
          remainingCount: remaining,
        });
      } catch (e) {
        console.error(`routing-sweep: email ${email} failed`, e.message);
      }
    }

    console.log(`routing-sweep: declined ${deal.id} (${p.qpo_matched_architect}) — window expired`);
    declined++;
  }

  console.log(`routing-sweep: scanned ${results.length} | declined ${declined} | sources touched ${touchedSources.size}`);
  return declined;
}

// ══ PASS 3 — POST-CONSULTATION HOMEOWNER COURT ════════════════
// draft-under-review  → archive. The homeowner went silent on a draft.
// awaiting-signature  → NUDGE at 12 business hours before expiry, then
//   ARCHIVE at expiry (Aug 2026; was nudge-only). The nudge is stamped so
//   it can't repeat hourly. Mike's manual "Couldn't Get to Final Contract"
//   remains available for offers he withdraws before the clock runs out.
const UNSIGNED_REASON     = "Homeowner didn't sign contract";
// Matches the qpo_archive_reason enumeration INTERNAL NAME already in the
// portal — verified against HubSpot, apostrophe included. HubSpot validates
// enumerations against the internal name and silently rejects the whole
// PATCH on a mismatch, so this string is not editable without changing the
// property definition too.
const BLOCKED_REASON      = "couldn't-get-to-final-contract";

// Business hours before expiry at which the signature nudge fires. Mirrors
// REMINDER_HOURS_BEFORE_EXPIRY in stage-config. With a 36-hour window this
// lands at hour 24.
const SIGN_REMIND_HOURS_BEFORE = 12;

// The review-window pair. The homeowner is warned FIRST and with more room:
// their move is the one that keeps the deal alive, and they are the party
// with no dashboard habit. The architect follows at T-12.
const DRAFT_HOMEOWNER_REMIND_HOURS_BEFORE = 24;
const DRAFT_ARCHITECT_REMIND_HOURS_BEFORE = 12;

async function runContractSweep() {
  const now = Date.now();

  const res = await fetch(`${HS}/search`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      filterGroups: [
        { filters: [{ propertyName: 'qpo_workflow_stage', operator: 'EQ', value: 'draft-under-review' }] },
        { filters: [{ propertyName: 'qpo_workflow_stage', operator: 'EQ', value: 'awaiting-signature' }] },
      ],
      properties: [
        'qpo_workflow_stage', 'qpo_status', 'qpo_stage_expires_at',
        'qpo_archived', 'qpo_signature_nudged_at', 'qpo_source_deal_id',
        'qpo_homeowner_email', 'qpo_homeowner_name', 'qpo_matched_architect',
        'qpo_homeowner_zip',
        // Search returns ONLY what is named here. An omitted custom property
        // comes back undefined with no error, which for a nudge stamp means
        // re-sending every hourly pass.
        'qpo_draft_homeowner_nudged_at', 'qpo_draft_architect_nudged_at',
        'qpo_draft_comments', 'qpo_homeowner_address',
        // The blocked-window trio. Same rule as the nudge stamps above:
        // omit one and it reads undefined, which restarts the window on
        // every pass and pings forever — the exact loop this replaces.
        'qpo_blocked_at', 'qpo_blocked_pinged_at', 'qpo_blocked_reason',
      ],
      limit: 100,
    }),
  });

  if (!res.ok) {
    console.error('contract-sweep: search failed', res.status, await res.text());
    return 0;
  }

  const { results = [] } = await res.json();
  let acted = 0;

  for (const deal of results) {
    const p = deal.properties || {};

    // Sparse booleans are evaluated in JS, never via NEQ — HubSpot's NEQ
    // drops records where the property is absent, which is most of them.
    if (p.qpo_archived === 'true') continue;
    if (p.qpo_status === 'converted') continue;

    const expiresMs = toMs(p.qpo_stage_expires_at);
    if (expiresMs === null) continue;

    // ── Still inside the window ───────────────────────────────
    // Two stages have pre-expiry beats. draft-under-review carries a pair
    // — the homeowner at T-24, the architect at T-12 — because the 72-hour
    // review is the longest window in the arc and used to run in silence:
    // a homeowner could ask real questions, get an answer they never
    // opened, and watch the draft archive without one word of warning.
    if (now <= expiresMs) {
      if (p.qpo_workflow_stage === 'draft-under-review') {
        if (await sendDraftReviewNudges(deal.id, p, expiresMs, now)) acted++;
        continue;
      }
      if (p.qpo_workflow_stage !== 'awaiting-signature') continue;
      if (p.qpo_signature_nudged_at) continue;

      // Walk BACK through business hours from the stored expiry. A raw
      // subtraction can land in the weekend hole, which is not a time
      // that exists in this system.
      const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
      let remindAtMs = null;
      try {
        remindAtMs = StageConfig
          .subtractBusinessHours(new Date(expiresMs), SIGN_REMIND_HOURS_BEFORE, tz)
          .getTime();
      } catch (err) {
        console.error(`contract-sweep: reminder time failed for ${deal.id}`, err.message);
        continue;
      }
      if (now < remindAtMs) continue;

      if (!await patchDeal(deal.id, { qpo_signature_nudged_at: new Date(now).toISOString() })) continue;

      const nemail = (p.qpo_homeowner_email || '').trim();
      if (nemail) {
        try {
          await sendNotification('homeowner-signature-nudge', nemail, {
            firstName: firstNameOf(p.qpo_homeowner_name),
            cloneDealId: deal.id,
          });
        } catch (e) {
          console.error(`contract-sweep: email ${nemail} failed`, e.message);
        }
      }
      console.log(`contract-sweep: nudged ${deal.id} — signature due soon`);
      acted++;
      continue;
    }

    if (p.qpo_workflow_stage === 'draft-under-review') {
      // THE COLLAPSE. The window closing no longer kills the deal — it
      // issues the draft as the final agreement, exactly as the T-24 and
      // T-12 nudges said it would. The homeowner's silence is consent to
      // the document as drafted; the architect's consent was given at
      // send-draft.
      //
      // Issued by CALLING update-qpo rather than reimplementing it here.
      // Every gate, the prose freeze, the signature stamp and the retainer
      // snapshot live in one place, so the automatic path and the
      // architect's own click cannot drift apart on a signable document.
      const issued = await autoIssueFinal(deal.id);
      if (issued.ok) {
        // Clear the blocked stamps on the way out. The deal leaves
        // draft-under-review so it stops matching this branch either way,
        // but a stale qpo_blocked_at left on a live contract would read as
        // a current problem to anyone looking at the record — and would
        // re-arm the window if the deal ever returned to this stage.
        if (p.qpo_blocked_at) {
          await patchDeal(deal.id, {
            qpo_blocked_at: '', qpo_blocked_pinged_at: '', qpo_blocked_reason: '',
          });
        }
        console.log(`contract-sweep: auto-issued ${deal.id} — review window closed`);
        acted++;
        continue;
      }

      // ── A gate refused: THE BLOCKED WINDOW ──────────────────
      // The deal STAYS in draft-under-review. It is not advanced into a
      // holding stage: a stage with its own clock, notifications and
      // expiry behaviour is a stage, not a shadow of one, and it would
      // have to be taught to stage-config, this sweep, the OS dropdown
      // and get-consultation-status. Frozen-with-a-flag is the same
      // behaviour for the price of three properties.
      //
      // What this replaces: a refusal used to write NOTHING. The deal kept
      // matching the query with an expiry still in the past, so the next
      // hourly pass found it unchanged, refused again, and re-sent this
      // same email — 24 a day, indefinitely, until someone noticed. The
      // stamps below are what make "twice" expressible at all; without a
      // record of the last send, hourly is the only cadence code can have.
      //
      // The window is a FRESH clock of the same length as the stage it is
      // stuck in (72 business hours), recomputed from qpo_blocked_at on
      // every pass rather than stored, so there is no third timestamp to
      // drift. Two pings across it: one now, one at the midpoint. Then the
      // deal is archived and BOTH parties are told.
      //
      // Auto-issue is still retried on every pass throughout. That is the
      // recovery path — an architect who fixes the condition has their
      // contract issue itself without touching anything.
      const stuckArch = (p.qpo_matched_architect || '').trim();
      const stuckEmail = (p.qpo_homeowner_email || '').trim();
      const blockHours = StageConfig.clockHoursForStage('draft-under-review') || 72;
      const blockedAtMs = toMs(p.qpo_blocked_at);

      // ── First refusal: open the window ──────────────────────
      if (blockedAtMs === null) {
        console.error(`contract-sweep: AUTO-ISSUE REFUSED ${deal.id} — ${issued.reason}`);
        const stampedAt = new Date(now).toISOString();
        if (!await patchDeal(deal.id, {
          qpo_blocked_at: stampedAt,
          qpo_blocked_pinged_at: stampedAt,
          // Truncated: HubSpot single-line text caps well below what a
          // stack-trace-flavoured reason can reach, and an over-length
          // value rejects the whole PATCH — which would leave the deal
          // unstamped and looping again.
          qpo_blocked_reason: String(issued.reason || '').slice(0, 250),
        })) continue;

        if (stuckArch) {
          try {
            await sendNotification('architect-final-blocked', stuckArch, {
              homeownerName: p.qpo_homeowner_name || 'Your homeowner',
              homeownerAddress: p.qpo_homeowner_address || '',
              reason: issued.reason,
            });
          } catch (e) {
            console.error(`contract-sweep: blocked email ${stuckArch} failed`, e.message);
          }
        }

        // THE HOMEOWNER HEARS SOMETHING. Their review window closed and
        // they are expecting a contract; the architect being the only one
        // told meant silence on the side that had been promised a
        // document. Deliberately vague about the cause — this is the
        // architect's to fix, not the homeowner's to chase.
        if (stuckEmail) {
          try {
            await sendNotification('homeowner-contract-delayed', stuckEmail, {
              firstName: firstNameOf(p.qpo_homeowner_name),
              cloneDealId: deal.id,
            });
          } catch (e) {
            console.error(`contract-sweep: delay email ${stuckEmail} failed`, e.message);
          }
        }
        acted++;
        continue;
      }

      // ── Window already open ─────────────────────────────────
      const tzB = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
      let blockEndsMs = null, midpointMs = null;
      try {
        blockEndsMs = StageConfig
          .addBusinessHours(new Date(blockedAtMs), blockHours, tzB).getTime();
        midpointMs = StageConfig
          .addBusinessHours(new Date(blockedAtMs), Math.round(blockHours / 2), tzB).getTime();
      } catch (err) {
        console.error(`contract-sweep: block window math failed for ${deal.id}`, err.message);
        continue;
      }

      // ── Window is up: archive, tell both sides ──────────────
      if (now >= blockEndsMs) {
        if (!await patchDeal(deal.id, {
          qpo_archived: 'true',
          qpo_archive_reason: BLOCKED_REASON,
          qpo_archived_at: new Date(now).toISOString(),
          qpo_close_reason: 'final-contract-blocked',
          // Clear the clock. A dead deal must never generate an expiry
          // email — the same rule archive-qpo follows.
          qpo_stage_expires_at: '',
        })) continue;

        if (stuckEmail) {
          try {
            await sendNotification('homeowner-contract-abandoned', stuckEmail, {
              firstName: firstNameOf(p.qpo_homeowner_name),
              qpoDealId: p.qpo_source_deal_id || deal.id,
            });
          } catch (e) {
            console.error(`contract-sweep: abandoned email ${stuckEmail} failed`, e.message);
          }
        }
        if (stuckArch) {
          try {
            await sendNotification('architect-blocked-archived', stuckArch, {
              homeownerName: p.qpo_homeowner_name || 'Your homeowner',
              homeownerAddress: p.qpo_homeowner_address || '',
              reason: p.qpo_blocked_reason || issued.reason,
            });
          } catch (e) {
            console.error(`contract-sweep: archived email ${stuckArch} failed`, e.message);
          }
        }
        console.log(`contract-sweep: archived ${deal.id} — blocked window closed`);
        acted++;
        continue;
      }

      // ── Second and final ping, at the midpoint ──────────────
      // One timestamp carries both sends: qpo_blocked_pinged_at starts
      // equal to qpo_blocked_at, so "has the midpoint been pinged" is just
      // "is the last ping older than the midpoint". No counter to keep in
      // step with the sends.
      const pingedMs = toMs(p.qpo_blocked_pinged_at) || blockedAtMs;
      if (now >= midpointMs && pingedMs < midpointMs) {
        if (!await patchDeal(deal.id, {
          qpo_blocked_pinged_at: new Date(now).toISOString(),
        })) continue;

        if (stuckArch) {
          try {
            await sendNotification('architect-final-blocked', stuckArch, {
              homeownerName: p.qpo_homeowner_name || 'Your homeowner',
              homeownerAddress: p.qpo_homeowner_address || '',
              reason: p.qpo_blocked_reason || issued.reason,
              // Turns the copy from a notice into a final warning, with
              // the date the file closes.
              finalNotice: true,
              expiresAt: new Date(blockEndsMs).toISOString(),
              timeZone: tzB,
            });
          } catch (e) {
            console.error(`contract-sweep: final-notice email ${stuckArch} failed`, e.message);
          }
        }
        console.log(`contract-sweep: final notice ${deal.id} — blocked window half spent`);
        acted++;
      }
      continue;
    }

    // ── Window is up. The offer expires; the deal is archived. ──
    // The architect can re-issue. What expires is the construction
    // pricing, which is the thing that actually goes stale.
    if (p.qpo_workflow_stage === 'awaiting-signature') {
      const written = await patchDeal(deal.id, {
        qpo_archived: 'true',
        qpo_archive_reason: UNSIGNED_REASON,
        qpo_archived_at: new Date(now).toISOString(),
        qpo_close_reason: 'signature-window-expired',
      });
      if (!written) continue;

      const email = (p.qpo_homeowner_email || '').trim();
      if (email) {
        try {
          await sendNotification('homeowner-signature-expired', email, {
            firstName: firstNameOf(p.qpo_homeowner_name),
            cloneDealId: deal.id,
          });
        } catch (e) {
          console.error(`contract-sweep: email ${email} failed`, e.message);
        }
      }

      const arch2 = (p.qpo_matched_architect || '').trim();
      if (arch2) {
        try {
          await sendNotification('architect-signature-expired', arch2, {
            homeownerName: p.qpo_homeowner_name || 'Your homeowner',
          });
        } catch (e) {
          console.error(`contract-sweep: email ${arch2} failed`, e.message);
        }
      }

      console.log(`contract-sweep: archived ${deal.id} — signature window expired`);
      acted++;
    }
  }

  console.log(`contract-sweep: scanned ${results.length} | acted ${acted}`);
  return acted;
}

// ══ PASS 4 — ARCHITECT COURT ══════════════════════════════════
// The half of the arc nothing has ever enforced. Both architect beats
// were declared in stage-config and never fired, so an architect who
// accepted and went quiet stranded the homeowner indefinitely.
//
// preparing-draft        → AUTO-SEND. Ships the non-binding draft (no
//                          signature capability) and flips to
//                          draft-under-review. Skipped while the draft
//                          is dirty — never ship mid-edit; the next
//                          hourly pass catches it once the save lands.
//
// issuing-final-contract → AUTO-ISSUE behind StageConfig.canAutoIssueFinal,
//                          else ESCALATE. An architect who answered every
//                          comment already authored the document; issuing
//                          is delivery. Any gate miss falls through to
//                          escalate, which notifies both parties and
//                          leaves the stage alone.
//
// Escalate does NOT flip the stage, so it would repeat hourly without
// qpo_escalated_at. Auto-send and auto-issue both flip out of the query,
// so neither needs a stamp.
const ARCHITECT_STAGES = ['preparing-draft', 'issuing-final-contract'];

// Last homeowner turn on the draft thread. kind:'revision' entries are
// system-generated and transparent to the round counter — treating one
// as a homeowner comment would block auto-issue on an entry the
// homeowner never wrote.
function lastHomeownerCommentAt(raw) {
  if (!raw) return null;
  let thread;
  try {
    thread = JSON.parse(raw);
    if (!Array.isArray(thread)) return null;
  } catch (e) {
    // Unparseable thread: refuse to auto-issue rather than assume there
    // is nothing outstanding. Returning "now" fails the gate closed.
    console.error('architect-sweep: unparseable qpo_draft_comments — failing gate closed');
    return Date.now();
  }
  let latest = null;
  for (const e of thread) {
    if (!e || e.author !== 'homeowner') continue;
    if (e.kind === 'revision') continue;
    const at = toMs(e.at);
    if (at !== null && (latest === null || at > latest)) latest = at;
  }
  return latest;
}

async function runArchitectSweep() {
  const now = Date.now();

  const res = await fetch(`${HS}/search`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      // One filterGroup per stage — groups OR, filters within a group AND.
      filterGroups: ARCHITECT_STAGES.map((s) => ({
        filters: [{ propertyName: 'qpo_workflow_stage', operator: 'EQ', value: s }],
      })),
      properties: [
        'qpo_workflow_stage', 'qpo_status', 'qpo_stage_expires_at', 'qpo_archived',
        'qpo_source_deal_id', 'qpo_homeowner_email', 'qpo_homeowner_name',
        'qpo_homeowner_zip', 'qpo_matched_architect', 'qpo_onsite_required',
        'qpo_draft_dirty', 'qpo_fee_rate', 'qpo_payment_url',
        'qpo_comments_dispositioned_at', 'qpo_draft_comments', 'qpo_escalated_at',
        // Homeowner lights (3 Nov 2026): the preparing-draft auto-send waits on them.
        'qpo_discovery_held_at', 'qpo_slot_start_at',
        'qpo_homeowner_light', 'qpo_architect_light_decision',
      ],
      limit: 100,
    }),
  });

  if (!res.ok) {
    console.error('architect-sweep: search failed', res.status, await res.text());
    return 0;
  }

  const { results = [] } = await res.json();
  let acted = 0;

  for (const deal of results) {
    const p = deal.properties || {};

    // Sparse booleans evaluated in JS, never via NEQ.
    if (p.qpo_archived === 'true') continue;
    if (p.qpo_status === 'converted') continue;

    const expiresMs = toMs(p.qpo_stage_expires_at);
    if (expiresMs === null || now <= expiresMs) continue;

    const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
    const email = (p.qpo_homeowner_email || '').trim();
    const arch = (p.qpo_matched_architect || '').trim();

    // ── preparing-draft → auto-send ─────────────────────────────
    if (p.qpo_workflow_stage === 'preparing-draft') {
      // ── Light gate (3 Nov 2026) ─────────────────────────────
      // The window closed with no green and no Pursue. Yellow or red with
      // no decision closes as a Pass: no charge, and the homeowner is told.
      // No answer at all is left for PASS 5, which lights it yellow first
      // — so the architect always gets the chance to see it.
      const verdict = lightVerdict(p);
      if (verdict === 'free') continue;   // already passed; archive is in flight
      if (verdict === 'pending') {
        if (p.qpo_homeowner_light) {
          if (await closeAsPass(deal.id, p)) acted++;
        } else {
          console.log(`architect-sweep: hold ${deal.id} — waiting on the homeowner's light`);
        }
        continue;
      }
      if (p.qpo_draft_dirty === 'true') {
        console.log(`architect-sweep: hold ${deal.id} — draft dirty, retry next pass`);
        continue;
      }

      const nextExpiry = StageConfig.computeExpiresAt('draft-under-review', new Date(now), tz);
      const written = await patchDeal(deal.id, {
        qpo_workflow_stage: 'draft-under-review',
        // Epoch ms — matches the write format in update-qpo.js and
        // get-consultation-status.js. An ISO string here leaves the same
        // property in two formats depending on which path fired.
        qpo_stage_expires_at: nextExpiry ? String(new Date(nextExpiry).getTime()) : '',
      });
      if (!written) continue;

      if (email) {
        try {
          await sendNotification('homeowner-draft-auto-sent', email, {
            firstName: firstNameOf(p.qpo_homeowner_name),
            cloneDealId: deal.id,
            qpoDealId: p.qpo_source_deal_id || deal.id,
          });
        } catch (e) {
          console.error(`architect-sweep: email ${email} failed`, e.message);
        }
      }
      if (arch) {
        try {
          await sendNotification('architect-draft-auto-sent', arch, {
            homeownerName: p.qpo_homeowner_name || 'Your homeowner',
            cloneDealId: deal.id,
          });
        } catch (e) {
          console.error(`architect-sweep: email ${arch} failed`, e.message);
        }
      }

      console.log(`architect-sweep: auto-sent ${deal.id} — preparing-draft expired`);
      acted++;
      continue;
    }

    // ── issuing-final-contract → auto-issue or escalate ─────────
    if (p.qpo_workflow_stage === 'issuing-final-contract') {
      const canIssue = StageConfig.canAutoIssueFinal({
        draftDirty: p.qpo_draft_dirty,
        feeRate: p.qpo_fee_rate,
        paymentUrl: p.qpo_payment_url,
        dispositionedAt: p.qpo_comments_dispositioned_at,
        lastHomeownerCommentAt: lastHomeownerCommentAt(p.qpo_draft_comments),
      });

      if (canIssue) {
        const nextExpiry = StageConfig.computeExpiresAt('awaiting-signature', new Date(now), tz);
        const written = await patchDeal(deal.id, {
          qpo_workflow_stage: 'awaiting-signature',
          qpo_stage_expires_at: nextExpiry ? String(new Date(nextExpiry).getTime()) : '',
          // Freezes the contract for both renderers. ContractRender reads
          // this to decide frozen state — without it an issued contract
          // still renders editable on the architect side.
          qpo_final_issued_at: new Date(now).toISOString(),
        });
        if (!written) continue;

        if (email) {
          try {
            await sendNotification('homeowner-final-contract-issued', email, {
              firstName: firstNameOf(p.qpo_homeowner_name),
              cloneDealId: deal.id,
            });
          } catch (e) {
            console.error(`architect-sweep: email ${email} failed`, e.message);
          }
        }
        if (arch) {
          try {
            await sendNotification('architect-final-auto-issued', arch, {
              homeownerName: p.qpo_homeowner_name || 'Your homeowner',
              cloneDealId: deal.id,
            });
          } catch (e) {
            console.error(`architect-sweep: email ${arch} failed`, e.message);
          }
        }

        console.log(`architect-sweep: auto-issued ${deal.id} — all gates passed`);
        acted++;
        continue;
      }

      // ── escalate ──────────────────────────────────────────────
      // Never auto-issues a signable document. Stage is left alone, so
      // the stamp is the only thing stopping an hourly repeat.
      if (p.qpo_escalated_at) continue;
      if (!await patchDeal(deal.id, { qpo_escalated_at: new Date(now).toISOString() })) continue;

      if (email) {
        try {
          await sendNotification('homeowner-contract-stalled', email, {
            firstName: firstNameOf(p.qpo_homeowner_name),
            qpoDealId: p.qpo_source_deal_id || deal.id,
          });
        } catch (e) {
          console.error(`architect-sweep: email ${email} failed`, e.message);
        }
      }
      if (arch) {
        try {
          await sendNotification('architect-contract-stalled', arch, {
            homeownerName: p.qpo_homeowner_name || 'Your homeowner',
            cloneDealId: deal.id,
          });
        } catch (e) {
          console.error(`architect-sweep: email ${arch} failed`, e.message);
        }
      }

      console.log(`architect-sweep: escalated ${deal.id} — auto-issue gates not met`);
      acted++;
    }
  }

  console.log(`architect-sweep: scanned ${results.length} | acted ${acted}`);
  return acted;
}

// ══ HOMEOWNER LIGHTS — MIRRORED RULES (3 Nov 2026) ═════════════
// Same rules in set-light.js, update-qpo.js (both sites),
// architect-billing.js and billing-plan.js (both sites).
const LIGHT_PASS_REASON = 'Passed after the consultation';   // = update-qpo.js
const LIGHT_REMIND_BUSINESS_HOURS = 2;
const LIGHT_DEFAULT_AFTER_MS = 24 * 60 * 60 * 1000;
function lightsEpoch() {
  const ms = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
  return Number.isFinite(ms) ? ms : null;
}
function lightsApply(p) {
  const epoch = lightsEpoch();
  if (!epoch) return false;
  const at = toMs(p.qpo_discovery_held_at) || toMs(p.qpo_slot_start_at);
  return at !== null && at >= epoch;
}
function lightVerdict(p) {
  if (!lightsApply(p)) return 'counts';
  const decision = p.qpo_architect_light_decision || '';
  if (decision === 'pass') return 'free';
  if (decision === 'pursue') return 'counts';
  if (p.qpo_homeowner_light === 'green') return 'counts';
  return 'pending';
}

// Live siblings on the same source QPO, for the homeowner's email.
async function remainingSiblings(dealId, sourceDealId) {
  if (!sourceDealId) return 0;
  try {
    const r = await fetch(`${HS}/search`, {
      method: 'POST', headers: authHeaders,
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: 'qpo_source_deal_id', operator: 'EQ', value: sourceDealId }] }],
        properties: ['qpo_status', 'qpo_archived'],
        limit: 20,
      }),
    });
    if (!r.ok) return 0;
    const { results = [] } = await r.json();
    return results.filter(d => d.id !== String(dealId)
      && d.properties.qpo_archived !== 'true'
      && !['declined', 'archived', 'converted'].includes(d.properties.qpo_status)).length;
  } catch { return 0; }
}

// The drafting window closed on a yellow or red the architect never
// answered. Same result as clicking Pass — the same archive props, the
// same homeowner email update-qpo.js sends — plus a line to the architect,
// who did not click anything and should know why the card went away.
async function closeAsPass(dealId, p) {
  const written = await patchDeal(dealId, {
    qpo_archived: 'true',
    qpo_archived_at: Date.now(),
    qpo_archive_reason: LIGHT_PASS_REASON,
    qpo_stage_expires_at: '',
    qpo_architect_light_decision: 'pass',
  });
  if (!written) return false;

  const email = (p.qpo_homeowner_email || '').trim();
  const archEmail = (p.qpo_matched_architect || '').trim();
  if (email) {
    try {
      const arch = await lookupArchitect(archEmail);
      await sendNotification('homeowner-architect-withdrew', email, {
        firstName: firstNameOf(p.qpo_homeowner_name),
        architectName: arch.name,
        architectFirm: arch.firm,
        qpoDealId: p.qpo_source_deal_id || dealId,
        remainingCount: await remainingSiblings(dealId, p.qpo_source_deal_id),
        hadContract: false,
        reason: LIGHT_PASS_REASON,
      });
    } catch (e) {
      console.error(`light-sweep: email ${email} failed`, e.message);
    }
  }
  if (archEmail) {
    try {
      await sendNotification('architect-light-closed', archEmail, {
        homeownerName: p.qpo_homeowner_name || '',
        light: p.qpo_homeowner_light || 'yellow',
      });
    } catch (e) {
      console.error(`light-sweep: email ${archEmail} failed`, e.message);
    }
  }
  console.log(`light-sweep: closed ${dealId} as a pass — ${p.qpo_homeowner_light} with no decision`);
  return true;
}

// ══ PASS 5 — HOMEOWNER LIGHTS ══════════════════════════════════
// Consultations held, under the lights, with no answer from the homeowner.
//   2 business hours after the call → one reminder to the homeowner.
//   24 hours after the call         → treated as yellow, reason "no answer",
//                                     and the architect is told so they can
//                                     choose Pursue or Pass.
// Hourly, like every other pass, so both land within the hour.
async function runLightSweep() {
  if (!lightsEpoch()) return 0;
  const now = Date.now();
  const res = await fetch(`${HS}/search`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      filterGroups: [{ filters: [
        { propertyName: 'qpo_workflow_stage', operator: 'EQ', value: 'preparing-draft' },
        { propertyName: 'qpo_discovery_held_at', operator: 'HAS_PROPERTY' },
        { propertyName: 'qpo_homeowner_light', operator: 'NOT_HAS_PROPERTY' },
      ] }],
      properties: [
        'qpo_archived', 'qpo_status', 'qpo_discovery_held_at', 'qpo_slot_start_at',
        'qpo_homeowner_email', 'qpo_homeowner_name', 'qpo_homeowner_zip',
        'qpo_matched_architect', 'qpo_source_deal_id',
        'qpo_homeowner_light', 'qpo_homeowner_light_reminded_at',
      ],
      limit: 100,
    }),
  });
  if (!res.ok) {
    console.error('light-sweep: search failed', res.status, await res.text());
    return 0;
  }
  const { results = [] } = await res.json();
  let acted = 0;

  for (const deal of results) {
    const p = deal.properties || {};
    if (p.qpo_archived === 'true' || p.qpo_status === 'converted') continue;
    if (p.qpo_homeowner_light || !lightsApply(p)) continue;
    const heldMs = toMs(p.qpo_discovery_held_at);
    if (heldMs === null) continue;

    // ── 24 hours, no answer → yellow ───────────────────────────
    if (now - heldMs >= LIGHT_DEFAULT_AFTER_MS) {
      const rawFirst = (p.qpo_homeowner_name || '').trim().split(/\s+/)[0];
      const first = rawFirst ? rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1) : 'The homeowner';
      const reason = `${first} didn't answer within 24 hours of the consultation.`;
      const written = await patchDeal(deal.id, {
        qpo_homeowner_light: 'yellow',
        qpo_homeowner_reason: reason,
        qpo_homeowner_note: '',
        qpo_homeowner_reason_code: 'yellow-no-answer',
      });
      if (!written) continue;
      if (p.qpo_matched_architect) {
        try {
          await sendNotification('architect-light', p.qpo_matched_architect, {
            homeownerName: p.qpo_homeowner_name || '',
            light: 'yellow',
            reason,
            auto: true,
          });
        } catch (e) {
          console.error(`light-sweep: architect email failed for ${deal.id}`, e.message);
        }
      }
      console.log(`light-sweep: ${deal.id} → yellow (no answer in 24h)`);
      acted++;
      continue;
    }

    // ── 2 business hours → one reminder ────────────────────────
    if (p.qpo_homeowner_light_reminded_at) continue;
    const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
    const remindAt = StageConfig.addBusinessHours(new Date(heldMs), LIGHT_REMIND_BUSINESS_HOURS, tz).getTime();
    if (now < remindAt) continue;
    if (!await patchDeal(deal.id, { qpo_homeowner_light_reminded_at: now })) continue;
    const email = (p.qpo_homeowner_email || '').trim();
    if (email) {
      try {
        const arch = await lookupArchitect(p.qpo_matched_architect);
        await sendNotification('homeowner-light-reminder', email, {
          firstName: firstNameOf(p.qpo_homeowner_name),
          architectName: arch.name,
          architectFirm: arch.firm,
          qpoDealId: p.qpo_source_deal_id || deal.id,
        });
      } catch (e) {
        console.error(`light-sweep: reminder ${email} failed`, e.message);
      }
    }
    acted++;
  }

  console.log(`light-sweep: scanned ${results.length} | acted ${acted}`);
  return acted;
}

exports.handler = async () => {
  // Passes run in arc order and never share a query. A failure in one is
  // logged and does not prevent the others — enforcement is not all-or-nothing.
  const wipeRes = await runStageSweep();
  const declined = await runRoutingSweep();
  const acted = await runContractSweep();
  // Lights run BEFORE the architect pass, so a deal that turns yellow
  // this hour is not also auto-sent in the same pass.
  let lights = 0;
  try { lights = await runLightSweep(); } catch (e) { console.error('light-sweep failed', e.message); }
  const architect = await runArchitectSweep();
  return {
    statusCode: 200,
    body: `${wipeRes.body || 'wipe:?'} | declined:${declined} | contract:${acted} | lights:${lights} | architect:${architect}`,
  };
};

exports.runStageSweep = runStageSweep;
exports.runRoutingSweep = runRoutingSweep;
exports.runContractSweep = runContractSweep;
exports.runArchitectSweep = runArchitectSweep;
exports.runLightSweep = runLightSweep;

// ─── netlify.toml (Calculator Backend) ──────────────────────────
// Add alongside the existing idle-qpo-sweep block. Hourly, because the
// scheduling clock is measured in hours (36h) — a daily sweep could sit
// on a fresh expiry most of a day.
//
//   [functions."stage-expiry-sweep"]
//     schedule = "0 * * * *"
//
// NOTE: 'scheduling-window-closed' must exist as a template in BOTH
// copies of send-notification.js (mirror file) before this ships, or the
// wipe succeeds and the email throws "Unknown notification type".