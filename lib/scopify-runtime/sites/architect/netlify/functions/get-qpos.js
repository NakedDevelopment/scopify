// ══════════════════════════════════════════════════════════════
// CHANGES FROM CURRENT VERSION:
// 1. Filters out declined and archived deals (fixes reload bug)
// 2. Added qpo_routing_expires_at and qpo_source_deal_id to fetched properties
// 3. Added expiresAt to response (for countdown badge)
// 4. Added otherArchitectCount to response (for competition indicator)
// 5. Looks up sibling deals per source deal to calculate competition count
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const { resolveArchitectLink, architectPath } = require('../../../../access-links.cjs');
const StageConfig = require('./stage-config');
const BillingPlan = require('./billing-plan');

// Consultation times are HOMEOWNER-local (zone from their zip), and
// the architect is in the same zone in every real case. Formatted here
// rather than in the browser so the OS card and the homeowner's QPO
// page show the identical hour — a dashboard opened from another
// state must not renumber the meeting.
function formatSlot(startMs, timeZone) {
  const d = new Date(startMs);
  if (isNaN(d.getTime())) return null;
  return {
    dateLabel: new Intl.DateTimeFormat('en-US', {
      timeZone, weekday: 'short', month: 'short', day: 'numeric',
    }).format(d),
    timeLabel: new Intl.DateTimeFormat('en-US', {
      timeZone, hour: 'numeric', minute: '2-digit',
    }).format(d),
  };
}

// ── Scheduling week (14 Oct 2026) ───────────────────────────
// A homeowner for whom none of the first week's times worked can move to
// the next week, then once more to a last-chance week (next-week.js on
// the Calculator Backend). The card says so, so the architect knows why
// an accepted request is still unbooked. The label is the first
// business day of that week — the same arithmetic as weekBand() in
// get-slots.js, which is not mirrored here: 5 business days per week,
// counted from the day after acceptance, in the homeowner's zone.
function schedWeekLabel(acceptedRaw, timeZone, k) {
  try {
    const n = Number(acceptedRaw);
    const accepted = new Date(Number.isFinite(n) && n > 0 ? n : acceptedRaw);
    if (isNaN(accepted.getTime()) || !k) return null;
    const ap = StageConfig.partsInZone(accepted, timeZone);
    // The (5k + 1)th business day after the acceptance date.
    let counted = 0;
    for (let i = 1; i <= 45; i++) {
      const t = new Date(Date.UTC(ap.year, ap.month - 1, ap.day + i));
      const wd = t.getUTCDay();
      if (wd >= 1 && wd <= 5 && ++counted === 5 * k + 1) {
        return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(t);
      }
    }
  } catch (e) {
    console.error('get-qpos: week label failed', e.message);
  }
  return null;
}

// ── Identity gate ───────────────────────────────────────────
// Until the consultation happens an architect sees first name, last
// initial, and ZIP. Nothing else — no street, no city, no email, no
// phone. Anything more is a working set of contact details for a
// homeowner they have not yet paid to meet.
//
// Reveal anchors on qpo_discovery_held_at, stamped when the room
// empties. The stage clause covers deals whose consults predate
// Scopify Time and will never carry that stamp. '' is in the set so a
// deal with no stage yet fails CLOSED.
const PRE_CONSULT_STAGES = new Set(['', 'scheduling-discovery', 'scheduled-discovery']);

function identityOpen(p) {
  return !!p.qpo_discovery_held_at || !PRE_CONSULT_STAGES.has(p.qpo_workflow_stage || '');
}

// ── Closed before scheduling (31 Oct 2026) ──────────────────
// One definition of a request that ended before any consultation was
// held: the scheduling window lapsed (stage-expiry-sweep.js), the
// homeowner chose "Not right now" (not-right-now.js), or — on deals
// from before the wipe model — it was auto-archived for not scheduling.
// The same rule is used on the backend to unlock the outline and to let
// the homeowner send to this architect again. Keep them identical.
const CLOSED_UNSCHEDULED_REASONS = new Set(['scheduling-window-expired', 'homeowner-not-now']);
function closedBeforeScheduling(p) {
  if (!p) return false;
  if (p.qpo_status === 'converted' || p.qpo_status === 'declined') return false;
  if (p.qpo_trashed_by_architect === 'true' && (
        CLOSED_UNSCHEDULED_REASONS.has(p.qpo_close_reason) ||
        !!p.qpo_scheduling_expired_at ||
        !!p.qpo_sched_not_now_at)) return true;
  // Pre-wipe era: these were archived, not trashed.
  return p.qpo_archived === 'true'
    && /^Homeowner didn't schedule/i.test(String(p.qpo_archive_reason || ''));
}

