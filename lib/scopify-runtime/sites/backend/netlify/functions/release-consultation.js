// release-consultation.js
//
// The architect gives a booked consultation back, 24 hours or more
// before it starts. The honest exit that makes the missed-consultation
// fee fair (locked 22 Sep 2026).
//
// ── WHY THIS EXISTS ───────────────────────────────────────────
//
// An architect who simply doesn't turn up costs the homeowner an hour
// they cleared and $199 they put at risk, so a no-show carries a $199
// fee at arrears billing. A fee with no way to bow out early would
// punish real conflicts, and an architect who felt trapped would either
// sit through meetings they'd written off or leave the platform. So:
// release early and there is no fee, the same courtesy the homeowner
// has for moving a booking once.
//
//   • 24 hours or more ahead   → release, hold returned in full
//   • inside 24 hours          → refused. At that range the homeowner
//                                cannot fill the day either, and the
//                                verdict belongs to the sweep
//   • one free release per billing cycle; the second in the same cycle
//     is counted here and its $199 recorded in Stripe for the next
//     statement (architect-billing.js, 29 Sep 2026). Standard and
//     Special only — Free Consults pays no fees
//
// The homeowner is NOT punished for any of it: the hold is released,
// their outline goes straight back to scheduling for the usual 36
// business hours, and their one reschedule is handed back (they did not
// spend it — this is not their doing).
//
// Auth matches the architect side of update-qpo.js: the caller states
// the architect email and it must equal qpo_matched_architect on the
// deal. An architect can only release their own consultation.
const hubspot = require('../../../../hubspot.cjs');
const StripeHold = require('./stripe-hold');
const StageConfig = require('./stage-config');
const { sendNotification } = require('./send-notification');
const Billing = require('./architect-billing');

const HOUR = 60 * 60 * 1000;

