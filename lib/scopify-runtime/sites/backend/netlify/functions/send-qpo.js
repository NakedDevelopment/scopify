// ══════════════════════════════════════════════════════════════
// CHANGES FROM CURRENT VERSION:
// 1. Accepts architects[] array (multi-send) alongside legacy single-architect format
// 2. Loops through architects with dupe-check per architect
// 3. Sets qpo_routing_expires_at (StageConfig.ROUTING_WINDOW_HOURS) + qpo_architect_rank on each architect Deal
// 4. Sets qpo_routing_expires_at on source Deal
// 5. Sends email notification to each architect via send-notification.js
// 6. Response returns created[] array instead of single architectDealId
// 7. All existing Sweebe contract logic preserved with floorLevel
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
// The SAME service-area test match-architects.js used to build the list the
// homeowner picked from. Imported rather than copied: a forked copy would be
// a seventh mirror file, on the one function deciding where an architect works.
const { matchesServiceZips } = require('./match-architects');
const { sendNotification } = require('./send-notification');
const StageConfig = require('./stage-config');
// White Label (30 Oct 2026). The same decision match-architects.js used to
// build the page, re-run at send — the browser supplies a selection, never
// an instruction.
const { hostFromEvent, resolveHost, clonesForHomeowner, decideRouting, blockedMessage } = require('./white-label');

// ── Architect fee rate — NOT HANDLED HERE (changed 22 Aug) ────
// There was a lookupFeeRate helper and a FEE_RATE_MIN/MAX pair here. The
// rate is no longer read, validated or stamped at routing. It reaches a
// deal in exactly one place now: update-qpo.js, action 'set-fee-rate',
// which keeps the two properties of the old design that were right —
// read server-side from the architect's Contact, never accepted from a
// request body, and carried as percentage points (7.5) with no /100.
//
// What changed is WHEN. Freezing at routing predated seeding every
// architect at 7.5%, which turned "freeze the rate they chose" into
// "freeze a rate they have never seen." The freeze now happens at
// issue-final-contract alongside the terms snapshot — the click that
// binds.

// lookupFeeRate REMOVED 22 Aug — the fee rate is no longer read or stamped
// at routing. FEE_RATE_MIN / FEE_RATE_MAX validation now lives in
// update-qpo.js on the 'set-fee-rate' action, which is the only place a
// rate reaches a deal. Left as a note rather than dead code so nobody
// reintroduces the lookup thinking it was an oversight.

// ── Architect availability at SEND time ───────────────────────
// Before Aug 2026 this function took the architect's email straight from
// the request body and created a clone. Nothing checked that the architect
// was still able to take the work.
//
// That opened a real window. match-architects.js runs when a homeowner
// VIEWS their QPO, and the QPO stays open for seven days. So a homeowner
// could match on Monday, an architect could pause or close their account
// on Tuesday, and the Wednesday send would create a clone for someone who
// cannot sign in. It sat at consultation-requested until it expired while
// the homeowner waited on a person who was gone.
//
// It also broke the cancellation gate: cancel-account.js only permits
// closure at zero active QPOs, and an unvalidated send could hand a
// cancelled architect a live one straight afterwards.
//
// Two states disqualify an architect, and they mean different things:
//   PAUSED    — temporarily not taking new work. Comes back.
//   CANCELLED — account closed, password blanked, profile wiped.
// Both are surfaced to the homeowner as unavailable; the distinction
// matters only in logs.
//
// One search for all architects rather than N searches. The IN operator
// handles far more than the three a homeowner can select.
async function lookupAvailability(hubspotClient, emails) {
  const out = new Map();
  if (!emails.length) return out;

  try {
    const res = await hubspotClient.crm.contacts.searchApi.doSearch({
      filterGroups: [{
        filters: [{ propertyName: 'email', operator: 'IN', values: emails }],
      }],
      // Every custom property must be named explicitly. HubSpot's search
      // returns ONLY what is requested and omits the rest silently with no
      // error — an unnamed property reads as undefined, which here would
      // look like "not paused" and let the send through.
      properties: ['email', 'scopify_paused', 'scopify_account_status', 'scopify_os_password'],
      limit: 100,
    });

    for (const c of (res.results || [])) {
      const p = c.properties || {};
      const key = String(p.email || '').toLowerCase().trim();
      if (!key) continue;

      let reason = null;
      if (p.scopify_account_status === 'cancelled') reason = 'account-closed';
      else if (p.scopify_paused === 'true' || p.scopify_paused === true) reason = 'paused';
      // Belt and braces. A blanked password means sign-in is impossible
      // regardless of what the status property says, so the architect
      // could never act on the QPO even if the flags disagree.
      else if (!p.scopify_os_password) reason = 'account-closed';

      out.set(key, reason);
    }
  } catch (e) {
    // FAIL OPEN, deliberately. A HubSpot outage must not block every
    // homeowner from reaching every architect. The window this guards is
    // narrow; a total send failure is not.
    console.error('send-qpo availability lookup failed — proceeding unguarded:', e.message);
  }

  return out;
}

