// ══════════════════════════════════════════════════════════════
// GET-CONSULTATION-STATUS.JS — Homeowner consultation tracker
// ══════════════════════════════════════════════════════════════
// CHANGES:
// 1. Removed allResolved gating — schedulingUrl always returned per architect
// 2. Removed homeowner-all-resolved notification (template no longer exists)
// 3. Simplified auto-expire notification — just sends individual decline emails
// 4. Stamp qpo_archived_at timestamp on auto-archive; expose archivedAt in
//    response. Powers the 30-day cooldown shown on qpo.html architect cards
//    and the scheduled auto-trash cron.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const { authorizeDealRead } = require('../../../../deal-access.cjs');
const { sendNotification } = require('./send-notification');
const StageConfig = require('./stage-config');
const Daily = require('./daily-api');

// Maps workflow-stage keys to the HubSpot qpo_archive_reason INTERNAL NAME
// (sentence-form, matches the dropdown options in HubSpot).
const AUTO_ARCHIVE_REASONS = {
  'scheduling-discovery': "Homeowner didn't schedule discovery consult",
  'scheduling-onsite': "Homeowner didn't schedule on-site visit",
  'contract-sent': "Homeowner didn't sign contract",
  // Current beat model
  'draft-under-review': "Homeowner didn't respond to contract draft",
  'awaiting-signature': "Homeowner didn't sign contract",
};

// Format a booked slot in the HOMEOWNER's zone, not the browser's.
// The picker labelled these times server-side from the zip; deriving
// them again client-side would show a different hour to a homeowner
// reading their QPO from a hotel in another state.
function formatSlot(startMs, timeZone) {
  const d = new Date(startMs);
  if (isNaN(d.getTime())) return null;
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'long', month: 'long', day: 'numeric',
  }).format(d);
  const startLabel = new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: '2-digit',
  }).format(d);
  const endLabel = new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: '2-digit',
  }).format(new Date(d.getTime() + 60 * 60 * 1000));
  return { dateLabel, timeLabel: `${startLabel} – ${endLabel}` };
}

// ── Homeowner lights (3 Nov 2026) ───────────────────────────
// Mirrors lightsApply in set-light.js. HOMEOWNER_LIGHTS_EPOCH unset → the
// feature is off and nobody is asked.
function needsLight(p) {
  const epoch = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
  if (!Number.isFinite(epoch)) return false;
  if (p.qpo_archived === 'true' || p.qpo_status === 'converted') return false;
  if (p.qpo_homeowner_light) return false;
  const held = p.qpo_consult_outcome === 'Both Attended'
    || (!!p.qpo_homeowner_joined_at && !!p.qpo_architect_joined_at);
  if (!held) return false;
  const raw = p.qpo_discovery_held_at || p.qpo_slot_start_at;
  const at = Number(raw) || Date.parse(raw);
  return Number.isFinite(at) && at >= epoch;
}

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

  const sourceDealId = event.queryStringParameters?.dealId;

  if (!sourceDealId) {
    return {
      statusCode: 400,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'dealId required' }),
    };
  }

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });
    const access = await authorizeDealRead(event.queryStringParameters || {}, sourceDealId, hubspotClient, event);
    if (!access.ok) {
      return {
        statusCode: access.statusCode,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: access.error, code: access.code }),
      };
    }

    // Find all architect Deals linked to this source Deal
    const searchRes = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{
        filters: [
          { propertyName: 'qpo_source_deal_id', operator: 'EQ', value: sourceDealId },
        ],
      }],
      properties: [
  'qpo_matched_architect',
  'qpo_status',
  'qpo_generation_count',
  'createdate',
  'qpo_purchased_at',
  'qpo_routing_expires_at',
  'qpo_architect_rank',
  'qpo_homeowner_name',
  'qpo_homeowner_email',
  'qpo_consultation_stage',
  'qpo_archived',
  'qpo_archive_reason',
  'qpo_archived_at',
  'qpo_workflow_stage',
  'qpo_stage_expires_at',
  'qpo_locked_at',
  'qpo_homeowner_zip',
  'qpo_onsite_required',
  'qpo_revision_rounds',
  'qpo_accepted_at',
  'qpo_slot_start_at',
  'qpo_slot_end_at',
  'qpo_reschedule_count',
  // Hold state, so the page can show an action band when a card
  // declined (22 Sep 2026). HubSpot returns only what is asked for.
  'qpo_hold_status',
  'qpo_second_chance',
  'qpo_second_chance_declined',
  'qpo_room_url',
  'qpo_room_name',
  // "Not right now" (3 Oct 2026) — qpo.html shows a closed card for it.
  'qpo_sched_not_now_at',
  // Scheduling week (14 Oct 2026): 0 = first week, 1 = next week,
  // 2 = last chance. Written only by next-week.js.
  'qpo_sched_week_offset',
  // Homeowner lights (3 Nov 2026): whether qpo.html should ask "How did
  // your consultation go?" for this one. See needsLight below.
  'qpo_consult_outcome',
  'qpo_discovery_held_at',
  'qpo_homeowner_joined_at',
  'qpo_architect_joined_at',
  'qpo_homeowner_light',
],
      sorts: [{ propertyName: 'createdate', direction: 'ASCENDING' }],
      limit: 20,
    });

    const architectDeals = searchRes.results || [];
    const now = new Date();

    // ── Check for expired architect Deals and auto-decline ──────
    const expiredDeals = [];
    for (const deal of architectDeals) {
      const status = deal.properties.qpo_status;
      const expiresAt = deal.properties.qpo_routing_expires_at;

      if (status === 'consultation-requested' && expiresAt) {
        const expiryDate = new Date(expiresAt);
        if (now > expiryDate) {
          try {
            await hubspotClient.crm.deals.basicApi.update(deal.id, {
              properties: { qpo_status: 'declined' },
            });
            deal.properties.qpo_status = 'declined';
            expiredDeals.push(deal);
            console.log(`Auto-declined expired Deal ${deal.id} (architect: ${deal.properties.qpo_matched_architect})`);
          } catch (e) {
            console.error(`Failed to auto-decline Deal ${deal.id}:`, e.message);
          }
        }
      }
    }