// Month and year, homeowner-local. "Sep 2026".
function monthLabel(raw, timeZone) {
  const n = Number(raw);
  const d = new Date(Number.isFinite(n) && n > 0 ? n : raw);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', year: 'numeric' }).format(d);
}

function maskName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Homeowner';
  const initial = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return initial ? `${parts[0]} ${initial}.` : parts[0];
}

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  try {
    const gate = resolveArchitectLink(event, ['inbox', 'lead']);
    if (!gate.ok) {
      return {
        statusCode: gate.statusCode,
        headers: { ...headers, 'Cache-Control': 'no-store' },
        body: JSON.stringify(gate.body),
      };
    }
    const email = gate.email;
    if (!email) {
      return { statusCode: 403, headers, body: JSON.stringify({ success: false, code: 'LINK_DENIED' }) };
    }

    // Fetch Deals where qpo_matched_architect = this architect
    // and qpo_status is NOT "generated" (homeowner must have sent it)
    const searchRes = await fetch("https://api.hubapi.com/crm/v3/objects/deals/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${HUBSPOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        filterGroups: [{
          filters: [
            { propertyName: "qpo_matched_architect", operator: "EQ", value: email.toLowerCase().trim() },
          ],
        }],
        properties: [
          "dealname",
          "createdate",
          "qpo_homeowner_name",
          "qpo_homeowner_zip",
          "qpo_homeowner_address",
          "homeowner_city",
          "qpo_scope_summary",
          "qpo_project_goals",
          "qpo_line_items",
          "qpo_total_cost",
          "qpo_low_end_cost",
          // The value FROZEN at issue, alongside architect_fee_total_snapshot
          // below. Needed by the awaiting-signature card, which must show
          // what the signed document says rather than what the scope says
          // today.
          "qpo_low_end_cost_snapshot",
          "qpo_fee_rate",
          // The contract's own fee, frozen at issue-final-contract. The Home
          // funnel sums these for Contract Fees, so it has to be the SNAPSHOT
          // rather than a live recompute — live re-pricing between QPO and
          // signature is deliberate product behaviour, and a KPI that moved
          // after the contract was signed would be reporting fiction.
          // architect_fee_total is the fallback for deals that converted
          // after the fee engine but before snapshots existed.
          "architect_fee_total_snapshot",
          "architect_fee_total",
          // The per-deal retainer-1 invoice link. Required at
          // issue-final-contract, so the overlay has to know whether one is
          // already on file — otherwise a re-issue after a revision round
          // makes the architect retype a link the deal already carries.
          // HubSpot returns only what is asked for: omit this and it reads
          // undefined with no error, and the overlay silently blanks it.
          "qpo_payment_url",
          "qpo_status",
          "qpo_matched_architect",
          "qpo_purchased_at",
          "qpo_sent_count",
          "qpo_property_info",
          "qpo_scope_updated",
          "qpo_routing_expires_at",
          "qpo_source_deal_id",
          "qpo_archived",
          "qpo_consult_date",
          "qpo_signed_at",
          // Contact release, below. qpo_homeowner_signed_at is the SIGNATURE
          // stamp; qpo_signed_at is a separate, sparsely-backfilled field and
          // must not be used as the gate — a deal missing it would withhold
          // details from an architect who has genuinely been hired.
          "qpo_homeowner_signed_at",
          "qpo_homeowner_email", "qpo_homeowner_phone",
          // Both owners appear on the Clients roster. A contract signed by a
          // couple should name the couple.
          "qpo_cosigner_name",
          "qpo_consult_time",
          "qpo_slot_start_at",
          "qpo_slot_end_at",
          // A homeowner no-show reopens scheduling for ONE more booking
          // with this architect (22 Sep 2026), default yes. The card
          // shows it and offers the opt-out.
          "qpo_second_chance",
          "qpo_second_chance_declined",
          "qpo_architect_room_link",
          "qpo_consult_type",
          "qpo_id_requested",
          "qpo_workflow_stage",
          "qpo_stage_expires_at",
          "qpo_discovery_held_at",
          // Homeowner lights (3 Nov 2026). The SCORE is never fetched here:
          // the architect sees the light and the reason, never the number.
          "qpo_homeowner_light",
          "qpo_homeowner_reason",
          "qpo_homeowner_note",
          "qpo_architect_light_decision",
          "qpo_onsite_held_at",
          "qpo_locked_at",
          // Set true by update-scope, false by send-draft/resend-draft. At
          // draft-under-review it means the architect has revised the scope
          // since the homeowner last received the draft.
          "qpo_draft_dirty",
          "qpo_draft_comments",
          "qpo_archive_reason",
          "qpo_hiring_reasons",
          "qpo_trashed_by_architect",
          // KPI-only pool below (3 Oct 2026): how a wiped scheduling deal
          // ended. Older wipes may predate qpo_close_reason, so the expiry
          // stamp is read as well.
          "qpo_close_reason",
          "qpo_scheduling_expired_at",
          // "Not right now" stamp — part of closedBeforeScheduling().
          "qpo_sched_not_now_at",
          // Corner lot (14 Oct 2026). Read for two derived fields only —
          // the record itself never leaves this function.
          "qpo_form_data",
          // Scheduling week (14 Oct 2026) and the acceptance it counts from.
          "qpo_sched_week_offset",
          "qpo_accepted_at",
        ],
        sorts: [{ propertyName: "createdate", direction: "DESCENDING" }],
        limit: 50,
      }),
    });

    if (!searchRes.ok) {
      const errText = await searchRes.text();
      console.error("HubSpot search error:", searchRes.status, errText);
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Failed to fetch QPOs" }) };
    }

    const data = await searchRes.json();

    

    // The 'generated' exclusion moved here from the HubSpot query. NEQ
    // silently drops records where the property is ABSENT, so a clone
    // written without qpo_status vanished from the search entirely —
    // upstream of both filters below, invisible with no error.
    const allDeals = (data.results || []).filter(
      deal => deal.properties.qpo_status !== 'generated'
    );

    // Filter rules:
    //   - Always exclude declined (architect walked away) and plain-archived
    //   - Exception: include archived deals with reason 'Homeowner chose another architect'
    //     so the Consultations tab can show them as "lost to another architect"
      const activeDeals = allDeals.filter(deal => {
      const status = deal.properties.qpo_status;
      const archived = deal.properties.qpo_archived;

      // A hire is never hidden, by any flag. Hires no longer fall through to
      // the archive array, so anything excluded here disappears from the UI
      // altogether — silently, with no error. Converted short-circuits every
      // check below, including trash: an archive-hygiene click must not be
      // able to delete a client.
      if (status === 'converted') return true;

      // Always hide architect-trashed deals from active views
      if (deal.properties.qpo_trashed_by_architect === 'true') return false;

      if (status === 'declined' || status === 'archived') return false;
      // Archived is archived. Losing to another architect was previously an
      // exception that kept the deal in the active array so Consultations
      // could show a "lost" card; that card is gone. The deal still reaches
      // the Clients-tab metrics through the `archive` array, which the
      // engagement pool unions in — so the consultation is still counted.
      if (archived === 'true') return false;
      return true;
    });