// ── Closed before scheduling (31 Oct 2026) ────────────────────
// A clone that ended before any consultation was held: the scheduling
// window lapsed (stage-expiry-sweep.js), the homeowner chose "Not right
// now" (not-right-now.js), or — before the wipe model — it was
// auto-archived for not scheduling. Such a clone is history, not a live
// request, so it no longer blocks sending this outline to that architect
// again. The architect still decides: a re-send is a NEW request they
// accept or decline. Same rule as get-qpos.js (OS) and
// get-consultation-status.js — keep the three identical.
const CLOSED_UNSCHEDULED_REASONS = new Set(['scheduling-window-expired', 'homeowner-not-now']);
function closedBeforeScheduling(p) {
  if (!p) return false;
  if (p.qpo_status === 'converted' || p.qpo_status === 'declined') return false;
  if (p.qpo_trashed_by_architect === 'true' && (
        CLOSED_UNSCHEDULED_REASONS.has(p.qpo_close_reason) ||
        !!p.qpo_scheduling_expired_at ||
        !!p.qpo_sched_not_now_at)) return true;
  return p.qpo_archived === 'true'
    && /^Homeowner didn't schedule/i.test(String(p.qpo_archive_reason || ''));
}

// ── Re-price before re-sending (31 Oct 2026) ──────────────────
// An outline priced more than this long ago goes out only after the
// homeowner updates it, so an architect never accepts on stale costs.
// Read from qpo_form_data.generatedAt, which generate-report.js writes on
// every Generate. Records without it (v1) are not held back.
const REPRICE_AFTER_DAYS = 90;
function outlineAgeDays(formDataStr) {
  try {
    const fd = JSON.parse(formDataStr || '{}') || {};
    const t = Date.parse(fd.generatedAt);
    if (!Number.isFinite(t)) return null;
    return (Date.now() - t) / 86400000;
  } catch (e) { return null; }
}

// ── Property info helpers ─────────────────────────────────────
// Allowlist, not passthrough. The browser posts an object; only these keys
// reach a deal, as trimmed strings, so a hand-built body cannot smuggle
// arbitrary JSON into qpo_form_data. Every key is emitted even when blank
// so every record has the same shape.
const PROPERTY_KEYS = [
  'numStories', 'homeType', 'foundationType', 'walkOutBasement',
  'bedrooms', 'fullBathrooms', 'halfBathrooms', 'constructionType', 'listingUrl',
];