// ── Check for expired workflow stages (homeowner-court only) ──
// Architect-court expiries (e.g. preparing-contract OVERDUE) are
// handled lazily on OS Dashboard load + by the scheduled cron.
const stageTransitions = [];
for (const deal of architectDeals) {
  if (deal.properties.qpo_archived === 'true') continue;

  const stageKey = deal.properties.qpo_workflow_stage;
  const stageExpiresAt = deal.properties.qpo_stage_expires_at;
  if (!stageKey || !stageExpiresAt) continue;

  const stageConfig = StageConfig.getStageConfig(stageKey);
  if (!stageConfig || stageConfig.court !== 'homeowner') continue;

  // stage-expiry-sweep.js OWNS scheduling-discovery expiry, and its verdict
  // is a WIPE (trash flag, status untouched), not an archive. Enforcing it
  // here too meant the same expiry produced two different end states
  // depending on whether the homeowner loaded this page before the hourly
  // cron fired. Cede the stage; the cron catches it within the hour.
  if (stageKey === 'scheduling-discovery') continue;
  if (!stageConfig.expiryAction || stageConfig.expiryAction === 'nudge-only') continue;
  // Auto-issue is owned by stage-expiry-sweep, which calls update-qpo.
  if (stageConfig.expiryAction === 'auto-issue') continue;

  if (now <= new Date(stageExpiresAt)) continue;

  // Stage clock has expired — fire the consequence.
  // Clocks are homeowner-local: resolve the zone from their zip so the
  // collapsed week is evaluated where the homeowner actually lives.
  const stageTz = StageConfig.timeZoneForZip(deal.properties.qpo_homeowner_zip);

  try {
    const action = stageConfig.expiryAction;
    const updateProps = {};

    if (action === 'auto-archive') {
      const reason = AUTO_ARCHIVE_REASONS[stageKey];
      if (!reason) {
        // A raw stage key is not a valid qpo_archive_reason enum value —
        // HubSpot rejects the WHOLE patch silently, leaving the deal
        // expired but un-archived. Refuse loudly instead of fabricating.
        console.error(`Stage ${stageKey} expired on Deal ${deal.id} but has no AUTO_ARCHIVE_REASONS entry — skipping archive. ADD THE MAPPING.`);
        continue;
      }
      updateProps.qpo_archived = 'true';
      updateProps.qpo_archive_reason = reason;
      updateProps.qpo_archived_at = now.toISOString();
    } else if (action === 'auto-proceed' || action === 'auto-lock') {
      // Legacy nine-stage paths. Retained so deals in flight resolve;
      // no current homeowner-court stage uses these actions.
      const nextStage = stageConfig.autoExpiryNextStage;
      const nextExpiresAt = StageConfig.computeExpiresAt(
        nextStage, now, stageTz,
        { onsiteRequired: deal.properties.qpo_onsite_required }
      );
      updateProps.qpo_workflow_stage = nextStage;
      // Epoch ms — matches the write format in update-qpo.js. Writing an
      // ISO string here previously left the same property in two formats
      // depending on which path fired.
      updateProps.qpo_stage_expires_at = nextExpiresAt ? new Date(nextExpiresAt).getTime() : '';
      if (action === 'auto-lock') {
        updateProps.qpo_locked_at = now.toISOString();
      }
    }

    await hubspotClient.crm.deals.basicApi.update(deal.id, { properties: updateProps });

    // Mirror updates onto local deal object so the response reflects new state.
    Object.assign(deal.properties, updateProps);

    stageTransitions.push({
      dealId: deal.id,
      fromStage: stageKey,
      action,
      toStage: updateProps.qpo_workflow_stage || null,
    });
    console.log(`Stage-expired Deal ${deal.id}: ${stageKey} → ${action}`);
    // TODO Step 7: send stage-expiry notifications here.
  } catch (e) {
    console.error(`Failed to apply stage expiry on Deal ${deal.id}:`, e.message);
  }
}

    // Look up architect contact details for each unique email
    const uniqueEmails = [...new Set(architectDeals.map(d => d.properties.qpo_matched_architect).filter(Boolean))];
    const architectProfiles = {};

    for (const email of uniqueEmails) {
      try {
        const contactSearch = await hubspotClient.crm.contacts.searchApi.doSearch({
          filterGroups: [{
            filters: [
              { propertyName: 'email', operator: 'EQ', value: email },
            ],
          }],
          properties: ['firstname', 'lastname', 'company'],
          limit: 1,
        });

        if (contactSearch.results && contactSearch.results.length > 0) {
          const c = contactSearch.results[0].properties;
          architectProfiles[email] = {
            // Carried so the response can key on an id instead of an address.
            // See the architectId note on the consultation payload below.
            id: contactSearch.results[0].id,
            name: [c.firstname, c.lastname].filter(Boolean).join(' ') || email,
            firm: c.company || '',
          };
        } else {
          // NOTE the fallback names: `name: email` puts the address into a
          // RENDERED field. Only reachable when a clone references an
          // architect with no contact record, which should not happen — but
          // if it does, the homeowner sees an email address on their page.
          // Left as-is because a blank architect name is its own confusion;
          // flagged so it is a known edge and not a surprise.
          architectProfiles[email] = { id: null, name: email, firm: '' };
        }
      } catch (e) {
        architectProfiles[email] = { id: null, name: email, firm: '' };
      }
    }

    // ── Calculate counts for response ──────────────────────────
    const resolvedStatuses = ['purchased', 'scheduling', 'confirmed', 'completed', 'converted', 'declined', 'archived'];
    const allStatuses = architectDeals.map(d => d.properties.qpo_status);
    const allResolved = allStatuses.length > 0 && allStatuses.every(s => resolvedStatuses.includes(s));
    const pendingCount = allStatuses.filter(s => !resolvedStatuses.includes(s)).length;

    // ── Send notifications for auto-expired deals ──────────────
    if (expiredDeals.length > 0) {
      const homeownerEmail = architectDeals[0]?.properties?.qpo_homeowner_email;

      for (const expired of expiredDeals) {
        const archEmail = expired.properties.qpo_matched_architect || '';
        const profile = architectProfiles[archEmail] || { name: archEmail, firm: '' };

        if (homeownerEmail) {
          await sendNotification('homeowner-declined', homeownerEmail, {
            architectName: profile.name,
            architectFirm: profile.firm,
            qpoDealId: sourceDealId,
            remainingCount: pendingCount,
          });
        }
      }
    }

    // Build response — schedulingUrl always included (no allResolved gating)
    const consultations = architectDeals.map(d => {
      const p = d.properties;
      const email = p.qpo_matched_architect || '';
      const profile = architectProfiles[email] || { name: email, firm: '', schedulingUrl: '' };

      // Booking state. slotStartAt drives the whole picker/booked
      // branch in qpo.html — its presence IS the booked flag.
      const slotTz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);
      const slotMs = p.qpo_slot_start_at
        ? (Number(p.qpo_slot_start_at) || Date.parse(p.qpo_slot_start_at))
        : null;
      const slot = slotMs ? formatSlot(slotMs, slotTz) : null;

      return {
  architectDealId: d.id,
  // architectId REPLACES architectEmail, 1 Sep 2026. qpo.html used the
  // address only to tell an architect card apart from an existing
  // consultation; an id does that and is meaningless off-platform.
  //
  // null when the contact lookup failed above. That fails SAFE: the
  // architect simply does not dedupe against their own card, so they appear
  // selectable again — and a re-send is refused by the dupe check in
  // send-qpo.js, which matches on the clone's qpo_matched_architect.
  architectId: profile.id || null,
  architectName: profile.name,
  architectFirm: profile.firm,
  status: p.qpo_status || 'consultation-requested',
  versionSent: parseInt(p.qpo_generation_count) || 1,
  requestedAt: p.createdate || null,
  purchasedAt: p.qpo_purchased_at || null,
  expiresAt: p.qpo_routing_expires_at || null,
  rank: parseInt(p.qpo_architect_rank) || 0,
  consultationStage: p.qpo_consultation_stage || null,
  workflowStage: p.qpo_workflow_stage || null,
  stageExpiresAt: p.qpo_stage_expires_at || null,
  lockedAt: p.qpo_locked_at || null,
  archived: p.qpo_archived === 'true',
  archiveReason: p.qpo_archive_reason || null,
  archivedAt: p.qpo_archived_at || null,
  acceptedAt: p.qpo_accepted_at || null,
  slotStartAt: slotMs ? new Date(slotMs).toISOString() : null,
  slotEndAt: slotMs ? new Date(slotMs + 60 * 60 * 1000).toISOString() : null,
  slotDateLabel: slot ? slot.dateLabel : null,
  slotTimeLabel: slot ? slot.timeLabel : null,
  slotTimeZone: slotTz,
  rescheduleCount: parseInt(p.qpo_reschedule_count, 10) || 0,
  // '' for a booking made before holds existed — the page treats that
  // as "no hold to worry about", never as a failure.
  holdStatus: p.qpo_hold_status || '',
  secondChance: p.qpo_second_chance === 'true',
  // The architect said no to the rebooking. The page shows why instead
  // of an empty picker (22 Sep 2026).
  secondChanceDeclined: p.qpo_second_chance_declined === 'true',
    // The homeowner closed this with "Not right now" (3 Oct 2026). Present
  // means the page renders a closed card instead of a picker.
  notNowAt: p.qpo_sched_not_now_at || null,
  // Which scheduling week the picker is on (14 Oct 2026). get-slots
  // returns the same value; this copy lets the card label itself before
  // the times load.
  weekOffset: parseInt(p.qpo_sched_week_offset, 10) || 0,
  // The homeowner's door into the consultation — room.html, NOT the
  // scopify.daily.co address. Rooms are private, so entry requires a
  // meeting token, and get-room.js is the only thing that mints one.
  // A bare daily.co URL is refused at the door, and refusal produces
  // no join event, so the sweep would score a present homeowner as a
  // no-show. Built server-side because the party key is an HMAC on
  // DAILY_API_KEY and cannot be computed in a browser.
  //
  // Keyed off qpo_room_name, not qpo_room_url: the name is what the
  // link is derived from. Absent until provisioning, which the pill
  // renders as "preparing" rather than pretending there is a link.
  roomUrl: p.qpo_room_name ? Daily.roomLink(p.qpo_room_name, 'homeowner') : null,
  // Held, under the lights, and not yet answered. qpo.html opens the
  // modal for it; set-light.js re-checks everything on submit, so this
  // only decides whether to ask.
  needsLight: needsLight(p),
};
    });

    return {
  statusCode: 200,
  headers: corsHeaders,
  body: JSON.stringify({
    success: true,
    consultations,
    allResolved,
    totalSent: architectDeals.length,
    expiredCount: expiredDeals.length,
    stageTransitions,
  }),
};

  } catch (err) {
    console.error('get-consultation-status error:', err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: err.message }),
    };
  }
};