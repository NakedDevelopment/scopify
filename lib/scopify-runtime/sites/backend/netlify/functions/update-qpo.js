// ══════════════════════════════════════════════════════════════
// UPDATE-QPO.JS — Architect + homeowner action handler
// ══════════════════════════════════════════════════════════════
// CHANGES (Jul 24, 2026) — full replacement, structural:
//
//  1. DISCOVERY STAMP CORRECTED. Entering preparing-draft now stamps
//     qpo_discovery_completed_at (the architect's signal), NOT
//     qpo_discovery_held_at. Held is system-known and must not depend
//     on the architect clicking anything.
//
//  2. CLOCK ANCHORS ON HELD, NOT COMPLETED. preparing-draft's expiry
//     is computed from qpo_discovery_held_at. An architect who sits on
//     the completion signal no longer buys himself extra runway.
//     Falls back to now if held was never stamped.
//
//  3. ON-SITE IS A MID-STAGE EXTENSION, NOT AN ENTRY-TIME DURATION.
//     The architect doesn't know an on-site is needed until they're
//     mid-revision. flag-onsite recomputes qpo_stage_expires_at from
//     the ORIGINAL held anchor + 48 + 120. Flagging on day three buys
//     the same deadline as flagging on day one.
//
//  4. EIGHT NEW ACTIONS: complete-discovery, flag-onsite,
//     complete-onsite, send-draft, request-final-contract,
//     issue-final-contract, sign-contract.
//
//  5. SNAPSHOT WRITE at issue-final-contract, with a null guard.
//     The fee and the four retainers are COMPUTED at issue time from
//     qpo-cost.js against qpo_low_end_cost and qpo_fee_rate — NOT read
//     from the HubSpot calc props, whose formula hardcodes 7.5% and
//     ignores the per-deal rate. They freeze when the signable document
//     is generated, and re-freeze on a re-issue. If qpo_low_end_cost or
//     qpo_fee_rate is missing, the issue is REFUSED rather than writing
//     a zero — a zero is indistinguishable from a legitimate one.
//
//  6. ROUND COUNTER. qpo_revision_rounds increments on each final
//     issue. AUDIT ONLY as of Aug 2026 — it gates nothing.
//
//     ISSUING THE FINAL CONTRACT IS FINAL. Contract revisions happen in
//     the review phase, at draft-under-review, where the comment thread
//     lives. Once the final is issued there is no revise path: the
//     homeowner signs, or the window expires and the deal auto-archives.
//
//     The old `request-revision` action returned an awaiting-signature
//     deal to issuing-final-contract for one comeback, capped at
//     MAX_FINAL_ISSUES = 2. Both the action and the cap were removed. No
//     UI ever called it — not contract.html, not app.jsx — so it was
//     unreachable in practice, but it was a documented route back into a
//     stage the product rule says is terminal. Do not restore it.
//
//  7. SIBLING ARCHIVAL EXTRACTED to archiveSiblings(). Both
//     homeowner-hired and sign-contract terminate a QPO and must
//     archive the losing clones; they no longer duplicate the logic.
//
//  8. buildStageProps() now receives a timezone at every call site.
//     Line 237 of the previous version called it bare — harmless
//     because client-converted has no clock, but a live trap for
//     whoever gives it one.
//
//  NOT INCLUDED: sendNotification() calls for the eight new actions.
//  No templates exist for them in either copy of send-notification.js,
//  and calling an undefined type throws "Unknown notification type"
//  at runtime. Insertion points are marked  // TODO(notify):  below.
// ══════════════════════════════════════════════════════════════

// MIRROR FILE, TWO ENV VAR NAMES. Scopify OS calls this secret
// HUBSPOT_TOKEN; Calculator Backend calls it HUBSPOT_ACCESS_TOKEN. Reading
// only the first left every homeowner-side action on app.scopifyapp.com
// throwing 401 INVALID_AUTHENTICATION while the architect side worked
// perfectly. Same line get-contract.js has carried since it shipped.
const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN || process.env.HUBSPOT_ACCESS_TOKEN;
const { sendNotification } = require('./send-notification');
const StageConfig = require('./stage-config');
const BillingPlan = require('./billing-plan');
const QpoCost = require('./qpo-cost');
const ScopifyData = require('./scopify-data-additions');   // scopify-data + the Sept 2026 layer

// Upgrade floor is its OWN enum and must never be assigned to a space's
// `floor`. scopify-data's floorImpliesFoundation has four keys; 'Roof' or
// 'Multiple' arriving there falls through M.foundation[undefined] to the
// `|| 1` default and prices an addition as if it needed new foundation.
// The upgrade floor enum lives in qpo-cost.js (QpoCost.UPGRADE_FLOORS),
// alongside the loop that validates against it.

// Single source for the neighborhood cost index. The table lives in
// get-multiplier.js on the Calculator Backend and is never duplicated here;
// OS calls it server-to-server, which is unaffected by browser CORS rules.
const CCI_ENDPOINT = process.env.CCI_ENDPOINT ||
  'https://pre-alpha-scopify-backend.netlify.app/.netlify/functions/get-multiplier';

const HS_BASE = 'https://api.hubapi.com/crm/v3/objects/deals';

// qpo_archive_reason uses an INVERTED convention in HubSpot: the option VALUE
// is the sentence, the LABEL is the key. Writes must send the VALUE. This file
// previously wrote the key form, which no read site in app.jsx matched.
const LOST_TO_ANOTHER_REASON = 'Homeowner chose another architect';

// ── HubSpot primitives ───────────────────────────────────────

function hsHeaders() {
  return {
    Authorization: `Bearer ${HUBSPOT_TOKEN}`,
    'Content-Type': 'application/json',
  };
}

async function fetchDeal(dealId, propNames) {
  const qs = encodeURIComponent(propNames.join(','));
  const res = await fetch(`${HS_BASE}/${dealId}?properties=${qs}`, {
    headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}` },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Deal fetch failed (${res.status}): ${err}`);
  }
  const data = await res.json();
  return data.properties || {};
}