function sanitizePropertyInfo(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  let any = false;
  for (const k of PROPERTY_KEYS) {
    let v = raw[k];
    v = (v === undefined || v === null) ? '' : String(v).trim().slice(0, 500);
    if (k === 'listingUrl' && v && !/^https?:\/\//i.test(v)) v = '';
    if (v) any = true;
    out[k] = v;
  }
  return any ? out : null;
}

// One house = one entry. Street + city, lowercased, whitespace and
// punctuation collapsed, so "12 Main St." and "12 main st" are the same key.
function propertyKey(address, city) {
  return [address, city].map(s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).join('|');
}

const MAX_PROPERTIES = 20;

async function upsertContactProperty(hubspotClient, email, entry) {
  const key = String(email || '').toLowerCase().trim();
  if (!key) return;
  try {
    const found = await hubspotClient.crm.contacts.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: key }] }],
      properties: ['scopify_properties'],
      limit: 1,
    });
    const contact = (found.results || [])[0];
    if (!contact) { console.log('send-qpo: no contact for', key, '— myProperty not written'); return; }

    let list = [];
    try { list = JSON.parse(contact.properties.scopify_properties || '[]'); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];

    const k = propertyKey(entry.address, entry.city);
    const now = new Date().toISOString();
    const existing = list.find(p => p && p.key === k);
    const record = Object.assign({}, existing || { key: k, createdAt: now }, {
      address: entry.address,
      city: entry.city,
      state: entry.state,
      zip: entry.zip,
      propertyInfo: entry.propertyInfo,
      lastDealId: entry.sourceDealId,
      updatedAt: now,
    });
    list = list.filter(p => !(p && p.key === k));
    list.unshift(record);
    if (list.length > MAX_PROPERTIES) list = list.slice(0, MAX_PROPERTIES);

    await hubspotClient.crm.contacts.basicApi.update(contact.id, {
      properties: { scopify_properties: JSON.stringify(list) },
    });
    console.log(`send-qpo: myProperty upserted on contact ${contact.id} (${k})`);
  } catch (e) {
    console.error('send-qpo: scopify_properties upsert failed — send unaffected:', e.message);
  }
}

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  try {
    const body = JSON.parse(event.body);
    const { dealId, address, city, idRequested, termsAcknowledgedAt, propertyInfo } = body;

    // Support both multi-architect (new) and single-architect (legacy) formats
    // ARCHITECTS ARE IDENTIFIED BY ID, NOT EMAIL. Changed 1 Sep 2026, and
    // the legacy body.architectEmail path is deliberately gone.
    //
    // What that path allowed: this endpoint checked that an architect was
    // AVAILABLE — not paused, not cancelled — and nothing else. It never
    // checked that the architect had been MATCHED to this homeowner. No
    // service-area test, no budget floor, no 30-day exclusion. And the
    // availability lookup falls open by design, so an address matching no
    // architect at all was allowed through rather than dropped.
    //
    // A hand-built request could therefore route a QPO to any architect in
    // the directory, in any state, regardless of whether they serve the
    // address — and match-architects.js was handing the browser the email
    // addresses needed to write one.
    //
    // Ids alone do not fix that; they only make it harder to guess. The fix
    // is resolveArchitects() below, which re-runs the SAME service-area test
    // match-architects.js used to produce the list in the first place. The
    // browser now supplies a selection, not an instruction.
    let architects = [];
    if (body.architects && Array.isArray(body.architects)) {
      architects = body.architects.filter(a => a && a.id);
    }

    if (!dealId || !address || !city || architects.length === 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Missing required fields: dealId, address, city, and at least one architect' })
      };
    }

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ── Fetch source Deal ─────────────────────────────────────────
    const deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
      'dealname', 'qpo_status', 'qpo_sent_count', 'qpo_generation_count',
      'qpo_homeowner_name', 'qpo_homeowner_email', 'qpo_homeowner_phone', 'qpo_homeowner_zip',
      'qpo_homeowner_address', 'homeowner_city', 'homeowner_state',
      'qpo_scope_summary', 'qpo_line_items', 'qpo_total_cost', 'qpo_low_end_cost', 'qpo_project_goals', 'qpo_goal_tags',
      'qpo_property_info', 'qpo_id_requested', 'qpo_form_data', 'qpo_host_architect_id'
    ]);
    const props = deal.properties;
    const currentSentCount = parseInt(props.qpo_sent_count) || 0;

    // ── White Label gate (30 Oct 2026) ────────────────────────────
    // "Homeowners that come to your website are never shown other
    // architects", and a White Label arc never overlaps any other arc.
    //   host mode → the host and nobody else, and only with no live arc
    //               anywhere;
    //   pool mode → refused while a host arc is live.
    // Lookup failures throw to the 500 below rather than falling open: an
    // unguarded send here is the leak this gate exists to stop.
    const originHost = await resolveHost(hubspotClient, hostFromEvent(event));
    const homeownerClones = await clonesForHomeowner(hubspotClient, props.qpo_homeowner_email);
    const routing = await decideRouting(hubspotClient, {
      originHost, deal: props, dealId, clones: homeownerClones,
    });

    if (routing.blocked) {
      console.log(`send-qpo: BLOCKED ${dealId} (${routing.reason})`);
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({
          success: false,
          error: blockedMessage(routing.reason, routing.host),
          blockedReason: routing.reason,
        })
      };
    }

    if (routing.mode === 'host') {
      const hostId = routing.host.id;
      const picked = architects.map(a => String(a.id));
      if (picked.length !== 1 || picked[0] !== hostId) {
        console.log(`send-qpo: REFUSED ${dealId} — host-only outline, selection [${picked.join(',')}]`);
        return {
          statusCode: 403,
          headers: corsHeaders,
          body: JSON.stringify({ success: false,
            error: `This outline goes to ${routing.host.firm} only.` })
        };
      }
      architects = [{ id: hostId, rank: 1 }];
    }

    // ── Property info → qpo_form_data.propertyInfo ────────────────
    // Merged HERE, before the clone loop, because every clone copies
    // qpo_form_data off the source deal. Merge it afterwards and the source
    // carries the answers while the architect's clone does not.
    //
    // This is the v2 object inside qpo_form_data — NOT qpo_property_info,
    // the flat v1 string nothing writes any more. Old and new records share
    // one shape: every key is present even when empty.
    const cleanPropertyInfo = sanitizePropertyInfo(propertyInfo);
    let formDataStr = props.qpo_form_data || '{}';
    if (cleanPropertyInfo) {
      let formData = {};
      try { formData = JSON.parse(formDataStr) || {}; } catch (e) { formData = {}; }
      if (typeof formData !== 'object' || Array.isArray(formData)) formData = {};
      formData.propertyInfo = cleanPropertyInfo;
      formDataStr = JSON.stringify(formData);
    }
    const currentGenCount = parseInt(props.qpo_generation_count) || 1;

    // ── Stale outline ─────────────────────────────────────────────
    // Refused before any clone is created. The page checks the same age
    // and routes to Change Scope; this is the enforcement.
    const ageDays = outlineAgeDays(props.qpo_form_data);
    if (ageDays !== null && ageDays > REPRICE_AFTER_DAYS) {
      console.log(`send-qpo: REFUSED ${dealId} — outline priced ${Math.floor(ageDays)} days ago`);
      return {
        statusCode: 409,
        headers: corsHeaders,
        body: JSON.stringify({
          success: false,
          error: 'REPRICE_REQUIRED',
          message: 'Costs have moved since this outline was priced. Update it with Change Scope, then send it again.',
        })
      };
    }

    // Routing clock is homeowner-local and weekend-aware: it accrues only
    // Mon–Fri in the homeowner's timezone (resolved from their zip), so a
    // QPO routed over the weekend doesn't burn its window before Monday.
    const homeownerTz = StageConfig.timeZoneForZip(props.qpo_homeowner_zip);
    const expiresAt = StageConfig.addBusinessHours(new Date(), StageConfig.ROUTING_WINDOW_HOURS, homeownerTz).toISOString();