// Archive: resolved WITHOUT a hire. Declined (you walked) and archived
    // deals of any reason.
    //
    // Converted deals are excluded — a hire belongs on the Clients tab, and
    // a QPO that appears in both is a win in one place and a loss in the
    // other. The exclusion is checked FIRST so a converted deal that also
    // carries qpo_archived (possible if it was archived before converting)
    // still resolves as a client, not as archive.
    //
    // NOT a complement of activeDeals. Deals wiped by stage-expiry-sweep.js
    // (qpo_trashed_by_architect='true', status still 'scheduling', never
    // archived) are DELIBERATELY absent from every architect view — a
    // scheduling no-show never became a consultation, so there is nothing
    // for the architect to track. A complement would surface them here.
    const archiveDeals = allDeals.filter(deal => {
      const status = deal.properties.qpo_status;
      const archived = deal.properties.qpo_archived;
      if (status === 'converted') return false;
      return status === 'declined' || archived === 'true';
    });

        // ── Asked to meet, never met: KPI pool only (3 Oct 2026) ──────
    // Deals wiped before a consultation — the homeowner's scheduling window
    // ran out (stage-expiry-sweep.js) or they chose "Not right now"
    // (not-right-now.js). Still hidden from every list above; returned
    // separately so the Overview can count them. Ruled 3 Oct 2026: "asked to
    // meet you" = QPO sent to the architect, "saw you" = consultation held.
    // These were sent and never held, so they count in the first and land
    // in "paused". Before this, the wipe removed them from the Overview
    // entirely, and each one made the architect's history shrink.
    //
    // Keyed on HOW the deal ended, never on the trash flag alone: an
    // architect trashing an old archive card uses the same flag, and that
    // deal is already in the archive array.
    const WIPED_UNSCHEDULED = new Set(['scheduling-window-expired', 'homeowner-not-now']);
    const pausedDeals = allDeals.filter(deal => {
      const p = deal.properties;
      if (p.qpo_status === 'converted' || p.qpo_archived === 'true' || p.qpo_status === 'declined') return false;
      if (p.qpo_trashed_by_architect !== 'true') return false;
      return WIPED_UNSCHEDULED.has(p.qpo_close_reason) || !!p.qpo_scheduling_expired_at;
    });

    // ── Look up sibling counts for competition indicator ────────
    // Collect unique source deal IDs from consultation-requested deals
    const sourceDealIds = [...new Set(
      activeDeals
        .filter(d => d.properties.qpo_source_deal_id && d.properties.qpo_status === 'consultation-requested')
        .map(d => d.properties.qpo_source_deal_id)
    )];

    // sourceDealId → the OTHER architects with a live request on that outline.
    //
    // Was "clones on the outline, minus one" (fixed 2 Nov 2026). That held
    // only while an outline could reach each architect once. With returns,
    // a homeowner who lapsed and came back has two clones with the SAME
    // architect, and the card told that architect "1 other architect
    // reviewing" — about themselves (Sarah Rudbart, 2 Nov). Now: distinct
    // architects, not this one, whose clone is neither declined nor closed
    // before scheduling.
    const siblingCounts = {};
    const me = email.toLowerCase().trim();

    for (const sourceId of sourceDealIds) {
      try {
        const sibRes = await fetch("https://api.hubapi.com/crm/v3/objects/deals/search", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${HUBSPOT_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            filterGroups: [{
              filters: [
                { propertyName: "qpo_source_deal_id", operator: "EQ", value: sourceId },
              ],
            }],
            properties: ["qpo_matched_architect", "qpo_status", "qpo_archived",
              "qpo_archive_reason", "qpo_trashed_by_architect", "qpo_close_reason",
              "qpo_scheduling_expired_at", "qpo_sched_not_now_at"],
            limit: 20,
          }),
        });
        const sibData = await sibRes.json();
        const others = new Set();
        (sibData.results || []).forEach(r => {
          const rp = r.properties || {};
          const who = String(rp.qpo_matched_architect || '').toLowerCase().trim();
          if (!who || who === me) return;
          if (rp.qpo_status === 'declined' || rp.qpo_archived === 'true') return;
          if (closedBeforeScheduling(rp)) return;
          others.add(who);
        });
        siblingCounts[sourceId] = others.size;
      } catch (e) {
        console.error(`Sibling count lookup failed for ${sourceId}:`, e.message);
        siblingCounts[sourceId] = 0;
      }
    }

    // ── Returning homeowners (31 Oct 2026) ──────────────────────
    // A homeowner who sent this architect a request before, and let it
    // close before any consultation, may come back — weeks or years later,
    // on the same outline or a fresh one. The architect decides whether to
    // take them again; this gives them the history to decide with.
    //
    // Own search rather than reading allDeals: that list is capped at the
    // 50 newest deals, and a lapse from a year ago would fall off it.
    // Keyed on homeowner email + this architect, so a fresh outline (new
    // source deal) is caught as well as a re-send of the old one. The
    // email is used for matching only and never leaves this function.
    const returningByDeal = {};
    try {
      const preConsult = activeDeals.filter(d => {
        const p = d.properties;
        return p.qpo_homeowner_email && !identityOpen(p) && p.qpo_status !== 'converted';
      });
      const hoEmails = [...new Set(preConsult.map(d => String(d.properties.qpo_homeowner_email).toLowerCase().trim()))]
        .filter(Boolean)
        .slice(0, 100);
      if (hoEmails.length) {
        const histRes = await fetch("https://api.hubapi.com/crm/v3/objects/deals/search", {
          method: "POST",
          headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            filterGroups: [{
              filters: [
                { propertyName: "qpo_matched_architect", operator: "EQ", value: email.toLowerCase().trim() },
                { propertyName: "qpo_homeowner_email", operator: "IN", values: hoEmails },
              ],
            }],
            properties: [
              "createdate", "qpo_homeowner_email", "qpo_status", "qpo_archived", "qpo_archive_reason",
              "qpo_trashed_by_architect", "qpo_close_reason", "qpo_scheduling_expired_at",
              "qpo_sched_not_now_at",
            ],
            limit: 200,
          }),
        });
        const hist = histRes.ok ? ((await histRes.json()).results || []) : [];
        const closedByEmail = {};
        hist.forEach(h => {
          const hp = h.properties || {};
          if (!closedBeforeScheduling(hp)) return;
          const em = String(hp.qpo_homeowner_email || '').toLowerCase().trim();
          (closedByEmail[em] = closedByEmail[em] || []).push({
            id: String(h.id),
            created: Date.parse(hp.createdate) || 0,
            closedAt: hp.qpo_sched_not_now_at || hp.qpo_scheduling_expired_at || hp.createdate,
            notNow: hp.qpo_close_reason === 'homeowner-not-now' || !!hp.qpo_sched_not_now_at,
          });
        });
        preConsult.forEach(d => {
          const p = d.properties;
          const em = String(p.qpo_homeowner_email).toLowerCase().trim();
          const mine = Date.parse(p.createdate) || 0;
          const prior = (closedByEmail[em] || [])
            .filter(c => c.id !== String(d.id) && c.created < mine)
            .sort((a, b) => b.created - a.created);
          if (!prior.length) return;
          returningByDeal[d.id] = {
            priorClosed: prior.length,
            lastClosedLabel: monthLabel(prior[0].closedAt, StageConfig.timeZoneForZip(p.qpo_homeowner_zip)),
            lastClosedHow: prior[0].notNow ? 'closed' : 'lapsed',
          };
        });
      }
    } catch (e) {
      // History is a courtesy on the card. Never let it break the list.
      console.error('get-qpos: returning lookup failed', e.message);
    }

    const qpos = activeDeals.map(deal => {
      const p = deal.properties;
      const sourceId = p.qpo_source_deal_id || '';
      const otherLive = siblingCounts[sourceId] || 0;

      const slotMs = p.qpo_slot_start_at
        ? (Number(p.qpo_slot_start_at) || Date.parse(p.qpo_slot_start_at))
        : null;
      const slotLabels = slotMs
        ? formatSlot(slotMs, StageConfig.timeZoneForZip(p.qpo_homeowner_zip))
        : null;

      const open = identityOpen(p);

      // ── Corner lot (14 Oct 2026) ─────────────────────────────
      // Set by the homeowner in the calculator: the lot is a corner, and
      // which additions reach into a front yard — a zoning risk that can
      // end a project at consultation. Surfaced on the card so the
      // architect sees it before accepting. Labels come from the stored
      // space (qpo-cost.js writes them), so they match the QPO's lines.
      let cornerLot = false;
      let frontYardRooms = [];
      try {
        const fd = JSON.parse(p.qpo_form_data || '{}') || {};
        cornerLot = fd.cornerLot === true;
        if (cornerLot && Array.isArray(fd.spaces)) {
          frontYardRooms = fd.spaces
            .filter(s => s && s.mode === 'addition' && s.frontYard === true)
            .map(s => s.label || 'Addition');
        }
      } catch (e) {
        console.error('get-qpos: unparseable qpo_form_data on deal', deal.id);
      }

      // Scheduling week — only meaningful while still unbooked.
      const schedWeekOffset = p.qpo_status === 'scheduling'
        ? Math.min(Math.max(parseInt(p.qpo_sched_week_offset, 10) || 0, 0), 2)
        : 0;

      return {
        id: deal.id,
        leadUrl: architectPath('lead', { dealId: deal.id, email }),
        identityRevealed: open,
        cornerLot,
        frontYardRooms,
        // { priorClosed, lastClosedLabel, lastClosedHow } or null. Pre-
        // consultation only; once they have met, the history is moot.
        returning: returningByDeal[deal.id] || null,
        schedWeekOffset,
        schedWeekLabel: schedWeekOffset
          ? schedWeekLabel(p.qpo_accepted_at, StageConfig.timeZoneForZip(p.qpo_homeowner_zip), schedWeekOffset)
          : null,
        homeownerName: open ? (p.qpo_homeowner_name || "Homeowner") : maskName(p.qpo_homeowner_name),
        // CONTACT RELEASE. Withheld on every deal until the homeowner signs,
        // then released on that clone only.
        //
        // The blanket "never returned" rule this replaces was right for the
        // world it was written in: contact details were printed on the signed
        // CONTRACT, so the architect got them there and this endpoint had no
        // reason to carry them. On 1 Sep 2026 they came off the document —
        // a contract is a file that gets forwarded to lenders and
        // contractors, and a personal cell number should not travel inside
        // one — which left an architect with a signed client and no way to
        // reach them. This is where that reconnects.
        //
        // Before signature nothing changes and nothing is sent. A homeowner
        // comparing three architects must not be reachable off-platform, and
        // Privacy Notice §6 says these are not released before conversion.
        //
        // Gated on the SIGNATURE, not on qpo_status: 'converted' can be set
        // by older paths, and the signature is the fact that matters. Same
        // key homeowner-login.js uses for the mirror-image release, so the
        // two sides of the exchange open at the same instant.
        ...(p.qpo_homeowner_signed_at ? {
          homeownerEmail: p.qpo_homeowner_email || "",
          homeownerPhone: p.qpo_homeowner_phone || "",
        } : {}),
        zip: p.qpo_homeowner_zip || "",
        address: open ? (p.qpo_homeowner_address || "") : "",
        city: open ? (p.homeowner_city || "") : "",
        scope: p.qpo_scope_summary || "",
        projectGoals: p.qpo_project_goals || "",
        lineItems: p.qpo_line_items || "[]",
        totalCost: parseFloat(p.qpo_total_cost) || 0,
        lowEndCost: parseFloat(p.qpo_low_end_cost) || 0,
        // Separate field, NOT folded into lowEndCost above. The Home funnel
        // and the Clients metrics sum lowEndCost across every stage, and
        // silently swapping in a frozen value for some deals and a live one
        // for others would make those totals mean two different things at
        // once. Consumers that want the document's number ask for it.
        // null, not 0, so "never issued" stays distinguishable from "issued
        // at nothing".
        lowEndCostSnapshot: (function () {
          const v = p.qpo_low_end_cost_snapshot;
          if (v == null || v === '') return null;
          const n = parseFloat(v);
          return isFinite(n) ? n : null;
        })(),
        // Percentage points (7.5). Set by the architect at draft prep and
        // frozen at issue-final-contract — NOT at send, as of 22 Aug. So
        // this is null for every deal before drafting, and app.jsx falls
        // back to session.feeRate (the architect's own live rate) rather
        // than rendering an em dash on a QPO nobody has drafted yet.
        // Still null-not-zero here, and still never a default.
        feeRate: p.qpo_fee_rate == null || p.qpo_fee_rate === ''
          ? null : (Number(p.qpo_fee_rate) || null),
        // Null, never ''. The overlay distinguishes "no link on file yet"
        // from "link present" to decide whether to seed its input, and an
        // empty string reads as a value.
        paymentUrl: p.qpo_payment_url || null,
        status: p.qpo_status || "consultation-requested",
        requestedAt: p.createdate || new Date().toISOString(),
        purchasedAt: p.qpo_purchased_at || null,
        propertyInfo: p.qpo_property_info || "",
        scopeUpdated: p.qpo_scope_updated === 'true',
        expiresAt: p.qpo_routing_expires_at || null,
        otherArchitectCount: otherLive,
        consultDate: p.qpo_consult_date || null,
        signedAt: p.qpo_signed_at || null,
        // Snapshot first, live total as fallback, null when neither exists —
        // null, not 0, so "no fee on this deal" stays distinguishable from
        // "a fee of nothing" when the funnel sums them.
        feeTotal: (function () {
          const snap = p.architect_fee_total_snapshot;
          const live = p.architect_fee_total;
          const v = (snap == null || snap === '') ? live : snap;
          if (v == null || v === '') return null;
          const n = Number(v);
          return isFinite(n) ? n : null;
        })(),
        cosignerName: p.qpo_cosigner_name || null,
        consultTime: p.qpo_consult_time || null,
        consultType: p.qpo_consult_type || null,
        // Scopify Time booking. Supersedes the consultDate/consultTime
        // pair above, which now only carries deals booked through the
        // retired external scheduling link (e.g. Kent Bania).
        slotStartAt: slotMs ? new Date(slotMs).toISOString() : null,
        slotEndAt: p.qpo_slot_end_at
          ? new Date(Number(p.qpo_slot_end_at) || Date.parse(p.qpo_slot_end_at)).toISOString()
          : null,
        slotDateLabel: slotLabels ? slotLabels.dateLabel : null,
        slotTimeLabel: slotLabels ? slotLabels.timeLabel : null,
        // The architect's door into the room. Stored at booking rather
        // than derived here: the key is an HMAC on DAILY_API_KEY, which
        // lives on the Calculator Backend and not in OS.
        architectRoomLink: p.qpo_architect_room_link || null,
        secondChance: p.qpo_second_chance === 'true',
        secondChanceDeclined: p.qpo_second_chance_declined === 'true',
        idRequested: p.qpo_id_requested !== 'false',
        consultationStage: p.qpo_workflow_stage || null,
        stageExpiresAt: p.qpo_stage_expires_at || null,
        discoveryHeldAt: p.qpo_discovery_held_at || null,
        // Homeowner lights (3 Nov 2026). lightsOn: this consultation falls
        // under them, so the card shows the light (or "waiting on it").
        // Same epoch rule as update-qpo.js; set HOMEOWNER_LIGHTS_EPOCH on
        // this site to the same value as the Calculator Backend.
        lightsOn: (function () {
          const epoch = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
          if (!Number.isFinite(epoch)) return false;
          const raw = p.qpo_discovery_held_at || p.qpo_slot_start_at;
          const at = Number(raw) || Date.parse(raw);
          return Number.isFinite(at) && at >= epoch;
        })(),
        light: p.qpo_homeowner_light || null,
        lightReason: p.qpo_homeowner_reason || null,
        lightNote: p.qpo_homeowner_note || null,
        lightDecision: p.qpo_architect_light_decision || null,
        onsiteHeldAt: p.qpo_onsite_held_at || null,
        lockedAt: p.qpo_locked_at || null,
        draftDirty: p.qpo_draft_dirty === 'true',
        // Comment signal, derived — the thread itself is NOT shipped here.
        // A full thread on every card would bloat a list payload for a
        // detail nobody reads until they open the QPO.
        //
        // "Unread" is WHO SPOKE LAST, not a read receipt. There is no
        // property recording that the architect looked, and adding one
        // would need a write on every overlay open. In a two-party thread
        // the homeowner having the last word IS the signal that it is the
        // architect's turn; posting a reply clears it by definition.
        ...(function () {
          const raw = p.qpo_draft_comments;
          if (!raw) return { commentCount: 0, awaitingArchitectReply: false };
          try {
            const thread = JSON.parse(raw);
            if (!Array.isArray(thread) || !thread.length) {
              return { commentCount: 0, awaitingArchitectReply: false };
            }
            const last = thread[thread.length - 1];
            return {
              commentCount: thread.length,
              awaitingArchitectReply: last && last.author === 'homeowner',
              lastCommentAt: last && last.at ? last.at : null,
            };
          } catch (e) {
            // Malformed JSON must not take down the whole QPO list.
            console.error('get-qpos: unparseable qpo_draft_comments on deal', deal.id);
            return { commentCount: 0, awaitingArchitectReply: false };
          }
        })(),
        archived: p.qpo_archived === 'true',
        archiveReason: p.qpo_archive_reason || null,
        hiringReasons: p.qpo_hiring_reasons
          ? p.qpo_hiring_reasons.split(';').filter(Boolean)
          : [],
      };
    });