async function patchDeal(dealId, properties) {
  const res = await fetch(`${HS_BASE}/${dealId}`, {
    method: 'PATCH',
    headers: hsHeaders(),
    body: JSON.stringify({ properties }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Deal patch failed (${res.status}): ${err}`);
  }
  return res.json();
}

// ── Value coercion ───────────────────────────────────────────
// HubSpot returns datetimes as either epoch-ms strings or ISO 8601
// depending on how they were written. Handle both; return null for
// anything unparseable so callers can fall back deliberately.
function toDate(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? new Date(n) : null;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

// Parse a numeric property. Returns null for blank/unset/unparseable —
// deliberately NOT 0, because an unrun calculation and a legitimate
// zero must stay distinguishable.
function toNum(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// HubSpot serialises checkbox properties as the STRINGS "true"/"false".
function isTrue(v) {
  return v === true || v === 'true';
}

// ── HOMEOWNER LIGHTS — MIRRORED (3 Nov 2026) ─────────────────
// Same rules in set-light.js, stage-expiry-sweep.js, architect-billing.js
// and billing-plan.js (both sites). Change all of them together.
//
// After a consultation the homeowner scores 1–10 how likely they are to
// hire the architect: 8–10 green, 4–7 yellow, 1–3 red. Green, or the
// architect choosing Pursue on yellow or red, is what makes the
// consultation billable and lets the draft go. Pass closes it, no charge.
// HOMEOWNER_LIGHTS_EPOCH unset → none of this applies; everything bills
// and drafts exactly as before.
function lightsEpoch() {
  const ms = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
  return Number.isFinite(ms) ? ms : null;
}
function lightsApply(p) {
  const epoch = lightsEpoch();
  if (!epoch) return false;
  const at = toDate(p.qpo_discovery_held_at) || toDate(p.qpo_slot_start_at);
  return !!at && at.getTime() >= epoch;
}
function lightVerdict(p) {
  if (!lightsApply(p)) return 'counts';
  const decision = p.qpo_architect_light_decision || '';
  if (decision === 'pass') return 'free';
  if (decision === 'pursue') return 'counts';
  if (p.qpo_homeowner_light === 'green') return 'counts';
  return 'pending';
}
// Written to qpo_archive_reason when the architect passes, or when the
// sweep closes an undecided yellow or red. send-notification.js branches
// the homeowner's email on it, so the words must not drift.
const LIGHT_PASS_REASON = 'Passed after the consultation';

// ── Stage transition helper ──────────────────────────────────
// Build the property bundle for entering a workflow stage: the stage
// itself, the clock expiry (or cleared), and milestone timestamps.
//
// opts:
//   onsiteRequired — extends preparing-draft by ONSITE_ADDITIONAL_HOURS
//   anchorTime     — Date the clock accrues FROM (default: now).
//                    preparing-draft anchors on qpo_discovery_held_at
//                    so a late completion signal doesn't extend the
//                    architect's own deadline.
//   stampMilestones — false to set stage + clock without re-stamping
//                     milestone timestamps (used on re-entry).
function buildStageProps(stage, timeZone, opts) {
  const props = { qpo_workflow_stage: stage };
  const o = opts || {};

  const hours = StageConfig.clockHoursForStage(stage, {
    onsiteRequired: o.onsiteRequired,
  });

  if (hours) {
    const from = o.anchorTime instanceof Date ? o.anchorTime : new Date();
    // Stored as epoch ms (HubSpot datetime format).
    props.qpo_stage_expires_at = StageConfig
      .addBusinessHours(from, hours, timeZone)
      .getTime();

    // RE-ARM THE PRE-EXPIRY WARNINGS. A new clock means the old warnings
    // have not been given for it.
    //
    // stage-expiry-sweep.js guards each nudge on `!p.qpo_..._nudged_at` — a
    // write-once stamp with no other writer anywhere in the codebase. So the
    // T-24 homeowner, T-12 architect and T-12 signature warnings fired for
    // the FIRST window a deal ever had and never again.
    //
    // The way in is ordinary: architect sends a draft, homeowner comments,
    // architect sends a revised draft. That second send-draft lands here and
    // starts a fresh 72-hour review, but the stamp from the first window is
    // still set, so the second window runs in total silence and the contract
    // auto-issues with no warning at all. Found live on a deal whose stamp
    // predated its own expiry by four days.
    //
    // Cleared for EVERY stage, not just the one being entered. A stamp
    // belonging to a stage the deal has left is stale by definition, and
    // clearing all three costs nothing next to the risk of adding a fourth
    // nudge later and forgetting this line. Empty string, not null —
    // HubSpot clears a datetime property on '' and rejects null.
    props.qpo_draft_homeowner_nudged_at = '';
    props.qpo_draft_architect_nudged_at = '';
    props.qpo_signature_nudged_at = '';
  } else {
    // No-clock stage — clear any prior expiry.
    props.qpo_stage_expires_at = '';
  }

  if (o.stampMilestones === false) return props;

  const now = Date.now();
  if (stage === 'preparing-draft') {
    // The architect takes the pen and the homeowner's self-serve
    // regenerate stops. Completion is the ARCHITECT's signal; held is
    // stamped separately by whatever knows the meeting happened.
    props.qpo_discovery_completed_at = now;
    props.qpo_locked_at = now;
  }

  return props;
}

// Resolve the clock anchor for preparing-draft. Held is the fallback
// anchor precisely because completed might never arrive.
function draftAnchor(dealProps) {
  return toDate(dealProps.qpo_discovery_held_at) || new Date();
}

// ── Sibling archival ─────────────────────────────────────────
// A QPO terminates once. When one clone converts, every other clone
// for the same source deal is archived and its architect notified.
// Best-effort: a failure here must not roll back the winner.
async function archiveSiblings(dealId, sourceDealId, reason) {
  const losers = [];
  if (!sourceDealId) return losers;

  try {
    const sibRes = await fetch(`${HS_BASE}/search`, {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify({
        filterGroups: [{
          filters: [{ propertyName: 'qpo_source_deal_id', operator: 'EQ', value: sourceDealId }],
        }],
        properties: ['qpo_matched_architect', 'qpo_status', 'qpo_archived'],
        limit: 20,
      }),
    });
    const sibData = await sibRes.json();
    const siblings = (sibData.results || []).filter(d => d.id !== dealId);

    for (const sib of siblings) {
      // Don't clobber real state that already resolved.
      if (sib.properties.qpo_status === 'declined') continue;
      if (isTrue(sib.properties.qpo_archived)) continue;

      await patchDeal(sib.id, {
        qpo_archived: 'true',
        qpo_archived_at: Date.now(),
        qpo_archive_reason: reason,
      });

      losers.push({
        dealId: sib.id,
        architectEmail: sib.properties.qpo_matched_architect || '',
      });
    }
  } catch (e) {
    console.error('Sibling archive failed:', e.message);
  }

  return losers;
}

// Architect display context for homeowner-facing notifications. Clones carry
// the architect as an email string with no contact association, so this is a
// search on every call. Falls back to the raw email — a notification with a
// bare address in it still beats no notification at all.
async function lookupArchitect(email) {
  const out = { architectName: email || '', architectFirm: '' };
  if (!email) return out;
  try {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: 'email', operator: 'EQ', value: String(email).trim().toLowerCase() },
        ] }],
        properties: ['firstname', 'lastname', 'company'],
        limit: 1,
      }),
    });
    const data = await res.json();
    const c = data.results?.[0]?.properties;
    if (c) {
      out.architectName = [c.firstname, c.lastname].filter(Boolean).join(' ') || email;
      out.architectFirm = c.company || '';
    }
  } catch (e) {
    console.error('lookupArchitect failed:', e.message);
  }
  return out;
}

// ── Architect contract terms ──────────────────────────────────
// Everything the contract needs off the architect's Contact, in one call:
// the id (so the confirmation can be stamped back), the live fee rate,
// the renewal period, the last confirmation, and the five prose sections.
//
// Sections are read HERE and frozen onto the deal at issue-final-contract.
// contract-render.js reads them live off the Contact until that moment,
// which is correct while the architect still holds the pen — and NOT
// correct once a homeowner has a signable document in front of them.
// Without the freeze, editing the Contract tab during the 36-hour
// signature window silently changes the document being signed.
//
// Returns null on failure rather than a partial object. A missing
// architect is a refusal, never a render against blanks.
async function lookupArchitectTerms(email) {
  if (!email) return null;
  try {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: 'email', operator: 'EQ', value: String(email).trim().toLowerCase() },
        ] }],
        // HubSpot returns ONLY what is asked for. Every custom property
        // has to be enumerated or it comes back undefined and reads as
        // an empty section.
        properties: [
          'architect_fee_rate', 'architect_renewal_months',
          'architect_terms_confirmed_at',
          'architect_services_included', 'architect_services_key_terms',
          'architect_services_separate', 'architect_services_excluded',
          'architect_general_conditions', 'architect_additional_terms',
        ],
        limit: 1,
      }),
    });
    const data = await res.json();
    const hit = data.results?.[0];
    if (!hit) return null;
    const c = hit.properties || {};
    const rate = Number(c.architect_fee_rate);
    return {
      contactId: hit.id,
      // Percentage points (7.5), never converted. Null when absent or out
      // of band — never a house default, so a broken lookup cannot quietly
      // price a contract at someone else's rate.
      feeRate: (isFinite(rate) && rate >= QpoCost.FEE_RATE_MIN && rate <= QpoCost.FEE_RATE_MAX)
        ? rate : null,
      renewalMonths: c.architect_renewal_months ? Number(c.architect_renewal_months) : null,
      termsConfirmedAt: c.architect_terms_confirmed_at || null,
      sections: {
        architect_services_included:  c.architect_services_included  || '',
        architect_services_key_terms: c.architect_services_key_terms || '',
        architect_services_separate:  c.architect_services_separate  || '',
        architect_services_excluded:  c.architect_services_excluded  || '',
        architect_general_conditions: c.architect_general_conditions || '',
        architect_additional_terms:   c.architect_additional_terms   || '',
      },
    };
  } catch (e) {
    console.error('lookupArchitectTerms failed:', e.message);
    return null;
  }
}

// Stamps the architect's most recent confirmation. Fire-and-log: a failed
// stamp must not fail an issuance that has already been validated, because
// the alternative is a homeowner whose contract was refused over a
// bookkeeping write. The gate is the confirmTerms flag on the request, not
// this timestamp — the timestamp only decides whether the modal shows
// first-draft language or ordinary send copy.
async function stampTermsConfirmed(contactId) {
  if (!contactId) return;
  try {
    await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${contactId}`, {
      method: 'PATCH',
      headers: hsHeaders(),
      body: JSON.stringify({
        properties: { architect_terms_confirmed_at: new Date().toISOString() },
      }),
    });
  } catch (e) {
    console.error('stampTermsConfirmed failed:', e.message);
  }
}

async function notifyLosers(losers, homeownerName) {
  // A losing architect gets first name and last initial, never the full
  // name. Some of them never held a consultation at all, and a decline
  // notice is not a disclosure event. Masked once here rather than per
  // loop — the value is identical for every recipient.
  const parts = String(homeownerName || '').trim().split(/\s+/).filter(Boolean);
  const masked = !parts.length
    ? 'A homeowner'
    : parts.length > 1
      ? `${parts[0]} ${parts[parts.length - 1].charAt(0)}.`
      : parts[0];

  for (const loser of losers) {
    if (!loser.architectEmail) continue;
    try {
      await sendNotification('architect-lost-selection', loser.architectEmail, { homeownerName: masked });
    } catch (e) {
      console.error(`Loser notification failed for ${loser.architectEmail}:`, e.message);
    }
  }
}

// ── Draft comment thread ─────────────────────────────────────
// draft-under-review ONLY. A comment is a message about the draft; it
// never moves the stage, never touches the clock, and never edits scope.
// Scope is dispositioned at issuing-final-contract, which is where
// update-scope's EDITABLE list already allows writes.
//
// The two-review cap and its counting rule live in stage-config.js
// (MAX_DRAFT_ROUNDS, countDraftRounds, canHomeownerComment), not here, so
// this file and get-contract.js cannot disagree about how many reviews
// the homeowner has left.
//
// Must stay identical to COMMENTABLE_STAGES in get-contract.js — that one
// decides whether the composer renders, this one decides whether the post
// is accepted. Drift gives the homeowner a live textarea and a 409.
const COMMENTABLE_STAGES = ['draft-under-review'];
const MAX_COMMENT_CHARS = 4000;
// HubSpot multi-line text caps at 65,536. Well under it, so an oversized
// thread is refused here with room to spare rather than truncated by
// HubSpot mid-JSON, which would corrupt the whole record.
const MAX_THREAD_CHARS = 40000;
const MAX_REVISION_NOTE_CHARS = 500;

// ── Cover note (5 Nov 2026) ──────────────────────────────────
// The architect's optional "Note to {first name}" on send-draft and on
// issue-final-contract. It is quoted in the ONE email that action already
// sends, and recorded as an entry on the thread (kind: 'cover-note') so it
// sits on the record beside the homeowner's comments. Neither is contract
// content: nothing in the thread is rendered onto the document.
//
// Capped at 700 so it always matches quoteBlock's QUOTE_MAX_CHARS in
// notification-helpers.js — the email quotes it whole and never needs the
// "full comment is on the thread" trim line, which on the final issue would
// point at a thread the homeowner can no longer post to.
const MAX_COVER_NOTE_CHARS = 700;

// Returns the serialized thread with the cover note appended, or null when
// the entry should be skipped. Skipping never blocks the send: like
// notify-revision, a homeowner not receiving the document is worse than a
// thread missing one entry, and the email still carries the note.
function threadWithCoverNote(rawThread, note, authorName, costAtPost, dealId) {
  let thread = [];
  if (rawThread) {
    try {
      const parsed = JSON.parse(rawThread);
      if (!Array.isArray(parsed)) throw new Error('not an array');
      thread = parsed;
    } catch (e) {
      // Never start a fresh array on top of a record that will not parse.
      console.error(`cover-note: unparseable thread on deal ${dealId}, entry skipped`);
      return null;
    }
  }
  thread.push({
    id: `n${thread.length + 1}-${Date.now()}`,
    author: 'architect',
    authorName: authorName || 'Your architect',
    kind: 'cover-note',
    body: note,
    at: Date.now(),
    costAtPost,
  });
  const serialized = JSON.stringify(thread);
  if (serialized.length > MAX_THREAD_CHARS) {
    console.error(`cover-note: thread full on deal ${dealId}, entry skipped`);
    return null;
  }
  return serialized;
}

// Where a homeowner reads their executed contract. myscopify.html routes to
// the Contract tab and handles sign-in, so it survives a stale session in a
// way a direct contract.html?dealId= link does not.
const HOMEOWNER_CONTRACT_URL = 'https://app.scopifyapp.com/myscopify';

// Homeowner-facing body for an auto-posted revision entry. Dollars round
// to the nearest ten; square footage never appears. The fee is COMPUTED
// from the frozen rate, never read from a stored total — and is omitted
// entirely if the rate is missing, rather than blocking the announcement.
function revisionEntryBody(p, note) {
  const money = function (v) {
    const n = toNum(v);
    return Number.isFinite(n) ? '$' + (Math.round(n / 10) * 10).toLocaleString('en-US') : null;
  };
  const low  = money(p.qpo_low_end_cost);
  const high = money(p.qpo_total_cost);
  const parts = [ (low && high)
    ? `Scope updated. Estimated construction cost is now ${low}–${high}.`
    : 'Scope updated.' ];
  const bundle = QpoCost.computeFeeBundle(toNum(p.qpo_low_end_cost), p.qpo_fee_rate);
  const fee = bundle && money(bundle.fee);
  if (fee) parts.push(`Architectural fee: ${fee}.`);
  return (note ? note + '\n\n' : '') + parts.join(' ');
}

// ── Archive one clone (refactored out of archive-qpo, 3 Nov 2026) ──
// Shared by archive-qpo and light-decision's Pass, so a pass reaches the
// homeowner exactly the way any other post-consultation close does.
// Throws if the archive PATCH fails; the notification is best-effort.
async function archiveClone(dealId, reason, extraProps) {
  let prior = null;
  try {
    prior = await fetchDeal(dealId, [
      'qpo_status', 'qpo_archived', 'qpo_homeowner_email',
      'qpo_homeowner_name',
      'qpo_matched_architect', 'qpo_source_deal_id', 'qpo_workflow_stage',
    ]);
  } catch (e) {
    console.error('archive-qpo pre-read failed:', e.message);
  }

  const archiveProps = {
    qpo_archived: 'true',
    qpo_archived_at: Date.now(),
    // Clear the clock. A dead deal must never generate an expiry email.
    qpo_stage_expires_at: '',
  };
  if (reason) archiveProps.qpo_archive_reason = reason;
  Object.assign(archiveProps, extraProps || {});

  // Throws: the caller answers 500, and nothing has been sent yet.
  await patchDeal(dealId, archiveProps);

  // Notification is best-effort: a failure here must not roll back an
  // archive the architect has already been told succeeded.
  let notified = false;
  try {
    const wasLive = prior
      && !isTrue(prior.qpo_archived)
      && prior.qpo_status !== 'converted'
      && prior.qpo_status !== 'declined'
      && !!prior.qpo_homeowner_email;

    if (wasLive) {
      const arch = await lookupArchitect(prior.qpo_matched_architect);

      // How many of this homeowner's other architects are still going.
      // Same predicate the decline path uses, minus this deal.
      let remainingCount = 0;
      const srcId = prior.qpo_source_deal_id;
      if (srcId) {
        try {
          const sibRes = await fetch(`${HS_BASE}/search`, {
            method: 'POST',
            headers: hsHeaders(),
            body: JSON.stringify({
              filterGroups: [{
                filters: [{ propertyName: 'qpo_source_deal_id', operator: 'EQ', value: srcId }],
              }],
              properties: ['qpo_status', 'qpo_archived'],
              limit: 10,
            }),
          });
          const sibData = await sibRes.json();
          remainingCount = (sibData.results || []).filter(d =>
            d.id !== String(dealId)
            && !isTrue(d.properties.qpo_archived)
            && !['declined', 'archived', 'converted'].includes(d.properties.qpo_status)
          ).length;
        } catch (e) {
          console.error('archive-qpo sibling count failed:', e.message);
        }
      }

      // Contract stages get an extra line confirming nothing is owed.
      const stage = prior.qpo_workflow_stage || '';
      // A pass after the consultation never had a draft in front of the
      // homeowner, whatever the stage says (3 Nov 2026).
      const hadContract = reason !== LIGHT_PASS_REASON && [
        'preparing-draft', 'draft-under-review', 'preparing-contract',
        'contract-sent', 'issuing-final-contract', 'awaiting-signature',
      ].includes(stage);

      await sendNotification('homeowner-architect-withdrew', prior.qpo_homeowner_email, {
        firstName: String(prior.qpo_homeowner_name || '').trim().split(/\s+/)[0] || '',
        architectName: arch.architectName,
        architectFirm: arch.architectFirm,
        qpoDealId: srcId || dealId,
        remainingCount,
        hadContract,
        // The template branches on this. Three of the four post-consult
        // reasons are homeowner-side, so without it every archive reads
        // as the architect abandoning them.
        reason: reason || '',
      });
      notified = true;
    }
  } catch (e) {
    console.error('archive-qpo homeowner notification failed:', e.message);
  }

  return { notified };
}

// ── Workflow action definitions ──────────────────────────────
// Each entry declares the stage transition and the guard that must
// pass. Guards return null on success or a { code, error } object.
const WORKFLOW_ACTIONS = {
  'complete-discovery':     { from: ['scheduled-discovery'],      to: 'preparing-draft' },
  'flag-onsite':            { from: ['preparing-draft'],          to: null },
  'complete-onsite':        { from: ['preparing-draft'],          to: null },
  'send-draft':             { from: ['preparing-draft'],          to: 'draft-under-review' },
  'request-final-contract': { from: ['draft-under-review'],       to: 'issuing-final-contract' },
  'issue-final-contract':   { from: ['issuing-final-contract'],   to: 'awaiting-signature' },
  'sign-contract':          { from: ['awaiting-signature'],       to: 'client-converted' },
};

// Map frontend actions to HubSpot Deal status values
const ACTION_MAP = {
  'offer-consultation':   { newStatus: 'scheduling', timestampProp: 'qpo_purchased_at' },
  'confirm-consultation': { newStatus: 'confirmed',  timestampProp: null },
  'mark-completed':       { newStatus: 'completed',  timestampProp: null },
  'mark-converted':       { newStatus: 'converted',  timestampProp: null },
  'decline-consultation': { newStatus: 'declined',   timestampProp: null },
};

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  const ok  = (body) => ({ statusCode: 200, headers, body: JSON.stringify(body) });
  const bad = (code, error, extra) =>
    ({ statusCode: code, headers, body: JSON.stringify(Object.assign({ error }, extra || {})) });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return bad(405, 'POST only');

  try {
    const reqBody = JSON.parse(event.body);
    const { dealId, action, data } = reqBody;

    if (!dealId || !action) return bad(400, 'dealId and action required');

    // ── Acknowledge scope update (no status change) ────────────
    if (action === 'acknowledge-update') {
      await patchDeal(dealId, { qpo_scope_updated: 'false' });
      return ok({ success: true, newStatus: 'unchanged' });
    }

    // ── Archive ───────────────────────────────────────────────
    // An architect archiving a LIVE clone must ALWAYS notify the homeowner.
    // This is the post-consultation exit: they have met, may have reviewed a
    // draft, may be waiting on a contract. Before Aug 2026 this action wrote
    // three properties and returned silently, leaving the homeowner with a
    // dead deal and a running clock. That was the single most damaging
    // silent failure on the platform, and it is the reason cancellation
    // routes through archive rather than around it.
    //
    // Pre-consultation withdrawal is NOT this path — it is
    // `decline-consultation`, which already sends `homeowner-declined`.
    //
    // Deliberately silent in three cases, none of which strand anyone:
    //   - already archived (idempotent re-click)
    //   - converted (the project is signed; archiving is view hygiene)
    //   - declined (the homeowner was already told)
    if (action === 'archive-qpo') {
      try {
        const r = await archiveClone(dealId, data?.reason || '');
        return ok({ success: true, newStatus: 'archived', homeownerNotified: r.notified });
      } catch (e) {
        console.error('Archive PATCH failed:', e.message);
        return bad(500, 'Failed to archive QPO', { detail: e.message });
      }
    }

    // ── Pursue or Pass on a yellow or red light (3 Nov 2026) ───
    // The architect's answer to the homeowner's light. Never shown the
    // score — only the light and the reason (get-qpos.js).
    //   pursue  The consultation is billable ($399 where the plan says so)
    //           and the draft goes ahead. The drafting clock restarts from
    //           this click: the architect could not know whether to start
    //           until now, and the homeowner already said why they hesitated.
    //   pass    Closed. No charge. The homeowner is told the way any other
    //           post-consultation close tells them.
    // A green light needs no decision. Refused before the homeowner has
    // answered (the sweep makes a silent homeowner yellow after 24 hours).
    if (action === 'light-decision') {
      const decision = data?.decision;
      if (decision !== 'pursue' && decision !== 'pass') {
        return bad(400, 'decision must be pursue or pass');
      }
      const lp = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_archived', 'qpo_status', 'qpo_homeowner_zip',
        'qpo_onsite_required', 'qpo_discovery_held_at', 'qpo_slot_start_at',
        'qpo_homeowner_light', 'qpo_architect_light_decision',
      ]);
      if (isTrue(lp.qpo_archived) || lp.qpo_status === 'converted') {
        return bad(409, 'This consultation has been closed and can no longer be changed.', { archived: true });
      }
      if (!lightsApply(lp)) return bad(409, 'This consultation has no light to answer.');
      if (lp.qpo_architect_light_decision) {
        return bad(409, `You already chose to ${lp.qpo_architect_light_decision} this one.`, {
          decision: lp.qpo_architect_light_decision,
        });
      }
      // ── Who may decide, and when (5 Nov 2026) ─────────────────
      // Yellow / red: Pursue or Pass, as designed 3 Nov.
      // Green: Pass only. Mike ruled 4 Nov that Pass is always open, and the
      //   OS has offered it on green since; this gate refused it until now.
      //   Pursue on green is meaningless — green already counts.
      // No answer yet: Pursue or Pass, once the call has happened. Waiting
      //   24 hours on a homeowner who may never answer held the draft for
      //   nothing (Eric Speck, 5 Nov). Silence is treated as yellow early,
      //   at the architect's choice: Pursue bills it like any other, Pass
      //   closes it with no charge. A late answer from the homeowner changes
      //   nothing once a decision is on the deal (lightVerdict reads the
      //   decision first).
      const hl = lp.qpo_homeowner_light || '';
      if (hl === 'green' && decision === 'pursue') {
        return bad(409, 'This one is green — there is nothing to decide.');
      }
      if (!hl) {
        const callAt = toDate(lp.qpo_slot_start_at) || toDate(lp.qpo_discovery_held_at);
        if (!callAt || callAt.getTime() > Date.now()) {
          return bad(409, "The consultation hasn't happened yet.");
        }
      }
      if (StageConfig.resolveStageKey(lp.qpo_workflow_stage) !== 'preparing-draft') {
        return bad(409, `Not valid from stage ${lp.qpo_workflow_stage || '(unset)'}`);
      }

      if (decision === 'pass') {
        try {
          const r = await archiveClone(dealId, LIGHT_PASS_REASON, { qpo_architect_light_decision: 'pass' });
          return ok({ success: true, decision, newStatus: 'archived', homeownerNotified: r.notified });
        } catch (e) {
          console.error('light-decision pass failed:', e.message);
          return bad(500, 'Failed to close this consultation', { detail: e.message });
        }
      }

      const tz = StageConfig.timeZoneForZip(lp.qpo_homeowner_zip);
      const pursueProps = Object.assign({ qpo_architect_light_decision: 'pursue' },
        buildStageProps('preparing-draft', tz, {
          onsiteRequired: isTrue(lp.qpo_onsite_required),
          anchorTime: new Date(),
          stampMilestones: false,
        }));
      try {
        await patchDeal(dealId, pursueProps);
      } catch (e) {
        console.error('light-decision pursue failed:', e.message);
        return bad(500, 'Failed to save your decision', { detail: e.message });
      }
      return ok({ success: true, decision, stageExpiresAt: pursueProps.qpo_stage_expires_at || null });
    }

    // ── Trash / untrash — retired 5 Oct 2026 ───────────────────
    // Trashing took a deal out of the architect's Overview numbers, so it
    // is no longer an architect action. Refused here as well as removed
    // from the OS, so a dashboard tab left open from before still can't do
    // it. Scopify sets qpo_trashed_by_architect in HubSpot for test/junk.
    if (action === 'trash-qpo' || action === 'untrash-qpo') {
      return bad(410, 'The Archive is a permanent record and can no longer be trashed.');
    }

    // ── Manual stage override (dropdown) ──────────────────────
    if (action === 'update-stage') {
      if (!data || !data.stage) return bad(400, 'stage required');

      // Resolve retired keys to their surviving equivalent BEFORE writing.
      // getStageConfig() resolves legacy keys transparently, so a stale
      // dropdown option validates and clocks correctly but would otherwise
      // write the retired key straight back onto the deal.
      const targetStage = StageConfig.resolveStageKey(data.stage);
      if (!targetStage) {
        return bad(400, `Unknown workflow stage: ${data.stage}`);
      }

      let stageTz = StageConfig.DEFAULT_TZ;
      let onsiteRequired = false;
      let anchorTime = null;

      try {
        const p = await fetchDeal(dealId, [
          'qpo_homeowner_zip', 'qpo_onsite_required', 'qpo_discovery_held_at',
        ]);
        stageTz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
        onsiteRequired = isTrue(p.qpo_onsite_required);
        if (targetStage === 'preparing-draft') anchorTime = draftAnchor(p);
      } catch (e) {
        console.error('update-stage lookup failed, using defaults:', e.message);
      }

      const stageProps = buildStageProps(targetStage, stageTz, {
        onsiteRequired,
        anchorTime,
      });

      // Terminal cascade: client-converted flips qpo_status too.
      if (targetStage === 'client-converted') stageProps.qpo_status = 'converted';

      try {
        await patchDeal(dealId, stageProps);
      } catch (e) {
        console.error('update-stage failed:', e.message);
        return bad(500, 'Failed to update stage');
      }

      return ok({
        success: true,
        newStage: targetStage,
        newStatus: targetStage === 'client-converted' ? 'converted' : undefined,
      });
    }

    // ── Update scope (architect edits the clone's line items) ──────────
    // Recompute cost via the shared engine and write it to the clone. Fee +
    // retainers are HubSpot calc props and cascade from qpo_low_end_cost.
    // Allowed only while the architect holds the pen: preparing-draft (initial
    // adaptation) and issuing-final-contract (dispositioning comments before
    // re-issue). Marks the draft dirty so the auto-send sweep won't ship mid-edit.
    // ══════════════════════════════════════════════════════════
    // UPDATE-SCOPE (v2) — SELECTIONS IN, DOLLARS OUT
    // ══════════════════════════════════════════════════════════
    // No actor, in any interface, may hand a dollar figure to this
    // endpoint. The only input that moves a number is scope. The client
    // posts spaces and upgrades; every dollar is computed here from
    // scopify-data.js, the same module the homeowner's calculator uses.
    //
    // cci is read from the STORED record, never from the request, so the
    // architect's recomputation uses the same factor that produced the
    // homeowner's QPO. A v1 clone has no stored factor — v1 baked it into
    // the line item values and discarded it — so it is resolved once from
    // the ZIP and stamped into context.cci, and never fetched again.
    //
    // Labels are recomputed here, not accepted from the client, so the
    // labels in qpo_line_items and qpo_form_data cannot disagree.
    if (action === 'update-scope') {
      const spaces   = (data && Array.isArray(data.spaces))   ? data.spaces   : null;
      const upgrades = (data && Array.isArray(data.upgrades)) ? data.upgrades : [];

      if (!spaces) return bad(400, 'spaces array required');
      if (data && data.lineItems)
        return bad(400, 'lineItems is not accepted. Post spaces and upgrades; dollars are computed server-side.');
      if (spaces.length + upgrades.length === 0)
        return bad(400, 'Scope is empty');

      const sp = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_form_data', 'qpo_homeowner_zip',
        'qpo_matched_architect', 'qpo_fee_rate',
      ]);

      // Caller scoping. Without this, a dealId is the only thing standing
      // between a stranger and rewriting the scope of someone else's
      // contract. Matches get-qpo-detail's gate: the caller must BE the
      // architect this clone was routed to.
      const claimedEmail = String(data.email || '').trim().toLowerCase();
      const dealArchitect = String(sp.qpo_matched_architect || '').trim().toLowerCase();
      if (!claimedEmail || !dealArchitect || claimedEmail !== dealArchitect)
        return bad(403, 'You do not have access to this QPO');

      const stage = StageConfig.resolveStageKey(sp.qpo_workflow_stage);
      // draft-under-review is editable BECAUSE of the comment thread. A
      // homeowner comment that asks for a change is answered by changing the
      // scope, and without this the architect reads the request and has no
      // way to act on it — the CTA would 409.
      //
      // Safe with respect to the review clock: this action writes scope,
      // costs, goals and the dirty flag ONLY. It never calls
      // buildStageProps(), so a revision cannot re-anchor the 72-hour window
      // that is anchored at draft 1.
      //
      // A comment is still not a scope edit and a scope edit is still not a
      // comment — two mechanisms, one stage.
      const EDITABLE = ['preparing-draft', 'draft-under-review', 'issuing-final-contract'];
      if (!EDITABLE.includes(stage))
        return bad(409, `Scope is not editable from stage ${sp.qpo_workflow_stage || '(unset)'}`,
          { currentStage: sp.qpo_workflow_stage, editableFrom: EDITABLE });

      // ── Resolve cci ──────────────────────────────────────────
      // Stored first. A failed lookup REFUSES the save rather than
      // defaulting to 1.0: get-multiplier returns a legitimate 1.0 for
      // unpriced ZIPs, so a silent fallback would be indistinguishable
      // from a real answer and would misprice every wet-market project.
      let stored = {};
      try { stored = JSON.parse(sp.qpo_form_data || '{}') || {}; } catch (e) { stored = {}; }

      let cci = (stored.context && Number(stored.context.cci)) || null;
      if (!cci || !Number.isFinite(cci) || cci <= 0) {
        const zip = String(sp.qpo_homeowner_zip || '').trim();
        if (!zip) return bad(422, 'Cannot price this deal: no stored cost index and no homeowner ZIP');
        try {
          const r = await fetch(CCI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ zipCode: zip }),
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const j = await r.json();
          cci = Number(j.multiplier);
          if (!Number.isFinite(cci) || cci <= 0) throw new Error(`bad multiplier: ${j.multiplier}`);
        } catch (e) {
          console.error('update-scope cci lookup failed:', e.message);
          return bad(502, 'Could not resolve the neighborhood cost index. Scope not saved.');
        }
      }

      // ── Price the scope ──────────────────────────────────────
      // One shared loop, in qpo-cost.js, called identically by
      // generate-report.js at generation. Two copies would drift on the
      // parts that are judgment rather than arithmetic — where Math.round
      // lands, whether 'Plumbing stack' is named, how a second Kitchen is
      // labelled — and the homeowner's QPO would stop matching the
      // architect's view of it. ScopifyData is passed in because
      // qpo-cost.js has no requires of its own; that is what lets the
      // same file run here and in a browser tag.
      const scope = QpoCost.priceScope({
        spaces, upgrades, cci, data: ScopifyData,
      });
      if (scope.error) return bad(scope.error.status, scope.error.message);

      const { spaces: priced, upgrades: pricedUpgrades,
              totals, lineItems } = scope;

      // ── Corner lot (14 Oct 2026) ─────────────────────────────
      // The homeowner's answers, set in the calculator. This action
      // rebuilds qpo_form_data from scratch, so without this the first
      // architect revision would erase both. Carried from the STORED
      // record: revisions.html has no control for either, so an absent
      // key means "unchanged", never "no". A boolean the client does send
      // is honoured. A room that is no longer an addition, or an outline
      // that is not a corner lot, carries no flag.
      const cornerLot = stored.cornerLot === true;
      const storedFy = {};
      (Array.isArray(stored.spaces) ? stored.spaces : []).forEach(s => {
        if (s && s.uid && s.frontYard === true) storedFy[s.uid] = true;
      });
      priced.forEach(s => {
        const fy = typeof s.frontYard === 'boolean' ? s.frontYard : !!storedFy[s.uid];
        if (cornerLot && s.mode === 'addition' && fy) s.frontYard = true;
        else delete s.frontYard;
      });

      const formData = {
        schemaVersion: 2,
        dataVersion: ScopifyData.version,
        generatedAt: new Date().toISOString(),
        context: { zipCode: sp.qpo_homeowner_zip || '', cci },
        propertyInfo: (data && data.propertyInfo) || stored.propertyInfo || {},
        cornerLot,
        spaces: priced,
        upgrades: pricedUpgrades,
      };

      const payload = JSON.stringify(formData);
      if (payload.length > 60000)
        return bad(413, 'Scope is too large to store. Reduce the number of spaces.');

      // Project goals are the architect's to revise here. Homeowners do
      // not return to restate them, and the contract renders them as
      // Part 1. Written only when the key is PRESENT, so an autosave
      // that omits it cannot blank the field. 500 chars mirrors the
      // builder's own maxlength.
      const patchProps = {
        qpo_line_items:   JSON.stringify(lineItems),
        qpo_low_end_cost: String(totals.directCostsTotal),
        qpo_total_cost:   String(totals.grandTotal),
        qpo_form_data:    payload,
        qpo_draft_dirty:  'true',
      };
      if (data && typeof data.projectGoals === 'string') {
        patchProps.qpo_project_goals = data.projectGoals.slice(0, 500);
      }

      try {
        await patchDeal(dealId, patchProps);
      } catch (e) {
        console.error('update-scope PATCH failed:', e.message);
        return bad(500, 'Failed to save scope');
      }

      // The rate is frozen on the clone; it is NOT re-read from the
      // architect's Contact, so a profile edit mid-review cannot move a
      // number already in front of a homeowner. Null in, null out — the
      // client renders an em dash rather than inventing a fee.
      const preview = QpoCost.computeFeeBundle(totals.directCostsTotal, sp.qpo_fee_rate);
      return ok({
        success: true, cci,
        lowEndCost: totals.directCostsTotal, totalCost: totals.grandTotal,
        premiumAddOnsTotal: totals.premiumAddOnsTotal,
        fee: preview.fee, retainers: preview.retainers,
        lineItems, formData,
      });
    }

    // ══════════════════════════════════════════════════════════
    // SET-FEE-RATE — the per-deal rate
    // ══════════════════════════════════════════════════════════
    // The fee rate is the ONE contract term that varies by project. The
    // five prose sections do not: they are the architect's practice, the
    // same for every homeowner, and they are edited on the profile. A rate
    // is different — 5.5% for one project and the usual 7.5% for the next
    // is a normal thing to want, and before this action it was impossible.
    // Changing your profile rate changed it for every draft you had out.
    //
    // Same EDITABLE stages as update-scope, and for the same reason: a
    // homeowner comment during draft-under-review that asks about the fee
    // is answered by changing the fee, and without this the architect
    // reads the request and has no way to act on it.
    //
    // The rate is NOT read from the request body as a figure to trust — it
    // is validated against QpoCost's own band, the same one the engine
    // uses, so a client cannot post 0.5% or 95%.
    // ── Set / replace the retainer payment link ───────────────
    // The link is REQUIRED at issue-final-contract, and until now that was
    // the only path that wrote qpo_payment_url — making the field
    // write-once at exactly the wrong moment.
    //
    // The natural order of work is: issue the contract, then raise the
    // QuickBooks invoice against the executed document. An architect who
    // works that way had no way to add the link afterwards, and no way to
    // fix a typo in one. The only recovery was re-issuing, which burns a
    // round on a contract that cannot be re-issued.
    //
    // So this stays editable THROUGH signature and conversion. contract.html
    // renders the button from qpo_payment_url on every load — both in the
    // post-signature modal and permanently on the client-converted page —
    // so a link saved after signing appears for the homeowner with no
    // re-issue and no revision round.
    //
    // Deliberately does NOT set qpo_draft_dirty. Unlike set-fee-rate, this
    // changes nothing in the contract text or the money owed; it supplies
    // the destination for a payment already agreed. Marking the draft dirty
    // would announce a revision that did not happen.
    if (action === 'set-payment-url') {
      const sp = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_matched_architect', 'qpo_payment_url',
      ]);

      // Caller scoping, same as set-fee-rate. Without it a dealId is the
      // only thing between a stranger and redirecting someone's retainer
      // payment to an account of their choosing.
      const claimedEmail = String(data?.email || '').trim().toLowerCase();
      const dealArchitect = String(sp.qpo_matched_architect || '').trim().toLowerCase();
      if (!claimedEmail || !dealArchitect || claimedEmail !== dealArchitect)
        return bad(403, 'You do not have access to this QPO');

      const stage = StageConfig.resolveStageKey(sp.qpo_workflow_stage);
      // Draft stages included ON PURPOSE, matching PaymentLinkEditor's render
      // guard in app.jsx. When draft-under-review expires, stage-expiry-sweep
      // auto-issues the final contract and runs this same gate — with no link
      // on the deal it refuses, the deal stalls at draft-under-review, and the
      // sweep re-fires architect-final-blocked every pass. The UI offered the
      // field here from the start; only this list was missed, so every save
      // during draft returned a 409.
      const EDITABLE = ['preparing-draft', 'draft-under-review',
        'issuing-final-contract', 'awaiting-signature', 'client-converted'];
      if (!EDITABLE.includes(stage))
        return bad(409, `The payment link is not editable from stage ${sp.qpo_workflow_stage || '(unset)'}`,
          { currentStage: sp.qpo_workflow_stage, editableFrom: EDITABLE });

      const url = String(data?.paymentUrl || '').trim();
      if (!url) return bad(400, 'Add the retainer payment link.');
      // https only. An http link carrying a payment is not something to
      // hand a homeowner, and the same test guards the issue path.
      if (!/^https:\/\/\S+$/i.test(url))
        return bad(400, 'The payment link must be a full https:// URL.');
      if (url.length > 500)
        return bad(400, 'That link is too long — 500 characters maximum.');

      const hadUrl = !!String(sp.qpo_payment_url || '').trim();
      await patchDeal(dealId, { qpo_payment_url: url });

      // FIRST link landing on an ALREADY-SIGNED deal: tell the homeowner.
      // They signed, were told a link was coming, and would otherwise have
      // to happen to reload their contract page to discover it arrived.
      //
      // Only on the first one. Replacing a link — a corrected typo, a
      // reissued invoice — stays silent, because the homeowner already has
      // a working button and a second email would read as a second bill.
      let homeownerNotified = false;
      if (!hadUrl && stage === 'client-converted') {
        try {
          const full = await fetchDeal(dealId, [
            'qpo_homeowner_email', 'qpo_homeowner_name', 'qpo_source_deal_id',
            'architect_retainer_1_snapshot',
          ]);
          if (full.qpo_homeowner_email) {
            const arch = await lookupArchitect(sp.qpo_matched_architect);
            const r1 = toNum(full.architect_retainer_1_snapshot);
            await sendNotification('homeowner-contract-signed', full.qpo_homeowner_email, {
              firstName: String(full.qpo_homeowner_name || '').trim().split(/\s+/)[0] || 'there',
              architectName: arch.architectName || '',
              architectFirm: arch.architectFirm || '',
              retainer: r1 === null ? '' : '$' + Math.round(r1).toLocaleString('en-US'),
              qpoDealId: full.qpo_source_deal_id || dealId,
              paymentUrl: url,
              contractUrl: HOMEOWNER_CONTRACT_URL,
            });
            homeownerNotified = true;
          }
        } catch (e) {
          console.error('set-payment-url homeowner notification failed:', e.message);
        }
      }

      return ok({ success: true, paymentUrl: url, replaced: hadUrl, homeownerNotified });
    }

    if (action === 'set-fee-rate') {
      const sp = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_matched_architect',
        'qpo_low_end_cost', 'qpo_fee_rate',
      ]);

      // Caller scoping. Without this a dealId is the only thing between a
      // stranger and repricing someone else's contract.
      const claimedEmail = String(data?.email || '').trim().toLowerCase();
      const dealArchitect = String(sp.qpo_matched_architect || '').trim().toLowerCase();
      if (!claimedEmail || !dealArchitect || claimedEmail !== dealArchitect)
        return bad(403, 'You do not have access to this QPO');

      const stage = StageConfig.resolveStageKey(sp.qpo_workflow_stage);
      const EDITABLE = ['preparing-draft', 'draft-under-review', 'issuing-final-contract'];
      if (!EDITABLE.includes(stage))
        return bad(409, `The fee rate is not editable from stage ${sp.qpo_workflow_stage || '(unset)'}`,
          { currentStage: sp.qpo_workflow_stage, editableFrom: EDITABLE });

      const rate = Number(data?.feeRate);
      if (!isFinite(rate) || rate < QpoCost.FEE_RATE_MIN || rate > QpoCost.FEE_RATE_MAX) {
        return bad(400,
          `The fee rate must be between ${QpoCost.FEE_RATE_MIN}% and ${QpoCost.FEE_RATE_MAX}%.`,
          { received: data?.feeRate ?? null });
      }

      await patchDeal(dealId, {
        qpo_fee_rate: String(rate),
        // The homeowner is looking at a document with a fee on it. Changing
        // that fee is exactly the kind of change notify-revision exists to
        // announce, so mark it dirty rather than letting a silent reprice
        // reach them.
        qpo_draft_dirty: 'true',
      });

      // Computed locally rather than read back from architect_fee_total.
      // That property is a HubSpot calculated equation and does not
      // recompute synchronously — reading it here would hand the architect
      // the fee from the rate they just replaced.
      const preview = QpoCost.computeFeeBundle(toNum(sp.qpo_low_end_cost), rate);
      return ok({
        success: true,
        feeRate: rate,
        fee: preview.fee,
        retainers: preview.retainers,
      });
    }

    // ══════════════════════════════════════════════════════════
    // POST-COMMENT — the draft discussion thread
    // ══════════════════════════════════════════════════════════
    // A comment is a MESSAGE. Three things it deliberately is not:
    //
    //   • Not a stage transition. buildStageProps() rewrites
    //     qpo_stage_expires_at, so flipping stage per round would reset a
    //     window that is anchored at draft 1 and does not re-anchor.
    //   • Not a scope edit. update-scope's EDITABLE list is unchanged.
    //   • Not contract content. Per-line-item NOTES explain scope and
    //     render onto the contract. Comments negotiate it and never do.
    //
    // THREE gates close the thread, any one of them alone: the stage, the
    // review window, and the homeowner's two-review cap. The cap and its
    // counting rule live in stage-config.js (MAX_DRAFT_ROUNDS,
    // countDraftRounds, canHomeownerComment) so this file and
    // get-contract.js cannot disagree about how many reviews are left.
    if (action === 'post-comment') {
      const p = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_homeowner_email', 'qpo_homeowner_phone',
        'qpo_homeowner_name', 'qpo_homeowner_address', 'qpo_matched_architect',
        'qpo_draft_comments', 'qpo_low_end_cost', 'qpo_stage_expires_at',
        'qpo_archived',
      ]);

      // ARCHIVED GUARD. Until 1 Sep 2026 get-contract.js returned 410 on any
      // archived clone, so this path was unreachable on a dead deal and no
      // write in this file ever checked qpo_archived. Opening that read path
      // to a read-only view makes it reachable — and a composer the client
      // does not render is still one fetch away for anyone who looks.
      //
      // Refuses rather than silently no-ops: a swallowed write on a legal
      // document is worse than an error the caller can show.
      if (isTrue(p.qpo_archived)) {
        return bad(409, 'This consultation has been closed. The thread is read-only.',
          { archived: true });
      }

      const stage = StageConfig.resolveStageKey(p.qpo_workflow_stage);
      if (!COMMENTABLE_STAGES.includes(stage)) {
        return bad(409, 'Comments are open while the draft is under review only.', {
          currentStage: p.qpo_workflow_stage,
          commentableFrom: COMMENTABLE_STAGES,
        });
      }

      // The review WINDOW governs alongside the round cap. draft-under-review
      // is clocked from the moment the draft went out and does not re-anchor,
      // so a thread cannot outlive the review it belongs to. A deal with NO
      // stamp is not blocked — an absent clock is a data gap, not a closed
      // window, and there are live clones carrying an empty value.
      const expiresAt = toDate(p.qpo_stage_expires_at);
      if (expiresAt && Date.now() > expiresAt.getTime()) {
        return bad(409, 'The review window for this draft has closed.', {
          expiredAt: expiresAt.toISOString(),
        });
      }

      // Parsed BEFORE authorisation because the homeowner's round gate is
      // computed from it.
      let thread = [];
      if (p.qpo_draft_comments) {
        try {
          const parsed = JSON.parse(p.qpo_draft_comments);
          if (!Array.isArray(parsed)) throw new Error('not an array');
          thread = parsed;
        } catch (e) {
          // A thread that will not parse is still a record of a negotiation.
          // Refuse rather than start a fresh array on top of it.
          console.error(`post-comment: unparseable thread on deal ${dealId}`);
          return bad(500, 'Could not read the comment thread. Please contact support@scopifyapp.com.');
        }
      }

      // contract.html posts credentials at the TOP LEVEL of the body; OS
      // posts inside `data`. Accept either shape, same as
      // request-final-contract, so the guard cannot be defeated by — or
      // broken by — a caller using the other convention.
      const role = String(data?.role ?? reqBody.role ?? '').trim().toLowerCase();
      const architectEmail = String(p.qpo_matched_architect || '').trim().toLowerCase();

      let authorName = '';
      let arch = null;

      if (role === 'homeowner') {
        const claimedEmail = String(data?.email ?? reqBody.email ?? '').trim().toLowerCase();
        const claimedLast4 = String(data?.phoneLast4 ?? reqBody.phoneLast4 ?? '').replace(/\D/g, '');
        const dealEmail    = String(p.qpo_homeowner_email || '').trim().toLowerCase();
        const dealLast4    = String(p.qpo_homeowner_phone || '').replace(/\D/g, '').slice(-4);

        if (!claimedEmail || claimedLast4.length !== 4) return bad(401, 'Verification required');
        if (!dealEmail || dealLast4.length !== 4) {
          console.error(`post-comment: deal ${dealId} has no verifiable homeowner credentials`);
          return bad(409, 'This QPO is missing homeowner contact details — please contact your architect');
        }
        if (claimedEmail !== dealEmail || claimedLast4 !== dealLast4) {
          console.warn(`post-comment: credential mismatch on deal ${dealId}`);
          return bad(403, 'Verification failed');
        }

        // ROUND GATE — homeowner only. Two reviews of the draft. Adding to a
        // round already open is free; opening a new one spends a review.
        // The architect is NOT capped: replying does not consume the
        // homeowner's allowance, and an architect must always be able to
        // answer a live thread.
        if (!StageConfig.canHomeownerComment(thread)) {
          return bad(409,
            'You\u2019ve used both reviews of this draft. Request the final contract to move forward.', {
              draftRoundsUsed: StageConfig.countDraftRounds(thread),
              maxDraftRounds: StageConfig.MAX_DRAFT_ROUNDS,
            });
        }

        authorName = String(p.qpo_homeowner_name || '').trim() || 'Homeowner';

      } else if (role === 'architect') {
        const claimed = String(data?.architectEmail ?? reqBody.architectEmail ?? '').trim().toLowerCase();
        if (!claimed) return bad(400, 'Missing required field: architectEmail');
        if (!architectEmail || claimed !== architectEmail) {
          return bad(403, 'This consultation belongs to another architect.');
        }
        arch = await lookupArchitect(architectEmail);
        authorName = arch.architectName || 'Your architect';

      } else {
        return bad(400, "role must be 'homeowner' or 'architect'");
      }

      const bodyText = String(data?.body ?? reqBody.body ?? '').trim();
      if (!bodyText) return bad(400, 'Comment is empty');
      if (bodyText.length > MAX_COMMENT_CHARS) {
        return bad(413, `Comment is too long — ${MAX_COMMENT_CHARS} characters maximum.`);
      }

      // Read-modify-write; HubSpot has no compare-and-set. The deal was read
      // by id above — read-after-write consistent, unlike search — so the
      // window is one request wide, and a two-party thread that emails the
      // other side on every post has no concurrent-post pressure.
      thread.push({
        id: `c${thread.length + 1}-${Date.now()}`,
        author: role,
        authorName,
        body: bodyText,
        at: Date.now(),
        // The low end as it stood when this was written. Scope is not
        // editable from draft-under-review, so this should hold steady
        // across a thread — if it ever moves, the thread says where.
        costAtPost: toNum(p.qpo_low_end_cost),
      });

      const serialized = JSON.stringify(thread);
      if (serialized.length > MAX_THREAD_CHARS) {
        // Never drop the oldest entry to make room. A silently truncated
        // negotiation record is worse than a refusal to add to it.
        return bad(413, 'This thread has reached its maximum length. Please continue with your architect directly.');
      }

      // The ONLY property written by this action. No stage, no clock, no scope.
      try {
        await patchDeal(dealId, { qpo_draft_comments: serialized });
      } catch (e) {
        console.error('post-comment PATCH failed:', e.message);
        return bad(500, 'Failed to save your comment');
      }

      // Notify the OTHER party. The comment body is deliberately NOT sent:
      // an excerpt drives clicks but puts the conversation back into inboxes,
      // which is exactly what one shared thread exists to prevent.
      try {
        if (role === 'homeowner') {
          if (architectEmail) {
            await sendNotification('homeowner-comment-posted', architectEmail, {
              homeownerName: String(p.qpo_homeowner_name || '').trim() || 'Your homeowner',
              homeownerAddress: p.qpo_homeowner_address || '',
            });
          } else {
            console.error(`post-comment: no architect on deal ${dealId}`);
          }
        } else {
          const to = String(p.qpo_homeowner_email || '').trim();
          if (to) {
            await sendNotification('architect-comment-posted', to, {
              firstName: String(p.qpo_homeowner_name || '').trim().split(/\s+/)[0] || 'there',
              architectName: arch.architectName,
              architectFirm: arch.architectFirm,
              cloneDealId: dealId,
            });
          } else {
            console.error(`post-comment: no homeowner email on deal ${dealId}`);
          }
        }
      } catch (e) {
        console.error('post-comment notification failed:', e.message);
      }

      return ok({
        success: true,
        comments: thread,
        draftRounds: {
          used: StageConfig.countDraftRounds(thread),
          max: StageConfig.MAX_DRAFT_ROUNDS,
        },
      });
    }

    // ══════════════════════════════════════════════════════════
    // SAVE-SIGNERS — persist who is signing, before they sign
    // ══════════════════════════════════════════════════════════
    // A name correction and a co-signer are PREPARATION, not signature. They
    // were held in page state only, so logging out lost them and the
    // homeowner had to redo the work — and a partner's name entered in one
    // session was gone by the next.
    //
    // Deliberately does NOT stamp qpo_homeowner_signed_at. Accepting is the
    // affirmative act and nothing here may anticipate it: a saved name is a
    // record of who intends to sign, never evidence that they did.
    if (action === 'save-signers') {
      const p = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_homeowner_email', 'qpo_homeowner_phone',
        'qpo_homeowner_name', 'qpo_homeowner_signed_at',
        'qpo_name_before_correction', 'qpo_archived',
      ]);

      // ARCHIVED GUARD. Until 1 Sep 2026 get-contract.js returned 410 on any
      // archived clone, so this path was unreachable on a dead deal and no
      // write in this file ever checked qpo_archived. Opening that read path
      // to a read-only view makes it reachable — and a composer the client
      // does not render is still one fetch away for anyone who looks.
      //
      // Refuses rather than silently no-ops: a swallowed write on a legal
      // document is worse than an error the caller can show.
      if (isTrue(p.qpo_archived)) {
        return bad(409, 'This contract has been closed and can no longer be signed.',
          { archived: true });
      }

      const stage = StageConfig.resolveStageKey(p.qpo_workflow_stage);
      if (stage !== 'awaiting-signature') {
        return bad(409, 'Signers can only be set while the contract is awaiting signature.',
          { currentStage: p.qpo_workflow_stage });
      }
      if (p.qpo_homeowner_signed_at) {
        return bad(409, 'This contract has already been signed.');
      }

      const claimedEmail = String(data?.email ?? reqBody.email ?? '').trim().toLowerCase();
      const claimedLast4 = String(data?.phoneLast4 ?? reqBody.phoneLast4 ?? '').replace(/\D/g, '');
      const dealEmail    = String(p.qpo_homeowner_email || '').trim().toLowerCase();
      const dealLast4    = String(p.qpo_homeowner_phone || '').replace(/\D/g, '').slice(-4);
      if (!claimedEmail || claimedLast4.length !== 4) return bad(401, 'Verification required');
      if (!dealEmail || claimedEmail !== dealEmail || claimedLast4 !== dealLast4) {
        return bad(403, 'Verification failed');
      }

      const props2 = {};
      const onRecord = String(p.qpo_homeowner_name || '').trim();
      const signer   = String(data?.signerName ?? '').trim();
      if (signer && signer !== onRecord) {
        props2.qpo_homeowner_name = signer.slice(0, 120);
        props2.qpo_name_corrected_at = Date.now();
        // Only on the FIRST correction — a second edit must not overwrite
        // what the record originally said.
        if (!p.qpo_name_before_correction) {
          props2.qpo_name_before_correction = onRecord.slice(0, 120);
        }
      }
      if (typeof data?.cosignerName === 'string') {
        props2.qpo_cosigner_name = data.cosignerName.trim().slice(0, 120);
      }

      if (Object.keys(props2).length) {
        try {
          await patchDeal(dealId, props2);
        } catch (e) {
          console.error('save-signers PATCH failed:', e.message);
          return bad(500, 'Could not save');
        }
      }
      return ok({ success: true, saved: true });
    }

    // ══════════════════════════════════════════════════════════
    // NOTIFY-REVISION — tell the homeowner the draft changed
    // ══════════════════════════════════════════════════════════
    // NOT a re-send, despite how it reads on the card. contract-render.js
    // renders LIVE values until the contract freezes at awaiting-signature,
    // so the homeowner's page already shows the revision the moment
    // update-scope saves it. No document moves here. The only thing missing
    // is that the homeowner has no reason to go and look, and this supplies
    // it — which is why the action is named for the notification and not
    // for a send.
    //
    // NOT a WORKFLOW_ACTIONS entry, deliberately. Those call
    // buildStageProps(), and the deal is already AT draft-under-review — a
    // no-op transition would rewrite qpo_stage_expires_at and hand the
    // homeowner a fresh 72 hours on every revision. The window is anchored
    // at draft 1 and does not re-anchor. So this writes the dirty flag and
    // nothing else.
    if (action === 'notify-revision') {
      const p = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_matched_architect', 'qpo_draft_dirty',
        'qpo_homeowner_email', 'qpo_homeowner_name',
        // The deadline, and the zone to render it in. Shown in the
        // HOMEOWNER's local time, not the server's or the architect's.
        'qpo_stage_expires_at', 'qpo_homeowner_zip',
        // The thread the revision posts itself to, and the figures the
        // entry snapshots. The rate is the clone's frozen one.
        'qpo_draft_comments', 'qpo_low_end_cost', 'qpo_total_cost', 'qpo_fee_rate',
      ]);

      const stage = StageConfig.resolveStageKey(p.qpo_workflow_stage);
      if (stage !== 'draft-under-review') {
        return bad(409, 'A revision can only be announced while the draft is under review.',
          { currentStage: p.qpo_workflow_stage });
      }

      const claimed = String(data?.architectEmail ?? reqBody.architectEmail ?? '').trim().toLowerCase();
      const matched = String(p.qpo_matched_architect || '').trim().toLowerCase();
      if (!claimed) return bad(400, 'Missing required field: architectEmail');
      if (!matched || claimed !== matched) {
        return bad(403, 'This consultation belongs to another architect.');
      }

      // Nothing changed since the homeowner last saw it, so there is nothing
      // to announce. Refusing beats emailing them an identical document.
      if (p.qpo_draft_dirty !== 'true') {
        return bad(409, 'Nothing has changed since the homeowner last reviewed the draft.');
      }

      // The name is needed for the thread entry, so the lookup moves
      // AHEAD of the write. If it fails, nothing has changed yet.
      let arch;
      try {
        arch = await lookupArchitect(matched);
      } catch (e) {
        console.error('notify-revision architect lookup failed:', e.message);
        return bad(500, 'Could not notify the homeowner');
      }

      // ── The revision posts ITSELF to the thread ──────────────
      // A scope change made without a comment IS the comment. The
      // contract renders live values and can never show what the
      // homeowner saw last week, so the thread is the only record of
      // what moved and when. kind:'revision' keeps it out of the round
      // count — see conversationalTurns() in stage-config.js.
      let thread = [];
      if (p.qpo_draft_comments) {
        try {
          const parsed = JSON.parse(p.qpo_draft_comments);
          if (!Array.isArray(parsed)) throw new Error('not an array');
          thread = parsed;
        } catch (e) {
          // Same rule as post-comment: a thread that will not parse is
          // still a record of a negotiation. Announce the revision, but
          // never start a fresh array on top of it.
          console.error(`notify-revision: unparseable thread on deal ${dealId}`);
          thread = null;
        }
      }

      const patchProps = { qpo_draft_dirty: 'false' };

      if (thread) {
        const note = String(data?.note ?? reqBody.note ?? '').trim().slice(0, MAX_REVISION_NOTE_CHARS);
        thread.push({
          id: `r${thread.length + 1}-${Date.now()}`,
          author: 'architect',
          authorName: arch.architectName || 'Your architect',
          kind: 'revision',
          body: revisionEntryBody(p, note),
          at: Date.now(),
          costAtPost: toNum(p.qpo_low_end_cost),
        });

        const serialized = JSON.stringify(thread);
        if (serialized.length > MAX_THREAD_CHARS) {
          // post-comment REFUSES here. This deliberately does not:
          // failing to tell a homeowner their scope moved is worse than
          // a thread missing one entry. The email still goes.
          console.error(`notify-revision: thread full on deal ${dealId}, entry skipped`);
        } else {
          patchProps.qpo_draft_comments = serialized;
        }
      }

      try {
        await patchDeal(dealId, patchProps);
      } catch (e) {
        console.error('notify-revision PATCH failed:', e.message);
        return bad(500, 'Could not notify the homeowner');
      }

      const to = String(p.qpo_homeowner_email || '').trim();
      if (to) {
        try {
          await sendNotification('homeowner-draft-revised', to, {
            firstName: String(p.qpo_homeowner_name || '').trim().split(/\s+/)[0] || 'there',
            architectName: arch.architectName,
            architectFirm: arch.architectFirm,
            cloneDealId: dealId,
            expiresAt: p.qpo_stage_expires_at || null,
            timeZone: StageConfig.timeZoneForZip(p.qpo_homeowner_zip),
          });
        } catch (e) {
          console.error('notify-revision notification failed:', e.message);
        }
      } else {
        console.error(`notify-revision: no homeowner email on deal ${dealId}`);
      }

      return ok({ success: true, notified: true });
    }

    // ══════════════════════════════════════════════════════════
    // SEVEN-BEAT WORKFLOW ACTIONS
    // ══════════════════════════════════════════════════════════
    if (WORKFLOW_ACTIONS[action]) {
      const spec = WORKFLOW_ACTIONS[action];

      const p = await fetchDeal(dealId, [
        'qpo_workflow_stage', 'qpo_homeowner_zip', 'qpo_homeowner_email',
        'qpo_homeowner_name', 'qpo_source_deal_id', 'qpo_matched_architect',
        'qpo_onsite_required', 'qpo_discovery_held_at', 'qpo_onsite_completed_at',
        'qpo_revision_rounds', 'qpo_low_end_cost',
        // Read by send-draft's fee backstop and by issue-final-contract's
        // fee computation. HubSpot returns only what is asked for, so
        // omitting it here makes both read undefined and pass silently.
        'qpo_fee_rate',
        // NOT fetched: architect_fee_total and architect_retainer_1..4.
        // Those HubSpot calc props hardcode 7.5% and are no longer read on
        // any path. Re-adding them to this list is how the 7.5% figure
        // creeps back onto a contract; compute from qpo-cost.js instead.
        'qpo_homeowner_phone', 'qpo_homeowner_address',
        // sign-contract compares the signature against the name of record,
        // and hands the architect's payment link back once it commits.
        'qpo_payment_url',
        // The FROZEN retainer, for the hired notification. The live
        // architect_retainer_1 is fetched above for the issue-time snapshot;
        // this is the value the signed contract actually carries.
        'architect_retainer_1_snapshot',
        // Archived guard, below. Cheap to fetch, silent to omit.
        'qpo_archived',
        // Homeowner lights (3 Nov 2026): send-draft waits on the light.
        'qpo_slot_start_at', 'qpo_homeowner_light', 'qpo_architect_light_decision',
        // Cover note (5 Nov 2026): send-draft and issue-final-contract append
        // the architect's note to the existing thread, never over it.
        'qpo_draft_comments',
      ]);

      // The architect's optional note, read once for both actions that take
      // one. Never on auto-issue: no architect is present to have written it.
      const coverNote = data?.autoIssue === true ? ''
        : String(data?.note ?? reqBody.note ?? '').trim().slice(0, MAX_COVER_NOTE_CHARS);

      // ARCHIVED GUARD, covering EVERY workflow transition in one place —
      // send-draft, request-final-contract, issue-final-contract and, the
      // one that matters most, sign-contract.
      //
      // Until 1 Sep 2026 get-contract.js returned 410 on any archived clone,
      // so nothing in this file ever needed to check qpo_archived and
      // nothing did. Opening that read path to a read-only view makes all of
      // these reachable on a dead deal. A signature landing on an archived
      // clone would convert a consultation the architect had already closed,
      // and bind them to pricing that expired with it.
      //
      // Placed BEFORE the stage guard on purpose: archived is the more
      // fundamental fact, and "not valid from stage X" would be a confusing
      // thing to tell someone whose consultation was closed.
      if (isTrue(p.qpo_archived)) {
        return bad(409, 'This consultation has been closed and can no longer be changed.', {
          archived: true,
          currentStage: p.qpo_workflow_stage,
        });
      }

      const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
      const currentStage = StageConfig.resolveStageKey(p.qpo_workflow_stage);
      const onsiteRequired = isTrue(p.qpo_onsite_required);

      // Stage guard. Legacy keys resolve first, so an in-flight deal on
      // a retired stage lands on its surviving equivalent and passes.
      // Sweep auto-issue at review-window close: draft-under-review →
      // awaiting-signature directly. ONLY with the autoIssue marker; the
      // architect's own click still goes through issuing-final-contract.
      const autoIssueFromReview =
        action === 'issue-final-contract' &&
        data?.autoIssue === true &&
        currentStage === 'draft-under-review';
      if (!spec.from.includes(currentStage) && !autoIssueFromReview) {
        return bad(409, `Action ${action} not valid from stage ${p.qpo_workflow_stage || '(unset)'}`, {
          currentStage: p.qpo_workflow_stage,
          expected: spec.from,
        });
      }

      let props = {};
      let responseExtra = {};
      // Notifications are queued rather than fired inline. An email that goes
      // out ahead of a PATCH that then fails is worse than a late email.
      let pendingNotify = null;
      let pendingHomeownerNotify = null;

      // ── complete-discovery ─────────────────────────────────
      // The architect closes discovery and takes the pen. If nothing
      // stamped held (no join webhook yet), stamp it now so the clock
      // has an anchor — but never overwrite a held time that exists.
      if (action === 'complete-discovery') {
        if (!toDate(p.qpo_discovery_held_at)) {
          props.qpo_discovery_held_at = Date.now();
        }
        if (data?.onsiteRequired !== undefined) {
          props.qpo_onsite_required = isTrue(data.onsiteRequired) ? 'true' : 'false';
        }

        const anchor = toDate(props.qpo_discovery_held_at) || draftAnchor(p);
        Object.assign(props, buildStageProps('preparing-draft', tz, {
          onsiteRequired: props.qpo_onsite_required !== undefined
            ? isTrue(props.qpo_onsite_required)
            : onsiteRequired,
          anchorTime: anchor,
        }));
        // TODO(notify): homeowner — discovery complete, architect drafting
      }

      // ── flag-onsite ────────────────────────────────────────
      // Mid-stage. Recompute the expiry from the ORIGINAL discovery
      // anchor so a late flag doesn't extend the deadline.
      if (action === 'flag-onsite') {
        if (onsiteRequired) {
          return bad(409, 'On-site already flagged on this QPO');
        }
        props.qpo_onsite_required = 'true';
        Object.assign(props, buildStageProps('preparing-draft', tz, {
          onsiteRequired: true,
          anchorTime: draftAnchor(p),
          stampMilestones: false,
        }));
        responseExtra.extendedBy = StageConfig.ONSITE_ADDITIONAL_HOURS;
        // TODO(notify): homeowner — on-site visit required, timeline extended
      }

      // ── complete-onsite ────────────────────────────────────
      // Stamps the visit. Does NOT move the stage — the architect is
      // still mid-draft. Unblocks send-draft.
      if (action === 'complete-onsite') {
        if (!onsiteRequired) {
          return bad(409, 'No on-site was flagged on this QPO');
        }
        props.qpo_onsite_completed_at = Date.now();
        // TODO(notify): homeowner — on-site complete
      }

      // ── send-draft ─────────────────────────────────────────
      // Non-binding. No signature capability. Blocked while a flagged
      // on-site is outstanding.
      if (action === 'send-draft') {
        if (onsiteRequired && !toDate(p.qpo_onsite_completed_at)) {
          return bad(409, 'On-site is flagged but not completed — cannot send draft');
        }

        // ── Light gate (3 Nov 2026) ──────────────────────────
        // A draft goes only on green, or on the architect's Pursue. Before
        // the homeowner answers there is nothing to act on yet; the sweep
        // turns a silent homeowner yellow 24 hours after the call.
        const verdict = lightVerdict(p);
        if (verdict === 'free') {
          return bad(409, 'You passed on this consultation.', { light: p.qpo_homeowner_light || null });
        }
        if (verdict === 'pending') {
          const rawFirst = (p.qpo_homeowner_name || '').trim().split(/\s+/)[0];
          const first = rawFirst ? rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1) : 'The homeowner';
          return bad(409, p.qpo_homeowner_light
            ? 'Choose Pursue or Pass before sending the draft.'
            : `${first} hasn't said how the consultation went yet. That answer comes in within 24 hours of the call.`,
            { needsLightDecision: !!p.qpo_homeowner_light, light: p.qpo_homeowner_light || null });
        }

        // ── Contract gate ────────────────────────────────────
        // Nothing reaches a homeowner without the architect affirming, on
        // this click, that these are their terms. Required on EVERY
        // issuance, not once per architect: the document changes between
        // drafts, a homeowner comment may have prompted a rate change, and
        // this is the last look before it leaves.
        //
        // scopify_profile_complete deliberately does NOT cover this. That
        // flag means presentable — matchable, bookable, billable. Contract
        // readiness is enforced here, at the moment it matters, so an
        // architect is never held out of a paid consultation over a
        // contract nobody has asked for yet.
        const terms = await lookupArchitectTerms(p.qpo_matched_architect);
        if (!terms) {
          return bad(409, 'Your architect record could not be read — cannot send a draft.');
        }
        if (data?.confirmTerms !== true) {
          return bad(409, 'Confirm your contract terms before sending this draft.', {
            needsTermsConfirmation: true,
            termsConfirmedAt: terms.termsConfirmedAt,
          });
        }
        if (!terms.sections.architect_services_included.trim()) {
          return bad(409, 'Your contract has no scope of services. Add it on your profile.', {
            needsTermsConfirmation: true,
          });
        }

        // Fee-rate backstop. qpo_fee_rate is normally set by the draft-prep
        // modal via set-fee-rate. If it is still empty there is nothing for
        // qpo-cost.js to compute against: contract-render.js throws rather
        // than render a feeless document, and issue-final-contract would
        // refuse days later. Fall back to the architect's own live rate now
        // rather than there.
        if (toNum(p.qpo_fee_rate) === null) {
          if (terms.feeRate === null) {
            return bad(409,
              'Set a fee rate for this project before sending the draft.',
              { needsFeeRate: true });
          }
          props.qpo_fee_rate = String(terms.feeRate);
        }

        Object.assign(props, buildStageProps('draft-under-review', tz));
        props.qpo_draft_dirty = 'false';

        await stampTermsConfirmed(terms.contactId);

        const arch = await lookupArchitect(p.qpo_matched_architect);

        if (coverNote) {
          const t = threadWithCoverNote(p.qpo_draft_comments, coverNote,
            arch.architectName, toNum(p.qpo_low_end_cost), dealId);
          if (t) props.qpo_draft_comments = t;
        }

        pendingNotify = {
          type: 'homeowner-draft-ready',
          to: p.qpo_homeowner_email,
          data: {
            firstName: (p.qpo_homeowner_name || '').trim().split(/\s+/)[0] || 'there',
            architectName: arch.architectName,
            architectFirm: arch.architectFirm,
            cloneDealId: dealId,
            note: coverNote,
          },
        };
      }

      // ── request-final-contract ─────────────────────────────
      // Homeowner's button. Labelled "Request Final Contract", not
      // "Approve" — same click, materially different legal posture.
      if (action === 'request-final-contract') {
        // Caller scoping. contract.html already sends email + phoneLast4; until
        // now this action ignored them and advanced on whatever dealId arrived,
        // so anyone who could guess a clone id could drive someone else's deal.
        // Same scoping get-contract.js applies on read.
        // contract.html posts these at the TOP LEVEL of the body, not inside
        // `data`. Accept either shape so the guard can't be defeated by, or
        // broken by, a caller using the other convention.
        const claimedEmail = String(data?.email ?? reqBody.email ?? '').trim().toLowerCase();
        const claimedLast4 = String(data?.phoneLast4 ?? reqBody.phoneLast4 ?? '').replace(/\D/g, '');
        const dealEmail    = String(p.qpo_homeowner_email || '').trim().toLowerCase();
        const dealLast4    = String(p.qpo_homeowner_phone || '').replace(/\D/g, '').slice(-4);

        if (!claimedEmail || claimedLast4.length !== 4) {
          return bad(401, 'Verification required');
        }
        // Fail CLOSED but say so loudly: a deal missing credentials is a data
        // problem, not an intrusion, and the homeowner needs a way forward.
        if (!dealEmail || dealLast4.length !== 4) {
          console.error(`request-final-contract: deal ${dealId} has no verifiable homeowner credentials`);
          return bad(409, 'This QPO is missing homeowner contact details — please contact your architect');
        }
        if (claimedEmail !== dealEmail || claimedLast4 !== dealLast4) {
          console.warn(`request-final-contract: credential mismatch on deal ${dealId}`);
          return bad(403, 'Verification failed');
        }

        Object.assign(props, buildStageProps('issuing-final-contract', tz));
        pendingNotify = {
          type: 'architect-final-requested',
          to: p.qpo_matched_architect,
          data: {
            homeownerName: p.qpo_homeowner_name || 'Your homeowner',
            homeownerAddress: p.qpo_homeowner_address || '',
          },
        };
      }

      // ── issue-final-contract ───────────────────────────────
      // The mandatory architect gate. Freezes values and increments
      // the round counter. Re-issue re-freezes.
      if (action === 'issue-final-contract') {
        // ── THE FREEZE ───────────────────────────────────────
        // NO SECOND AFFIRMATION. The architect confirmed their terms at
        // send-draft, and issuance is delivery, not a second decision.
        //
        // Asking again here was a trap, not a safeguard. By the time this
        // runs the review window has closed, so an architect who answered
        // "no, I need to revise my terms" had nowhere to go — the only
        // exit was re-drafting against a window that no longer existed.
        // The place to notice a terms problem is DURING review, while the
        // stage is open and the profile is still live; that is why the
        // freeze happens here, at the close of review, rather than at
        // send-draft. Editing the Contract tab mid-review is the intended
        // correction path and it still reaches this document.
        //
        // Removing this also unblocks AUTO-ISSUE. stage-expiry-sweep.js
        // posts { autoIssue: true } with no confirmTerms, so this gate
        // refused every automatic issuance — and because a refusal writes
        // nothing, the deal kept matching the query and re-sent
        // architect-final-blocked on every pass. The affirmation from
        // send-draft carries; nothing is signed on the architect's behalf
        // without one.
        //
        // The scope-of-services check below STAYS. That is a validity
        // test, not a consent question: a contract with no scope renders
        // as an empty Part 3 regardless of who confirmed what.
        const terms = await lookupArchitectTerms(p.qpo_matched_architect);
        if (!terms) {
          return bad(409, 'Your architect record could not be read — cannot issue a contract.');
        }
        if (!terms.sections.architect_services_included.trim()) {
          return bad(409, 'Your contract has no scope of services. Add it on your profile.', {
            needsTermsConfirmation: true,
          });
        }

        // ── THE FEE IS COMPUTED, NEVER READ FROM HUBSPOT ─────
        // architect_fee_total and architect_retainer_1..4 are HubSpot
        // calculated properties whose formula HARDCODES 7.5%. They ignore
        // qpo_fee_rate entirely. contract-render.js stopped reading them
        // for exactly this reason; this path had not caught up.
        //
        // The old code read architect_fee_total, then compared it against
        // computeFeeBundle() and refused on disagreement, reporting the gap
        // as a HubSpot equation that had not finished recomputing. It never
        // was recomputing. On every deal at a rate other than 7.5 the two
        // numbers disagree permanently, so the guard rejected the issue
        // forever with a message telling the architect to wait — e.g. a
        // 5.5% deal on a 578,195 low end reads 43,360 against a true fee of
        // 31,800 and can never be issued.
        //
        // Derived here through the same qpo-cost.js engine the scope editor,
        // the client preview and contract-render.js use, so there is exactly
        // one fee formula in the system and the frozen snapshot matches the
        // document. The stored calc props are legacy display only and are
        // no longer read on any path.
        const lowEnd = toNum(p.qpo_low_end_cost);

        // Null guard, kept and moved to the real input. computeFee() coerces
        // a null cost to 0 rather than returning null, so an unpopulated low
        // end would otherwise freeze a $0 fee onto a signable contract —
        // indistinguishable from a legitimate zero.
        if (lowEnd === null) {
          return bad(409,
            'Cannot issue a contract with no construction cost. ' +
            'Check that qpo_low_end_cost is populated on this deal.',
            { qpoLowEndCost: p.qpo_low_end_cost ?? null });
        }

        // A missing or out-of-band rate returns null fee AND null retainers.
        // Refuse rather than invent one; there is no house fee rate.
        const bundle = QpoCost.computeFeeBundle(lowEnd, p.qpo_fee_rate);
        if (bundle.fee === null || !bundle.retainers) {
          return bad(409,
            'Set a fee rate for this project before issuing the contract.',
            { needsFeeRate: true, feeRate: p.qpo_fee_rate ?? null });
        }

        const fee = bundle.fee;

        // ── Retainer 1 invoice link — REQUIRED ───────────────
        // Per-deal, not per-architect: a fixed-amount link has to match THIS
        // retainer, and retainer 1 differs on every project.
        //
        // Required, not optional, as of Aug 2026. It was optional, which put
        // the homeowner's very next step — paying to start work — outside the
        // system on whatever the architect got around to sending later. It
        // also made the field write-once at issue with no way to add a link
        // afterward short of burning a revision round, because this is the
        // only path that writes the property.
        //
        // An existing value satisfies the requirement. A re-issue after a
        // revision round must not force the architect to retype a link the
        // deal already carries, and the overlay seeds its input from
        // get-qpos.js for the same reason.
        const priorUrl = String(p.qpo_payment_url || '').trim();
        const postedUrl = typeof data?.paymentUrl === 'string'
          ? data.paymentUrl.trim() : '';

        if (postedUrl && !/^https:\/\//i.test(postedUrl)) {
          return bad(400, 'The payment link must be a full https:// URL.');
        }
        // REQUIRED ON THE MANUAL PATH ONLY, waived on auto-issue.
        //
        // An architect clicking Issue is present and can paste a link, so
        // the requirement costs them nothing and enforces the habit. The
        // sweep is the opposite case by definition: auto-issue exists for
        // the architect who has GONE QUIET, and a quiet architect is
        // exactly the one who never opened the card to add a link. Holding
        // the gate there stranded the deal in the one population the
        // feature was built to serve — and because a refusal writes
        // nothing, it re-sent architect-final-blocked on every sweep.
        //
        // Safe to waive because the homeowner is never left without a next
        // step: send-notification's homeowner-contract-signed renders a
        // no-link branch that confirms the signature and says the link is
        // coming, and set-payment-url emails them the moment a first link
        // lands on a signed deal.
        //
        // This is the ONLY place autoIssue is read. It was passed by
        // stage-expiry-sweep.js from the start and ignored everywhere,
        // which is why the sweep's issuances failed silently.
        const isAutoIssue = data?.autoIssue === true;
        if (!postedUrl && !priorUrl && !isAutoIssue) {
          return bad(409,
            'Add the retainer payment link before issuing. The homeowner pays ' +
            'the first retainer straight from the signed contract.',
            { needsPaymentUrl: true,
              retainer1: bundle.retainers[0] });
        }
        if (postedUrl) {
          props.qpo_payment_url = postedUrl.slice(0, 500);
        }

        // EVERY refusal above this line runs before the first side effect —
        // the snapshot writes are below. An issue
        // that gets rejected must leave the deal exactly as it found it.

        const snapshot = {
          architect_fee_total_snapshot:  fee,
          qpo_low_end_cost_snapshot:     lowEnd,
          architect_retainer_1_snapshot: bundle.retainers[0],
          architect_retainer_2_snapshot: bundle.retainers[1],
          architect_retainer_3_snapshot: bundle.retainers[2],
          architect_retainer_4_snapshot: bundle.retainers[3],
        };

        // Defensive assertion. Every value above is now computed locally and
        // guarded, so this should be unreachable — but a half-written freeze
        // on a signable document is worth one more pass. Refuse rather than
        // half-freeze.
        for (const [k, v] of Object.entries(snapshot)) {
          if (v === null) {
            return bad(409, `Snapshot aborted — ${k.replace('_snapshot', '')} did not resolve`, {
              partialSnapshot: snapshot,
            });
          }
        }

        Object.assign(props, snapshot);

        // ── The prose freeze ─────────────────────────────────
        // Until this moment contract-render.js reads the five sections
        // live off the architect's Contact, which is right while the
        // architect holds the pen. From here the homeowner has a signable
        // document and 36 hours, and an edit to the Contract tab in that
        // window would change what they sign without telling either party.
        //
        // Written on EVERY issue, so a re-issue re-freezes
        // against whatever the architect has since changed rather than
        // pinning the contract to the first attempt.
        //
        // Renewal months rides along because Part 6 renders a sentence
        // from it. Fee rate does not — it is already frozen as the
        // qpo_fee_rate scalar the HubSpot equations cascade from, and
        // burying it in JSON would break the fee and retainer calcs.
        props.qpo_contract_snapshot = JSON.stringify({
          v: 1,
          frozenAt: new Date().toISOString(),
          renewalMonths: terms.renewalMonths,
          sections: terms.sections,
        });

        // stampTermsConfirmed() REMOVED here, with the affirmation it
        // recorded. architect_terms_confirmed_at means "the architect
        // affirmed these terms at this moment" — writing it on a path that
        // no longer asks would backdate a confirmation nobody gave, and on
        // an auto-issue would record one with no human present at all.
        // send-draft still stamps it, which is where the affirmation is.

        const rounds = toNum(p.qpo_revision_rounds) || 0;
        props.qpo_revision_rounds = rounds + 1;
        props.qpo_final_issued_at = Date.now();

        // The architect's SIGNATURE. Issuing is the affirmative act — the
        // confirmation in OS says so before the click. From here the
        // homeowner receives a contract already executed by one party.
        props.qpo_architect_signed_at = Date.now();

        Object.assign(props, buildStageProps('awaiting-signature', tz));
        responseExtra.round = rounds + 1;
        responseExtra.snapshot = snapshot;

        const arch = await lookupArchitect(p.qpo_matched_architect);

        // Recorded on the thread, NOT in qpo_contract_snapshot. The note is
        // correspondence about the contract, never part of it, so it stays
        // out of the frozen document by construction.
        if (coverNote) {
          const t = threadWithCoverNote(p.qpo_draft_comments, coverNote,
            arch.architectName, lowEnd, dealId);
          if (t) props.qpo_draft_comments = t;
        }

        pendingNotify = {
          type: 'homeowner-final-issued',
          to: p.qpo_homeowner_email,
          data: {
            firstName: (p.qpo_homeowner_name || '').trim().split(/\s+/)[0] || 'there',
            architectName: arch.architectName,
            architectFirm: arch.architectFirm,
            cloneDealId: dealId,
            note: coverNote,
          },
        };
      }

      // ── sign-contract ──────────────────────────────────────
      // Terminal. Captures the signatures, flips status, archives the
      // losing clones.
      //
      // SIGNER 1 is locked to qpo_homeowner_name in the UI — only the
      // homeowner of record signs. A correction is written to the RECORD
      // here, not held as a one-off signature string: the name they sign
      // under becomes the name Scopify holds them as everywhere. That is
      // what stops a different name being slipped in.
      //
      // SIGNER 2 is free text. Scopify has no record of a spouse, and it is
      // the account holder who adds them. Deal-only — never written to the
      // Contact, which would confuse who can actually sign in.
      if (action === 'sign-contract') {
        // ── Offer expiry gate ────────────────────────────────
        // The sweep archives at the end of the 36-hour window, but it runs
        // hourly. Without this a page left open, or a link opened between
        // passes, lets a signature land after the offer has lapsed — and
        // the architect is bound to construction pricing that has expired.
        // Part 6 clause A states this window in the contract itself.
        const offerExpiresMs = Date.parse(p.qpo_stage_expires_at || '');
        if (Number.isFinite(offerExpiresMs) && Date.now() > offerExpiresMs) {
          return bad(409,
            'This contract offer has expired and can no longer be signed. ' +
            'Your architect can issue a new one with current pricing.',
            { expired: true, expiredAt: new Date(offerExpiresMs).toISOString() });
        }

        const onRecord = String(p.qpo_homeowner_name || '').trim();
        const signed   = String(data?.signerName ?? '').trim();
        if (!signed) return bad(400, 'A signature is required.');

        if (signed !== onRecord) {
          // Keep what it was. A legal name changing minutes before signature
          // is exactly what you would want to see afterwards if the
          // signature were ever disputed.
          props.qpo_homeowner_name = signed.slice(0, 120);
          props.qpo_name_corrected_at = Date.now();
          props.qpo_name_before_correction = onRecord.slice(0, 120);
          responseExtra.nameCorrected = { from: onRecord, to: signed };
        }

        const cosigner = String(data?.cosignerName ?? '').trim();
        if (cosigner) props.qpo_cosigner_name = cosigner.slice(0, 120);

        props.qpo_homeowner_signed_at = Date.now();
        props.qpo_status = 'converted';
        props.qpo_signed_at = Date.now();
        Object.assign(props, buildStageProps('client-converted', tz));

        // The WINNING architect. Only the losers were being emailed, so the
        // one person whose work just started heard nothing.
        const won = await lookupArchitect(p.qpo_matched_architect);
        const r1 = toNum(p.architect_retainer_1_snapshot);
        pendingNotify = {
          type: 'architect-contract-signed',
          to: p.qpo_matched_architect,
          data: {
            architectFirstName: String(won.architectName || '').trim().split(/\s+/)[0] || 'there',
            homeownerName: props.qpo_homeowner_name || onRecord || 'Your homeowner',
            homeownerAddress: p.qpo_homeowner_address || '',
            retainer: r1 === null ? '' : '$' + Math.round(r1).toLocaleString('en-US'),
            cosignerName: cosigner || '',
            nameCorrected: props.qpo_name_corrected_at ? onRecord : '',
          },
        };

        // Same moment, the homeowner's side. Carries the pay button when a
        // link is on file and a "coming shortly" note when it is not, so
        // the architect issuing without a link never leaves silence.
        pendingHomeownerNotify = {
          type: 'homeowner-contract-signed',
          to: p.qpo_homeowner_email,
          data: {
            firstName: String(props.qpo_homeowner_name || onRecord || '').trim().split(/\s+/)[0] || 'there',
            architectName: won.architectName || '',
            architectFirm: won.architectFirm || '',
            retainer: r1 === null ? '' : '$' + Math.round(r1).toLocaleString('en-US'),
            qpoDealId: p.qpo_source_deal_id || dealId,
            paymentUrl: String(p.qpo_payment_url || '').trim() || null,
            contractUrl: HOMEOWNER_CONTRACT_URL,
          },
        };
      }

      await patchDeal(dealId, props);
      console.log(`Deal ${dealId}: ${action} → stage ${spec.to || '(unchanged)'}`);

      if (pendingNotify) {
        if (pendingNotify.to) {
          await sendNotification(pendingNotify.type, pendingNotify.to, pendingNotify.data);
        } else {
          console.error(`${action}: no recipient for ${pendingNotify.type} on deal ${dealId}`);
        }
      }

      // The homeowner's own copy. pendingNotify carries exactly one message
      // and sign-contract already spends it on the architect, so this is a
      // second slot rather than a reuse.
      //
      // Best-effort: a mail failure must not unwind a signature that has
      // already committed to HubSpot.
      if (pendingHomeownerNotify && pendingHomeownerNotify.to) {
        try {
          await sendNotification(
            pendingHomeownerNotify.type,
            pendingHomeownerNotify.to,
            pendingHomeownerNotify.data
          );
        } catch (e) {
          console.error(`${action}: homeowner notification failed on deal ${dealId}:`, e.message);
        }
      }

      if (action === 'sign-contract') {
        const losers = await archiveSiblings(dealId, p.qpo_source_deal_id, LOST_TO_ANOTHER_REASON);
        await notifyLosers(losers, p.qpo_homeowner_name || 'the homeowner');
        responseExtra.losersArchived = losers.length;
        // Returned AFTER the signature commits, so the page can only send
        // them to pay once the contract is actually executed.
        responseExtra.paymentUrl = p.qpo_payment_url || null;
      }

      return ok(Object.assign({
        success: true,
        action,
        newStage: spec.to || currentStage,
      }, responseExtra));
    }

    // ── Homeowner hired: winning deal + sibling archival ───────
    if (action === 'homeowner-hired') {
      if (!data || !Array.isArray(data.hiringReasons) || data.hiringReasons.length === 0) {
        return bad(400, 'at least one hiring reason required');
      }

      const winProps = await fetchDeal(dealId, [
        'qpo_source_deal_id', 'qpo_matched_architect',
        'qpo_homeowner_email', 'qpo_homeowner_name', 'qpo_homeowner_zip',
      ]);
      const sourceDealId = winProps.qpo_source_deal_id || '';
      const tz = StageConfig.timeZoneForZip(winProps.qpo_homeowner_zip);

      try {
        await patchDeal(dealId, Object.assign({
          qpo_status: 'converted',
          qpo_hiring_reasons: data.hiringReasons.join(';'),  // multi-select = semicolons
          qpo_hiring_notes: data.hiringNotes || '',
        }, buildStageProps('client-converted', tz)));
      } catch (e) {
        console.error('homeowner-hired winner update failed:', e.message);
        return bad(500, 'Failed to mark winner');
      }

      const homeownerName = winProps.qpo_homeowner_name || 'the homeowner';
      const losers = await archiveSiblings(dealId, sourceDealId, LOST_TO_ANOTHER_REASON);
      await notifyLosers(losers, homeownerName);

      return ok({ success: true, newStatus: 'converted', losersArchived: losers.length });
    }

    // ══════════════════════════════════════════════════════════
    // LEGACY STATUS ACTIONS
    // ══════════════════════════════════════════════════════════
    const mapping = ACTION_MAP[action];
    if (!mapping) return bad(400, `Unknown action: ${action}`);

    const dealProps = await fetchDeal(dealId, [
      'qpo_source_deal_id', 'qpo_matched_architect', 'qpo_homeowner_name',
      'qpo_homeowner_email', 'qpo_homeowner_zip', 'qpo_status',
      'qpo_accepted_at', 'qpo_form_data', 'qpo_low_end_cost',
    ]);
    const sourceDealId   = dealProps.qpo_source_deal_id || '';
    const architectEmail = dealProps.qpo_matched_architect || '';
    const homeownerEmail = dealProps.qpo_homeowner_email || '';
    const homeownerName  = dealProps.qpo_homeowner_name || 'Homeowner';

    // ── Card gate (29 Sep 2026) ─────────────────────────────────
    // Accepting is the moment an architect commits to a consultation, so it
    // is where a card is asked for: when this acceptance would be their first
    // billable event (the first $399, or for Free Consults the start of the
    // $99 subscription) and none is on file. See billing-plan.js.
    //
    // Only on a FIRST acceptance. A stage correction that re-sends
    // offer-consultation on an already-accepted deal is not a new commitment.
    //
    // FAILS OPEN. If HubSpot cannot be read, the acceptance goes through and
    // the failure is logged: blocking an architect over an API blip leaves a
    // homeowner waiting on a clock, and the billing run catches a missing
    // card later anyway.
    if (action === 'offer-consultation' && !dealProps.qpo_accepted_at && architectEmail) {
      try {
        const billing = await BillingPlan.billingState(architectEmail, dealId);
        if (billing && billing.needsCardToAccept) {
          return bad(402, 'A card is needed before you accept this consultation.', {
            needsCard: true,
            billing,
          });
        }
        // An unpaid statement whose retries ran out pauses new acceptances
        // (29 Sep 2026). Paying it, or replacing the card, lifts it.
        if (billing && billing.paymentHold) {
          return bad(402, 'Your last Scopify statement is unpaid, so accepting new consultations is paused.', {
            paymentHold: true,
            billing,
          });
        }
      } catch (e) {
        console.error(`Card gate check failed for deal ${dealId} (allowing):`, e.message);
      }
    }

    const properties = { qpo_status: mapping.newStatus };

    // Stamp timestamp if applicable (midnight UTC)
    if (mapping.timestampProp) {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      properties[mapping.timestampProp] = today.getTime();
    }

    // Persist scheduled consult date/time/type when architect confirms.
    // NOTE: qpo_consult_date is type `date` — midnight UTC, time is
    // discarded. Consolidating these into one qpo_consult_at datetime
    // is still open; it's the anchor scheduled-discovery will need.
    if (action === 'confirm-consultation' && data?.date) {
      const d = new Date(`${data.date}T00:00:00Z`);
      properties.qpo_consult_date = d.getTime();
      if (data?.time) properties.qpo_consult_time = data.time;
      if (data?.type) properties.qpo_consult_type = data.type;
    }

    const actionTz = StageConfig.timeZoneForZip(dealProps.qpo_homeowner_zip);
    if (action === 'offer-consultation') {
      // Architect accepted — homeowner now on the clock to schedule.
      Object.assign(properties, buildStageProps('scheduling-discovery', actionTz));

      // ── Acceptance anchor for the booking horizon ────────────
      // The homeowner's 5-business-day slot horizon is FROZEN on this
      // instant, so the list of times shrinks the longer they wait
      // rather than sliding forward with them. get-slots.js refuses
      // to render anything without it.
      //
      // Stamped ONCE. Re-entering scheduling-discovery — a manual
      // stage correction in OS, say — must not re-anchor the horizon
      // and silently hand the homeowner five fresh days.
      if (!dealProps.qpo_accepted_at) {
        properties.qpo_accepted_at = Date.now();
      } else {
        console.log(`Deal ${dealId}: qpo_accepted_at already set, horizon anchor preserved`);
      }
    } else if (action === 'confirm-consultation') {
      // Booked — no clock until the consult date arrives.
      Object.assign(properties, buildStageProps('scheduled-discovery', actionTz));
    }

    let updated;
    try {
      updated = await patchDeal(dealId, properties);
    } catch (e) {
      console.error('HubSpot update failed:', e.message);
      return bad(500, 'Failed to update QPO');
    }
    console.log(`Deal ${dealId} updated: ${action} → ${mapping.newStatus}`);

    // ── Architect profile for notification context ─────────────
    let architectName = architectEmail;
    let architectFirm = '';
    let schedulingUrl = '';
    if (architectEmail) {
      try {
        const contactRes = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
          method: 'POST',
          headers: hsHeaders(),
          body: JSON.stringify({
            filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: architectEmail }] }],
            properties: ['firstname', 'lastname', 'company', 'scopify_scheduling_url'],
            limit: 1,
          }),
        });
        const contactData = await contactRes.json();
        if (contactData.results?.length > 0) {
          const c = contactData.results[0].properties;
          architectName = [c.firstname, c.lastname].filter(Boolean).join(' ') || architectEmail;
          architectFirm = c.company || '';
          schedulingUrl = c.scopify_scheduling_url || '';
        }
      } catch (e) {
        console.error('Architect lookup failed:', e.message);
      }
    }

    // ── Notifications ──────────────────────────────────────────
    if (action === 'offer-consultation' && homeownerEmail) {
      // Fit sentence, fallback form (spec §3 / §4.1). Project kind from
      // the spaces' modes; qpo_form_data.constructionType is the house's
      // framing, not the project type. Replaced by the goal-tag
      // intersection once qpo_goal_tags / scopify_specializations exist.
      let fitSentence = '';
      try {
        const fd = JSON.parse(dealProps.qpo_form_data || '{}');
        const modes = (fd.spaces || []).map(s => s.mode);
        const kind = modes.includes('addition')
          ? (modes.includes('renovation') ? 'addition-and-renovation' : 'addition')
          : 'renovation';
        const who = architectFirm || architectName;
        fitSentence = `${who} takes on ${kind} projects in your budget range.`;
      } catch (e) {
        console.warn('fitSentence skipped:', e.message);
      }
      await sendNotification('homeowner-accepted', homeownerEmail, {
        // Added Aug 2026 with the consultation-prep rewrite. The template
        // greets by first name; without this it renders "You're on" alone,
        // which still reads correctly but loses the warmth at the one
        // moment the email is asking for real attention.
        firstName: String(dealProps.qpo_homeowner_name || '').trim().split(/\s+/)[0] || '',
        architectName,
        architectFirm,
        qpoDealId: sourceDealId || dealId,
        schedulingUrl,
        fitSentence,
      });
    }

    if (action === 'decline-consultation' && homeownerEmail) {
      let pendingCount = 0;
      if (sourceDealId) {
        try {
          const sibRes = await fetch(`${HS_BASE}/search`, {
            method: 'POST',
            headers: hsHeaders(),
            body: JSON.stringify({
              filterGroups: [{
                filters: [{ propertyName: 'qpo_source_deal_id', operator: 'EQ', value: sourceDealId }],
              }],
              properties: ['qpo_status'],
              limit: 10,
            }),
          });
          const sibData = await sibRes.json();
          const resolved = ['purchased', 'scheduling', 'confirmed', 'completed', 'converted', 'declined', 'archived'];
          const allStatuses = (sibData.results || []).map(d =>
            d.id === dealId ? mapping.newStatus : d.properties.qpo_status
          );
          pendingCount = allStatuses.filter(s => !resolved.includes(s)).length;
        } catch (e) {
          console.error('Sibling deals lookup failed:', e.message);
        }
      }

      await sendNotification('homeowner-declined', homeownerEmail, {
        architectName,
        architectFirm,
        qpoDealId: sourceDealId || dealId,
        remainingCount: pendingCount,
      });
    }

    if (action === 'confirm-consultation' && homeownerEmail) {
      await sendNotification('homeowner-confirmed', homeownerEmail, {
        architectName,
        architectFirm,
        consultDate: data?.date || '',
        consultTime: data?.time || '',
        consultType: data?.type || '',
        qpoDealId: sourceDealId || dealId,
      });
    }

    let newStage = null;
    if (action === 'offer-consultation') newStage = 'scheduling-discovery';
    else if (action === 'confirm-consultation') newStage = 'scheduled-discovery';

    return ok({
      success: true,
      newStatus: mapping.newStatus,
      newStage,
      dealId: updated.id,
      homeownerName,
    });

  } catch (err) {
    console.error('update-qpo error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};