// Resolve qpo_id_requested: prefer request-body value; else fall back to source deal (default true)
const effectiveIdRequested = (typeof idRequested === 'boolean')
  ? idRequested
  : props.qpo_id_requested !== 'false';
const idRequestedStr = effectiveIdRequested ? 'true' : 'false';

    // Refusals from the resolver below. Kept separate from
    // skippedArchitects, which is keyed on email and only exists once an
    // architect has been resolved — an id that never resolved has no email
    // to report under.
    const skippedIds = [];

    // ── Resolve ids → architects, and RE-VERIFY ELIGIBILITY ──────
    //
    // One read per selected architect, direct by id — not a search, so no
    // index lag. Each is then put back through the same service-area test
    // match-architects.js used to build the list the homeowner chose from.
    //
    // Re-running it matters because the two calls are days apart: matching
    // happens when the QPO page is opened and the QPO stays open for seven.
    // An architect can narrow their service area in between. The homeowner's
    // stale card would still be sitting in their browser.
    //
    // Budget floor and the 30-day exclusion are deliberately NOT re-tested.
    // Both are advisory filters that shape what gets OFFERED; enforcing them
    // again here would silently drop a send the homeowner made in good faith
    // from a list Scopify itself produced. Service area is different — it is
    // the architect's own declaration of where they work, and sending
    // outside it routes work to someone who never agreed to receive it.
    const resolved = new Map();
    for (const a of architects) {
      const id = String(a.id || '').trim();
      if (!id || resolved.has(id)) continue;
      try {
        const c = await hubspotClient.crm.contacts.basicApi.getById(id, [
          'email', 'firstname', 'lastname', 'company',
          'scopify_service_prefixes', 'scopify_service_zips',
        ]);
        const p = c.properties || {};
        const email = String(p.email || '').toLowerCase().trim();
        if (!email) {
          skippedIds.push({ id, reason: 'no-email' });
          continue;
        }
        const area = p.scopify_service_prefixes || p.scopify_service_zips;
        if (!area || !matchesServiceZips(props.qpo_homeowner_zip || '', area)) {
          console.log(`send-qpo: REFUSED ${id} — does not serve ${props.qpo_homeowner_zip}`);
          skippedIds.push({ id, reason: 'out-of-area' });
          continue;
        }
        resolved.set(id, {
          id,
          email,
          name: [p.firstname, p.lastname].filter(Boolean).join(' ') || p.company || email,
          rank: a.rank || 0,
        });
      } catch (e) {
        // A bad id is a bad request, not a fall-open. The old code let an
        // unrecognised address through; an unrecognised id is refused.
        console.error(`send-qpo: could not resolve architect ${id}`, e.message);
        skippedIds.push({ id, reason: 'unknown-architect' });
      }
    }

    const availability = await lookupAvailability(
      hubspotClient,
      [...resolved.values()].map(r => r.email)
    );

    // ── Loop through architects: availability + dupe-check + create ──
    const createdDeals = [];
    const skippedArchitects = [];
    // Server-side only. createdDeals goes back to the browser and must not
    // carry emails; the notification loop below needs them. Keyed on the
    // clone id so the two lists cannot drift.
    const emailByCloneId = new Map();

    for (const arch of resolved.values()) {
      const email = arch.email;

      // Unavailable architects are skipped, never routed to. `undefined`
      // means the lookup returned no row — a stale or mistyped email, or a
      // failed lookup that fell open — and is allowed through rather than
      // silently dropping a legitimate send.
      const unavailable = availability.get(email);
      if (unavailable) {
        skippedArchitects.push({ email, name: arch.name || '', reason: unavailable });
        console.log(`send-qpo: skipped ${email} (${unavailable}) for source ${dealId}`);
        continue;
      }

      // Guard: prevent duplicate send to same architect.
      //
      // Only a LIVE clone blocks (31 Oct 2026). Declined always freed the
      // architect; a clone closed before scheduling now does too, so a
      // homeowner who lapsed or chose "Not right now" can come back to the
      // same architect — weeks or years later — as a new request. The old
      // clone stays as the record (it counts as "paused" on the architect's
      // Overview, and drives the "Returning" chip on the new one).
      //
      // Every clone for this pair is read, not just one: after a return
      // there are two, and the first by index order may be the closed one.
      const dupeCheck = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            { propertyName: 'qpo_source_deal_id', operator: 'EQ', value: dealId },
            { propertyName: 'qpo_matched_architect', operator: 'EQ', value: email },
          ],
        }],
        properties: ['qpo_status', 'qpo_archived', 'qpo_archive_reason',
          'qpo_trashed_by_architect', 'qpo_close_reason',
          'qpo_scheduling_expired_at', 'qpo_sched_not_now_at'],
        limit: 20,
      });

      const liveClone = (dupeCheck.results || []).some(r => {
        const rp = r.properties || {};
        if (rp.qpo_status === 'declined') return false;
        if (closedBeforeScheduling(rp)) return false;
        return true;
      });
      if (liveClone) {
        skippedArchitects.push({ email, reason: 'already-sent' });
        continue;
      }

      // FEE RATE IS NOT STAMPED HERE — changed 22 Aug.
      //
      // This used to look up architect_fee_rate, skip the architect
      // entirely if it was missing, and freeze the value onto the clone as
      // qpo_fee_rate. Both halves were wrong:
      //
      //   THE SKIP gated routing on contract data. An architect who had
      //   never opened their Contract tab silently never received the QPO,
      //   never took the consultation, and Scopify never billed the $399 —
      //   over a contract no homeowner had asked for yet. Routing needs
      //   availability, images and project types. Nothing more.
      //
      //   THE FREEZE happened at the wrong moment. Every architect is
      //   seeded at 7.5%, so this stamped a plausible-looking rate they had
      //   never chosen onto a live deal before they had seen it. Set your
      //   real rate afterwards and the deal still drafted at 7.5.
      //
      // qpo_fee_rate is now set by the architect at draft prep (update-qpo
      // action 'set-fee-rate') and frozen at issue-final-contract, along
      // with the terms snapshot. Until then contract-render.js and
      // get-qpos.js fall back to the architect's live architect_fee_rate,
      // so nothing renders empty in the meantime.

      // White Label: the clone carries the host so the no-overlap rule can
      // read a live host arc straight off the homeowner's clones.
      const hostStamp = routing.mode === 'host' ? { qpo_host_architect_id: routing.host.id } : {};

      // Create architect Deal (clone from source)
      const architectDeal = await hubspotClient.crm.deals.basicApi.create({
        properties: {
          ...hostStamp,
          dealname: `QPO — ${props.qpo_homeowner_name || 'Homeowner'} → ${arch.name || email}`,
          qpo_source_deal_id: dealId,
          qpo_status: 'consultation-requested',
          qpo_matched_architect: email,
          qpo_homeowner_name: props.qpo_homeowner_name || '',
          qpo_homeowner_email: props.qpo_homeowner_email || '',
          qpo_homeowner_phone: props.qpo_homeowner_phone || '',
          qpo_homeowner_zip: props.qpo_homeowner_zip || '',
          qpo_homeowner_address: address,
          homeowner_city: city,
          homeowner_state: props.homeowner_state || '',
          qpo_scope_summary: props.qpo_scope_summary || '',
          qpo_project_goals: props.qpo_project_goals || '',
          qpo_goal_tags: props.qpo_goal_tags || '',
          qpo_line_items: props.qpo_line_items || '{}',
          qpo_total_cost: props.qpo_total_cost || '0',
          qpo_low_end_cost: props.qpo_low_end_cost || '0',
          qpo_property_info: props.qpo_property_info || '',
          qpo_form_data: formDataStr,
          qpo_generation_count: String(currentGenCount),
          qpo_routing_expires_at: expiresAt,
          qpo_architect_rank: String(arch.rank || 0),
          qpo_id_requested: idRequestedStr,
        }
      });

      emailByCloneId.set(String(architectDeal.id), email);
      createdDeals.push({
        architectDealId: architectDeal.id,
        // The id, not the address. qpo.html joins the response back onto its
        // matched-architect list to label the new consultation, and it no
        // longer holds emails to join on. `email` is deliberately omitted
        // rather than left in — the whole point of this change is that the
        // browser never receives one.
        architectId: arch.id,
        name: arch.name || '',
        rank: arch.rank || 0,
      });

      console.log(`Architect Deal created (${architectDeal.id}) for source ${dealId} → ${email} [rank ${arch.rank}]`);
    }

    if (createdDeals.length === 0) {
      // The old message assumed one cause: already sent. Now there are
      // three, and telling a homeowner their request "has already been
      // sent" when the architect actually closed their account would send
      // them looking for a consultation that will never arrive.
      const unavailableCount = skippedArchitects.filter(
        sk => sk.reason === 'paused' || sk.reason === 'account-closed'
      ).length;

      const error = unavailableCount === skippedArchitects.length
        ? (unavailableCount === 1
            ? 'That architect is no longer taking new projects. Please choose another from your matches.'
            : 'Those architects are no longer taking new projects. Please choose others from your matches.')
        : 'Consultation requests have already been sent to all selected architects.';

      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error, skipped: skippedArchitects })
      };
    }

    // ── Update source Deal ────────────────────────────────────────
    const sourceUpdate = {
      qpo_sent_count: String(currentSentCount + createdDeals.length),
      qpo_version_sent: String(currentGenCount),
      qpo_routing_expires_at: expiresAt,
    };

    // Homeowner accepted the 240-hour arc at the pre-send panel. Written
    // only on a successful send — bailing at the address pane stamps nothing.
    if (termsAcknowledgedAt) {
      sourceUpdate.qpo_terms_acknowledged_at = termsAcknowledgedAt;
    }

    // Frozen snapshot on the source: the answers as given at this send.
    if (cleanPropertyInfo) {
      sourceUpdate.qpo_form_data = formDataStr;
    }

    if (!props.qpo_homeowner_address) {
      sourceUpdate.qpo_homeowner_address = address;
    }

    // A pool-started outline sent from a host's site (she found the
    // architect's website later) now belongs to that host too.
    if (routing.mode === 'host' && !props.qpo_host_architect_id) {
      sourceUpdate.qpo_host_architect_id = routing.host.id;
    }
    if (!props.homeowner_city) {
  sourceUpdate.homeowner_city = city;
}