// Mirrors the homeowner's reschedule floor in book-slot.js. The same
// number for both sides, because it protects the same thing: a cleared
// hour that can no longer be filled.
const RELEASE_FLOOR_HOURS = 24;

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  try {
    const body = JSON.parse(event.body || '{}');
    const dealId = String(body.dealId || '').trim();
    const claimed = String(body.architectEmail || '').trim().toLowerCase();
    // Optional, and shown to the homeowner verbatim. Trimmed hard —
    // this is the one free-text field an architect can put in front of
    // a homeowner from this endpoint.
    const note = String(body.note || '').trim().slice(0, 300);

    if (!dealId) return bad(400, 'dealId is required');
    if (!claimed) return bad(400, 'architectEmail is required');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
        'qpo_matched_architect', 'qpo_architect_name', 'qpo_architect_firm',
        'qpo_homeowner_email', 'qpo_homeowner_name', 'qpo_homeowner_zip',
        'qpo_slot_start_at', 'qpo_slot_end_at', 'qpo_status', 'qpo_archived',
        'qpo_consult_outcome', 'qpo_source_deal_id', 'qpo_onsite_required',
        'qpo_hold_status', 'qpo_hold_payment_intent_id',
      ]);
    } catch (e) {
      return bad(404, 'Consultation not found');
    }

    const p = deal.properties || {};
    const architectEmail = String(p.qpo_matched_architect || '').trim().toLowerCase();
    if (!architectEmail || claimed !== architectEmail) {
      return bad(403, 'This consultation belongs to another architect.');
    }

    if (p.qpo_archived === 'true') return bad(409, 'This consultation is no longer active.');
    if (p.qpo_consult_outcome) return bad(409, 'This consultation already has an outcome.');

    const startMs = Number(p.qpo_slot_start_at) || Date.parse(p.qpo_slot_start_at || '');
    if (!startMs) return bad(409, 'There is no booked time to release.');

    const hoursOut = (startMs - Date.now()) / HOUR;
    if (hoursOut < RELEASE_FLOOR_HOURS) {
      return bad(409,
        `A consultation can only be released ${RELEASE_FLOOR_HOURS} hours or more before it starts. ` +
        `Inside that, please join the call.`,
        { reason: 'inside-floor', floorHours: RELEASE_FLOOR_HOURS });
    }

    const tz = StageConfig.timeZoneForZip(p.qpo_homeowner_zip);

    // ── The homeowner's money comes back first ─────────────────
    // Before anything else is written. A release that cleared the slot
    // but left $199 pending would be the worst possible failure here.
    if (p.qpo_hold_status === StripeHold.HOLD.AUTHORIZED && p.qpo_hold_payment_intent_id) {
      const rel = await StripeHold.releaseHold({
        paymentIntentId: p.qpo_hold_payment_intent_id, dealId,
      });
      if (!rel.ok) {
        console.error(`RELEASE: hold release FAILED on deal ${dealId}: ${rel.error}`);
        return bad(502, "We couldn't release the homeowner's card hold. Nothing was changed — please try again.");
      }
    }

    // ── Back to scheduling ─────────────────────────────────────
    // Everything belonging to THIS consultation is cleared so the next
    // booking is judged on its own facts — the same reset the sweep
    // uses after a no-show. qpo_reschedule_count returns to 0: the
    // homeowner never spent a change, and leaving it would charge them
    // for the architect's conflict.
    const hours = StageConfig.clockHoursForStage('scheduling-discovery', {
      onsiteRequired: p.qpo_onsite_required,
    });
    const expiresAt = hours
      ? StageConfig.addBusinessHours(new Date(), hours, tz).getTime()
      : '';

    await hubspotClient.crm.deals.basicApi.update(dealId, {
      properties: {
        qpo_workflow_stage: 'scheduling-discovery',
        qpo_stage_expires_at: expiresAt,
        qpo_status: 'scheduling',
        qpo_slot_start_at: '',
        qpo_slot_end_at: '',
        qpo_reschedule_count: '0',
        qpo_homeowner_joined_at: '',
        qpo_architect_joined_at: '',
        qpo_homeowner_arrived_at: '',
        qpo_architect_arrived_at: '',
        qpo_reminder_24h_sent_at: '',
        qpo_reminder_15m_sent_at: '',
        qpo_scheduling_halfway_sent_at: '',
        qpo_scheduling_reminder_sent_at: '',
        qpo_hold_status: StripeHold.HOLD.RELEASED,
        qpo_hold_resolved_at: Date.now(),   // epoch ms — HubSpot datetime
      },
    });

    // ── Count it against the cycle ─────────────────────────────
    // The first release in a billing cycle is free; the second is what
    // the $199 attaches to. Counted here, read at billing, and reset by
    // the billing run when a cycle closes. Best-effort: a counter that
    // failed to increment must never undo a release the homeowner has
    // already been told about.
    let releasesThisCycle = null;
    // true: the $199 is on the next statement. false: first release, no
    // fee. null: say nothing about money (plan pays no fees, billing is
    // off, or the counter couldn't be read).
    let feeApplies = null;
    try {
      const found = await hubspotClient.crm.contacts.searchApi.doSearch({
        filterGroups: [{ filters: [
          { propertyName: 'email', operator: 'EQ', value: architectEmail },
        ] }],
        properties: ['architect_release_count_cycle', 'scopify_billing_plan'],
        limit: 1,
      });
      const hit = found.results && found.results[0];
      if (hit) {
        const prior = Number(hit.properties.architect_release_count_cycle) || 0;
        releasesThisCycle = prior + 1;
        await hubspotClient.crm.contacts.basicApi.update(hit.id, {
          properties: { architect_release_count_cycle: String(releasesThisCycle) },
        });
        if (Billing.feesApply(Billing.planOf(hit.properties))) {
          feeApplies = releasesThisCycle > 1;
          if (feeApplies) {
            try {
              const fee = await Billing.recordSecondReleaseFee(architectEmail, dealId, startMs);
              // Billing switched off: say nothing rather than promise a fee.
              if (!fee.recorded && fee.reason === 'billing-off') feeApplies = null;
            } catch (e) {
              console.error(`RELEASE: fee not recorded for ${architectEmail} on deal ${dealId} — RESOLVE BY HAND:`, e && e.message);
            }
          }
        }
      } else {
        console.error(`RELEASE: no contact found for ${architectEmail} — release not counted`);
      }
    } catch (e) {
      console.error(`RELEASE: release count failed for ${architectEmail}:`, e && e.message);
    }

    // ── Tell both sides ────────────────────────────────────────
    const firm = p.qpo_architect_firm || p.qpo_architect_name || 'The architect';
    const when = fmtIn(startMs, tz);

    if (p.qpo_homeowner_email) {
      try {
        await sendNotification('consultation-released-homeowner', p.qpo_homeowner_email, {
          firstName: (p.qpo_homeowner_name || 'there').split(' ')[0],
          architectFirm: firm,
          architectName: p.qpo_architect_name || '',
          dateLabel: when.dateLabel,
          timeLabel: when.timeLabel,
          timeZone: tz,
          note,
          qpoDealId: p.qpo_source_deal_id || dealId,
        });
      } catch (e) {
        console.error(`RELEASE: homeowner email failed on deal ${dealId}:`, e && e.message);
      }
    }

    try {
      await sendNotification('consultation-released-architect', architectEmail, {
        dateLabel: when.dateLabel,
        timeLabel: when.timeLabel,
        timeZone: tz,
        // Second and later releases in a cycle carry the fee. null when
        // the counter could not be read — the email then says nothing
        // about money rather than guessing.
        feeApplies,
      });
    } catch (e) {
      console.error(`RELEASE: architect email failed on deal ${dealId}:`, e && e.message);
    }

    console.log(
      `RELEASED deal ${dealId} by ${architectEmail} — ${Math.round(hoursOut)}h out, ` +
      `release ${releasesThisCycle === null ? '?' : releasesThisCycle} this cycle`
    );

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        releasesThisCycle,
        feeApplies,
      }),
    };
  } catch (err) {
    console.error('release-consultation failed:', err && err.message);
    return bad(500, "We couldn't release this consultation. Please try again.");
  }
};

// Same formatter the sweep uses, in the homeowner's zone — the only
// zone either party should ever read a time in.
function fmtIn(ms, tz) {
  const d = new Date(ms);
  return {
    dateLabel: d.toLocaleDateString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', timeZone: tz,
    }),
    timeLabel: d.toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit', timeZone: tz,
    }),
  };
}