// Only what the Overview counts with. No name, no scope: these never
    // reach a list, so nothing about the homeowner needs to travel.
    const pausedRequests = pausedDeals.map(deal => {
      const p = deal.properties;
      return {
        id: deal.id,
        status: p.qpo_status || '',
        requestedAt: p.createdate || null,
        totalCost: parseFloat(p.qpo_total_cost) || 0,
        lowEndCost: parseFloat(p.qpo_low_end_cost) || 0,
        consultDate: null,
        discoveryHeldAt: null,
        signedAt: null,
        feeTotal: null,
      };
    });

const archive = archiveDeals.map(deal => {
      const p = deal.properties;
      return {
        id: deal.id,
        identityRevealed: identityOpen(p),
        homeownerName: identityOpen(p)
          ? (p.qpo_homeowner_name || "Homeowner")
          : maskName(p.qpo_homeowner_name),
        zip: p.qpo_homeowner_zip || "",
        scope: p.qpo_scope_summary || "",
        totalCost: parseFloat(p.qpo_total_cost) || 0,

        status: p.qpo_status || "",
        requestedAt: p.createdate || new Date().toISOString(),
        archived: p.qpo_archived === 'true',
        archiveReason: p.qpo_archive_reason || null,
        trashed: p.qpo_trashed_by_architect === 'true',
        // Consultation dating. The archive holds the losses — "walked away
        // after consultation" never appears in `qpos` — so the Clients tab
        // needs these to compute a conversion rate that isn't inflated.
        // All four are already in the properties fetch above; no extra call.
        purchasedAt: p.qpo_purchased_at || null,
        consultDate: p.qpo_consult_date || null,
        signedAt: p.qpo_signed_at || null,
        // Snapshot first, live total as fallback, null when neither exists —
        // null, not 0, so "no fee on this deal" stays distinguishable from
        // "a fee of nothing" when the funnel sums them.
        feeTotal: (function () {
          const snap = p.architect_fee_total_snapshot;
          const live = p.architect_fee_total;
          const v = (snap == null || snap === '') ? live : snap;
          if (v == null || v === '') return null;
          const n = Number(v);
          return isFinite(n) ? n : null;
        })(),
        cosignerName: p.qpo_cosigner_name || null,
        discoveryHeldAt: p.qpo_discovery_held_at || null,
        consultationStage: p.qpo_workflow_stage || null,
        hiringReasons: p.qpo_hiring_reasons
          ? p.qpo_hiring_reasons.split(';').filter(Boolean)
          : [],
      };
    });

    // ── Self-vetted leads ────────────────────────────────────────────
    // Homeowners who priced a project in this architect's service area and
    // stopped before sending it to anyone. These are the consultations that
    // never had to happen — the architect's own number, not a portal total.
    //
    // Three filters, each load-bearing:
    //   1. Service prefixes. Without this it counts the whole country.
    //   2. Age floor. A QPO generated this week is still deciding, not dead;
    //      counting it as "self-vetted out" overstates on day one.
    //   3. Architect emails. Beta architects trial the calculator on their
    //      own accounts and those runs are not homeowners.
    let selfVetted = null;
    let selfVettedBuild = null;   // sum of qpo_total_cost over the same rows (15 Sep 2026)
    try {
      const prefRes = await fetch(
        `https://api.hubapi.com/crm/v3/objects/contacts/search`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: email.toLowerCase().trim() }] }],
            properties: ["scopify_service_prefixes"],
            limit: 1,
          }),
        }
      );
      const prefJson = await prefRes.json();
      const prefixes = String(prefJson?.results?.[0]?.properties?.scopify_service_prefixes || "")
        .split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);

      if (prefixes.length) {
        const AGE_DAYS = 30;
        const cutoff = Date.now() - AGE_DAYS * 86400000;

        const svRes = await fetch("https://api.hubapi.com/crm/v3/objects/deals/search", {
          method: "POST",
          headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            filterGroups: [{
              filters: [
                { propertyName: "qpo_status", operator: "EQ", value: "generated" },
                // NOT_HAS_PROPERTY rather than NEQ: HubSpot's NEQ silently
                // drops records where the property is absent, which is
                // exactly the population being counted here.
                { propertyName: "qpo_matched_architect", operator: "NOT_HAS_PROPERTY" },
                { propertyName: "createdate", operator: "LT", value: String(cutoff) },
              ],
            }],
            properties: ["qpo_homeowner_zip", "qpo_homeowner_email", "qpo_total_cost"],
            limit: 200,
          }),
        });
        const svJson = await svRes.json();
        const rows = svJson?.results || [];

        // Architect roster, to strip their own trial runs.
        const archRes = await fetch("https://api.hubapi.com/crm/v3/objects/contacts/search", {
          method: "POST",
          headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            filterGroups: [{ filters: [{ propertyName: "scopify_contact_type", operator: "EQ", value: "architect" }] }],
            properties: ["email"],
            limit: 200,
          }),
        });
        const archJson = await archRes.json();
        const archEmails = new Set(
          (archJson?.results || [])
            .map(r => String(r.properties?.email || "").toLowerCase().trim())
            .filter(Boolean)
        );

        const svRows = rows.filter(r => {
          const zip = String(r.properties?.qpo_homeowner_zip || "").trim();
          const em  = String(r.properties?.qpo_homeowner_email || "").toLowerCase().trim();
          if (!zip || !prefixes.some(pre => zip.startsWith(pre))) return false;
          if (em && archEmails.has(em)) return false;
          return true;
        });
        selfVetted = svRows.length;
        // Construction budgets those homeowners walked away with. Home turns
        // this into "design fees they didn't spend" at the architect's rate.
        selfVettedBuild = svRows.reduce((sum, r) => sum + (parseFloat(r.properties?.qpo_total_cost) || 0), 0);
      }
    } catch (e) {
      // Never let this break the dashboard. null hides the rows; a zero
      // would read as "nobody was filtered out", which is worse than silence.
      console.error("self-vetted count failed:", e);
      selfVetted = null;
      selfVettedBuild = null;
    }

    // Plan, free consultations left, card on file. Drives the Accept labels
    // and My Account. The SAME function update-qpo.js enforces with, so the
    // label and the gate cannot disagree. null on failure: the dashboard
    // then shows plain labels rather than a wrong count.
    let billing = null;
    try {
      billing = await BillingPlan.billingState(email);
    } catch (e) {
      console.error("billing state failed:", e.message);
    }

    const leadOnly = gate.purpose === 'lead' && gate.dealId && gate.dealId !== '*';
    const visibleQpos = leadOnly ? qpos.filter((row) => String(row.id) === gate.dealId) : qpos;
    const visibleArchive = leadOnly ? archive.filter((row) => String(row.id) === gate.dealId) : archive;

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        qpos: visibleQpos,
        archive: visibleArchive,
        pausedRequests,
        selfVetted,
        selfVettedBuild,
        billing,
      }),
    };
  } catch (err) {
    console.error("get-qpos error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: "Server error" }) };
  }
};