// Persist homeowner's ID-requested choice if they sent one
if (typeof idRequested === 'boolean') {
  sourceUpdate.qpo_id_requested = idRequestedStr;
}

    await hubspotClient.crm.deals.basicApi.update(dealId, {
      properties: sourceUpdate
    });

    console.log(`Source Deal updated (${dealId}) | sent_count: ${currentSentCount + createdDeals.length} | expires: ${expiresAt}`);

    // ── Living record on the Contact (myProperty) ─────────────────
    // Second half of the dual write. The deal copy above is frozen; this
    // one is upserted by address so a second QPO on the same house updates
    // the card rather than adding a duplicate. NON-FATAL: the send has
    // already landed, and a Contact write failing must not turn a
    // successful send into a 500 the homeowner retries.
    if (cleanPropertyInfo) {
      await upsertContactProperty(hubspotClient, props.qpo_homeowner_email, {
        address, city,
        state: props.homeowner_state || '',
        zip: props.qpo_homeowner_zip || '',
        sourceDealId: String(dealId),
        propertyInfo: cleanPropertyInfo,
      });
    }

    // ── Send notifications to all architects ──────────────────────
    const otherCount = createdDeals.length - 1;
    for (const arch of createdDeals) {
      // createdDeals carries no email (it goes to the browser). Look it up
      // by clone id — reading arch.email here sent every notification to
      // `undefined` between 1 Sep and this fix.
      const toEmail = emailByCloneId.get(String(arch.architectDealId));
      if (!toEmail) { console.error('send-qpo: no email for clone', arch.architectDealId); continue; }
      await sendNotification('architect-new-qpo', toEmail, {
        homeownerName: props.qpo_homeowner_name || 'A homeowner',
        zip: props.qpo_homeowner_zip || '',
        totalCost: props.qpo_total_cost || '0',
        otherArchitectCount: otherCount,
        expiresAt,
        // Rendered in the homeowner's zone. Matching is geographic, so this
        // is the architect's zone too — one resolution serves both.
        timeZone: homeownerTz,
      });
    }



    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        sourceDealId: dealId,
        created: createdDeals,
        skipped: skippedArchitects,
        expiresAt,
      })
    };

  } catch (error) {
    console.error('Error sending QPO:', error);
    const status = error.statusCode === 404 ? 404 : 500;
    return {
      statusCode: status,
      headers: corsHeaders,
      body: JSON.stringify({
        success: false,
        error: status === 404 ? 'QPO not found' : error.message
      })
    };
  }
};