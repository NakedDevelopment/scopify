// ══════════════════════════════════════════════════════════════
// BOOK-SLOT.JS — Homeowner books (or moves) a consultation
// ══════════════════════════════════════════════════════════════
// Auto-confirms. There is no architect confirmation step: the
// architect published the slot, so offering it and then asking them
// to approve it is two decisions where the arc allows one.
//
// ── Reschedule is ATOMIC, not cancel-then-rebook ─────────────
// The homeowner never occupies a "cancelled, not yet rebooked"
// state. Picking a new time overwrites the old one in a single call;
// if they don't pick, the original booking stands. That removes the
// window a cancel-rebook loop could stall inside, so the 1-reschedule
// cap below is belt-and-braces rather than load-bearing.
//
// The dead-end case is the ONLY true cancellation: no alternative
// slot exists, and the homeowner chooses to let the consult go.
// That path releases the slot and is handled by decline, not here.
//
// ── Collision ────────────────────────────────────────────────
// HubSpot has no transactions and no unique constraints, so two
// homeowners can write the same slot in the same second. Resolution
// is write-then-verify: claim it, re-read everyone holding it, and
// the lowest deal ID keeps it. The loser's slot is cleared and they
// are sent back to a freshly computed picker.
//
// ORDER MATTERS: when money lands (deploy 2b) the $199 authorization
// fires AFTER this resolution, never before. Charging first means
// the loser of a race holds an authorization against a booking they
// don't have, and you are refunding a bug nobody witnessed.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const StageConfig = require('./stage-config');
const StripeHold = require('./stripe-hold');
const { computeSlots, cleanWeekOffset } = require('./get-slots');
const { sendNotification } = require('./send-notification');
const Daily = require('./daily-api');

// Locked: 18h cancellation floor was replaced Aug 3 2026 by the
// 24h booking buffer, which get-slots.js enforces on generation.
// A submitted time is validated against that same generation, so
// there is no second cutoff constant to drift out of sync here.
const MAX_RESCHEDULES = 1;

// A booked consultation cannot be MOVED inside this many hours of its
// own start. Distinct from the 24h booking buffer, which constrains
// the slot being booked INTO — this constrains abandoning the slot
// already held. Without it a homeowner could vacate an hour the
// architect has blocked out, that morning, and the architect would
// find out by opening an empty room.
//
// 18 → 24 on 22 Aug 2026. It was 18 against a policy locked at 24, and
// the Terms now state 24 in writing on a public page, so the code and
// the contract disagreed: a homeowner could move a booking at hour 20
// that Terms &sect;6 already calls a no-show. Harmless while nothing was at
// stake; not harmless once a move at hour 20 is the difference between
// keeping and losing $199.
//
// Now equal to BOOKING_CUTOFF_HOURS in get-slots.js, and deliberately
// so: a booking can be moved right up to the moment it could no longer
// have been made. Beyond that point the only exit is not attending,
// which is a no-show and the hold is captured.
const RESCHEDULE_FLOOR_HOURS = 24;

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
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'POST only' }) };
  }

  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });

  try {
    const { dealId, startAt } = JSON.parse(event.body || '{}');
    if (!dealId) return bad(400, 'dealId required');
    if (!startAt) return bad(400, 'startAt required');

    const wanted = new Date(startAt);
    if (isNaN(wanted.getTime())) return bad(400, 'startAt must be an ISO date');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ── Load the clone ──────────────────────────────────────
    let deal;
    try {
      deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
        'qpo_matched_architect', 'qpo_homeowner_zip', 'qpo_homeowner_email',
        'qpo_homeowner_name', 'qpo_accepted_at', 'qpo_sched_anchor_at', 'qpo_slot_start_at', 'qpo_slot_end_at',
        'qpo_reschedule_count', 'qpo_status', 'qpo_archived', 'qpo_workflow_stage',
        'qpo_source_deal_id', 'qpo_consult_outcome',
        'qpo_room_name', 'qpo_room_url',
        // Hold state. Every name enumerated — HubSpot returns only what
        // is asked for, and an omitted qpo_hold_status reads as undefined,
        // which would look like "no hold" on a booking that has one and
        // authorize a second $199 against the same card.
        'qpo_hold_status', 'qpo_hold_payment_intent_id',
        'qpo_hold_customer_id', 'qpo_hold_setup_intent_id',
        'qpo_second_chance', 'qpo_second_chance_declined',
        'qpo_sched_not_now_at',
        // Week offset (14 Oct 2026): which scheduling week the picker is
        // on, and the deadline next-week.js set for it.
        'qpo_sched_week_offset', 'qpo_stage_expires_at',
        // Restored if a reschedule loses a collision (15 Oct 2026).
        'qpo_reminder_24h_sent_at', 'qpo_reminder_15m_sent_at',
      ]);
    } catch (e) {
      return bad(404, 'QPO not found');
    }
    const p = deal.properties || {};

    if (p.qpo_archived === 'true') return bad(409, 'This QPO is no longer active.');
    if (p.qpo_status === 'declined') return bad(409, 'This architect is no longer available.');
        // Closed by the homeowner with "Not right now" (3 Oct 2026). Final —
    // a picker left open in another tab must not book it back to life.
    if (p.qpo_sched_not_now_at) return bad(409, 'You closed this consultation, so it can no longer be booked.', { reason: 'closed' });
    if (!p.qpo_accepted_at) return bad(409, 'This QPO has not been accepted yet.');

    // The architect declined the one rebooking a homeowner no-show
    // opens (22 Sep 2026). get-slots already returns nothing for this,
    // but the page is never the gate — a stale tab must not be able to
    // claim an hour the architect has said no to.
    if (p.qpo_second_chance === 'true' && p.qpo_second_chance_declined === 'true') {
      return bad(409, 'This architect is not available for another consultation on this project.',
        { reason: 'second-chance-declined' });
    }

    const architectEmail = (p.qpo_matched_architect || '').toLowerCase().trim();
    const zip = (p.qpo_homeowner_zip || '').trim();
    if (!architectEmail || !zip) return bad(500, 'This QPO is missing architect or location data.');

    // Same anchor get-slots uses — see the note there (15 Oct 2026).
    const anchorRaw = p.qpo_sched_anchor_at || p.qpo_accepted_at;
    const acceptedRaw = Number(anchorRaw);
    const acceptedAt = new Date(Number.isFinite(acceptedRaw) && acceptedRaw > 0 ? acceptedRaw : anchorRaw);
    if (isNaN(acceptedAt.getTime())) return bad(500, 'Unreadable acceptance date on this QPO');

    // ── Card gate ───────────────────────────────────────────
    // Checked BEFORE anything is claimed. create-hold-setup.js writes
    // qpo_hold_setup_intent_id when the homeowner opens the card form;
    // absent, they never completed it. Discovering that after the slot
    // is claimed would mean rolling back a booking both parties may
    // already have been emailed about.
    //
    // Not fatal on a reschedule: the card is already saved from the
    // original booking, which is what lets a reschedule stay atomic
    // rather than sending them back through a second card form.
    if (!p.qpo_hold_setup_intent_id) {
      return bad(409,
        'Please add a card before choosing your time.',
        { reason: 'no-card-on-file', needsCardSetup: true });
    }

    // ── Reschedule gate ─────────────────────────────────────
    const hadBooking = !!p.qpo_slot_start_at;
    const rescheduleCount = parseInt(p.qpo_reschedule_count, 10) || 0;
    if (hadBooking) {
      const existing = new Date(Number(p.qpo_slot_start_at) || p.qpo_slot_start_at);
      if (!isNaN(existing.getTime()) && existing.getTime() === wanted.getTime()) {
        return bad(409, 'That is already your scheduled time.');
      }
      if (rescheduleCount >= MAX_RESCHEDULES) {
        return bad(409, 'You have already changed this consultation once. Your current time stands.');
      }
      if (!isNaN(existing.getTime())) {
        const hoursOut = (existing.getTime() - Date.now()) / 3600000;
        if (hoursOut < RESCHEDULE_FLOOR_HOURS) {
          return bad(409,
            `Your consultation starts in under ${RESCHEDULE_FLOOR_HOURS} hours and can no longer be moved.`,
            { reason: 'reschedule-floor' });
        }
      }
    }

    // Which week the picker showed. Validation must use the same one, or
    // a next-week slot would be refused as "never offered".
    const weekOffset = cleanWeekOffset(p.qpo_sched_week_offset);

    // ── Validate against the SAME generation the picker used ──
    // Not a re-derivation. If the submitted time isn't in this list
    // it was never offered, or it went while the homeowner decided.
    const avail = await computeSlots(hubspotClient, {
      architectEmail, zip, acceptedAt,
      requestOverflow: true,          // a submitted overflow slot is legitimate
      ignoreDealId: dealId,           // their own current booking isn't a blocker
      weekOffset,
    });

    const match = avail.slots.find(s => new Date(s.startAt).getTime() === wanted.getTime());
    if (!match) {
      return bad(409, 'That time is no longer available.', {
        reason: avail.band.expired ? 'window-closed' : 'slot-taken',
        slots: avail.slots,
        band: avail.band,
        timeZone: avail.timeZone,
      });
    }

    // ── Claim it ────────────────────────────────────────────
    const startMs = new Date(match.startAt).getTime();
    const endMs = new Date(match.endAt).getTime();

    const claim = {
      qpo_slot_start_at: startMs,
      qpo_slot_end_at: endMs,
      qpo_status: 'confirmed',
    };
    if (hadBooking) {
      claim.qpo_reschedule_count = rescheduleCount + 1;
      // Any reminder already sent quotes the OLD time. Clear the
      // stamps so the sweep re-sends against the new one.
      claim.qpo_reminder_24h_sent_at = '';
      claim.qpo_reminder_15m_sent_at = '';
    }

    // Booked — no clock until the consult date arrives.
    // scheduled-discovery carries clockHours: null by design.
    const tz = StageConfig.timeZoneForZip(zip);
    Object.assign(claim, buildStageProps('scheduled-discovery', tz));

    // Every rollback below returns the deal to scheduling. In week one
    // that restarts the 36-hour clock as before. In a later week the
    // deadline is the end of that week, set by next-week.js, and is
    // restored as it was — a fresh 36 hours could cut it short, or run
    // past the last bookable slot (14 Oct 2026).
    const rollbackStage = () => (weekOffset > 0 && p.qpo_stage_expires_at)
      ? { qpo_workflow_stage: 'scheduling-discovery', qpo_stage_expires_at: p.qpo_stage_expires_at }
      : buildStageProps('scheduling-discovery', tz);

    await hubspotClient.crm.deals.basicApi.update(dealId, { properties: claim });

    // ── Verify: did anyone else claim the same instant? ──────
    const rivals = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{
        filters: [
          { propertyName: 'qpo_matched_architect', operator: 'EQ', value: architectEmail },
          { propertyName: 'qpo_slot_start_at', operator: 'EQ', value: String(startMs) },
        ],
      }],
      properties: ['qpo_slot_start_at', 'qpo_archived', 'qpo_status', 'qpo_consult_outcome'],
      limit: 20,
    });

    const holders = (rivals.results || []).filter(d => {
      const q = d.properties;
      if (q.qpo_archived === 'true') return false;
      if (q.qpo_status === 'declined') return false;
      if (q.qpo_consult_outcome === 'Cancelled') return false;
      return true;
    });

    if (holders.length > 1) {
      // Lowest deal ID wins. Arbitrary but deterministic, and both
      // racers reach the same verdict without coordinating.
      const winner = holders
        .map(d => d.id)
        .sort((x, y) => (BigInt(x) < BigInt(y) ? -1 : BigInt(x) > BigInt(y) ? 1 : 0))[0];

      if (String(winner) !== String(dealId)) {
        // We lost. Roll the claim back and hand them a fresh picker.
        //
        // A RESCHEDULE that loses goes back to the booking it had
        // (15 Oct 2026). Before, it was cleared to "scheduling" like a
        // first booking — the homeowner lost a confirmed time to a race on
        // a different one. Nothing else has moved yet at this point: the
        // old hold is still live and the room still points at the old
        // time, so restoring these fields restores the whole booking.
        const rollback = hadBooking
          ? {
              qpo_slot_start_at: p.qpo_slot_start_at,
              qpo_slot_end_at: p.qpo_slot_end_at || '',
              qpo_status: p.qpo_status || 'confirmed',
              qpo_reschedule_count: String(rescheduleCount),
              qpo_workflow_stage: p.qpo_workflow_stage || 'scheduled-discovery',
              qpo_stage_expires_at: p.qpo_stage_expires_at || '',
              qpo_reminder_24h_sent_at: p.qpo_reminder_24h_sent_at || '',
              qpo_reminder_15m_sent_at: p.qpo_reminder_15m_sent_at || '',
            }
          : Object.assign({
              qpo_slot_start_at: '',
              qpo_slot_end_at: '',
              qpo_status: 'scheduling',
            }, rollbackStage());
        await hubspotClient.crm.deals.basicApi.update(dealId, { properties: rollback });

        console.log(`COLLISION: deal ${dealId} lost ${match.startAt} to ${winner}`);

        const fresh = await computeSlots(hubspotClient, {
          architectEmail, zip, acceptedAt, requestOverflow: true, ignoreDealId: dealId,
          weekOffset,
        });
        return bad(409, hadBooking
          ? 'That time was taken a moment ago. Your original time still stands.'
          : 'That time was taken a moment ago. Here are the times still open.', {
          reason: 'collision',
          keptBooking: hadBooking,
          slots: fresh.slots,
          band: fresh.band,
          timeZone: fresh.timeZone,
        });
      }
      console.log(`COLLISION: deal ${dealId} WON ${match.startAt} over ${holders.length - 1} other(s)`);
    }

    // ── The $199 hold ───────────────────────────────────────
    // Here, and nowhere earlier. This file reserved the ordering before
    // the money existed: the loser of a race must never hold an
    // authorization against a booking they don't have. Everything above
    // this line is reversible; a charge is not.
    //
    // ON A RESCHEDULE the old authorization is VOIDED first and a new
    // one placed against the same saved card. An authorization cannot be
    // moved to a new date and would expire against the old one anyway.
    // The homeowner sees one pending charge throughout and is never sent
    // back to a card form, which is what keeps reschedule atomic.
    //
    // A DECLINE ROLLS THE BOOKING BACK. The slot is already claimed at
    // this point, so a failed hold would otherwise leave an architect's
    // hour given away with no commitment behind it — the exact thing the
    // hold exists to prevent. Reuses the collision rollback shape.
    let holdProps = {};
    {
      const priorPi = p.qpo_hold_payment_intent_id;
      if (hadBooking && priorPi) {
        // Voided before the replacement is placed. Two live
        // authorizations for one consultation is two pending charges on
        // one statement, and the homeowner cannot tell which is real.
        const rel = await StripeHold.releaseHold({ paymentIntentId: priorPi, dealId });
        if (!rel.ok) {
          console.error(`Reschedule: could not void prior hold on deal ${dealId} — continuing`);
        }
      }

      const card = await StripeHold.paymentMethodFromSetup(p.qpo_hold_setup_intent_id);
      if (!card || !card.paymentMethodId) {
        // The SetupIntent exists but never succeeded — an abandoned card
        // form. Roll back rather than book without a hold.
        await hubspotClient.crm.deals.basicApi.update(dealId, {
          properties: Object.assign({
            qpo_slot_start_at: '', qpo_slot_end_at: '', qpo_status: 'scheduling',
          }, rollbackStage()),
        });
        return bad(409, 'Your card was not saved. Please add it again.',
          { reason: 'card-setup-incomplete', needsCardSetup: true });
      }

      const hold = await StripeHold.placeHold({
        customerId: card.customerId || p.qpo_hold_customer_id,
        paymentMethodId: card.paymentMethodId,
        dealId,
        homeownerEmail: p.qpo_homeowner_email || '',
      });

      if (!hold.ok) {
        await hubspotClient.crm.deals.basicApi.update(dealId, {
          properties: Object.assign({
            qpo_slot_start_at: '', qpo_slot_end_at: '', qpo_status: 'scheduling',
            qpo_hold_status: StripeHold.HOLD.FAILED,
          }, rollbackStage()),
        });
        console.error(`HOLD DECLINED on deal ${dealId}: ${hold.error}`);
        return bad(402,
          'Your card was declined, so the time was not held. ' +
          'Try a different card and choose your time again.',
          { reason: 'hold-declined', needsCardSetup: true, declineCode: hold.declineCode || null });
      }

      holdProps = {
        qpo_hold_payment_intent_id: hold.paymentIntentId,
        qpo_hold_payment_method_id: card.paymentMethodId,
        qpo_hold_customer_id: card.customerId || p.qpo_hold_customer_id || '',
        qpo_hold_status: StripeHold.HOLD.AUTHORIZED,
        qpo_hold_amount: String(hold.amount),
        // Epoch ms, NOT an ISO string. qpo_hold_authorized_at is a HubSpot
        // datetime, and HubSpot rejects the ENTIRE payload on a bad value —
        // no partial write, no field-level error. An ISO string here would
        // have taken the room write down with it. Matches how the sweep
        // writes qpo_discovery_held_at.
        qpo_hold_authorized_at: Date.now(),
        // When this authorization dies, as Stripe reported it. The sweep
        // re-authorizes a day before this if the slot is still ahead —
        // on Visa that can be under five days, well inside the booking
        // band. Epoch ms like the line above; '' clears a stale value
        // from a previous hold if Stripe returned none.
        qpo_hold_capture_before: hold.captureBefore || '',
        // Cleared so a stale timestamp from a previous cycle cannot make
        // a live hold look already settled.
        qpo_hold_resolved_at: '',
      };
      console.log(`HOLD placed on deal ${dealId}: ${hold.paymentIntentId} ($${hold.amount / 100})`);
    }

    // ── Video room ──────────────────────────────────────────
    // AFTER collision resolution, never before. The loser of a race
    // must not be left holding a provisioned room for a booking they
    // don't have — the same ordering rule that governs the $199
    // authorization above.
    //
    // A reschedule MOVES the existing room's window rather than
    // creating a new one, so a join link already sitting in an inbox
    // keeps working instead of pointing at a dead room.
    let roomName = p.qpo_room_name || null;
    let roomUrl = p.qpo_room_url || null;
    try {
      if (roomName) {
        await Daily.updateRoomWindow(roomName, match.startAt, match.endAt);
      } else {
        const room = await Daily.createRoom(match.startAt, match.endAt);
        roomName = room.name;
        roomUrl = room.url;
      }
      // The architect's link is STORED rather than computed on read.
      // Computing it in OS would require daily-api.js to become a
      // sixth mirrored file, and mirrored files are the most reliable
      // way to break this system. One string on the deal removes a
      // whole class of drift. The homeowner's link stays computed —
      // qpo.html already calls this backend, so nothing is mirrored
      // to serve it.
      await hubspotClient.crm.deals.basicApi.update(dealId, {
        properties: Object.assign({
          qpo_room_name: roomName,
          qpo_room_url: roomUrl,
          qpo_architect_room_link: Daily.roomLink(roomName, 'architect'),
        }, holdProps),
      });
      holdProps = {};   // written; don't write twice below
    } catch (e) {
      // A failed room does NOT fail the booking. The slot is claimed,
      // both parties are notified, and the reminder sweep can
      // provision the room later. Losing a confirmed consultation
      // because a third-party API blipped is the worse outcome.
      console.error(`Room provisioning failed for deal ${dealId}:`, e.message, e.body || '');
      roomName = roomName || null;
      // The room write is also what persists the hold. If it threw, the
      // authorization is live at Stripe and unrecorded in HubSpot — an
      // orphan nobody can release or capture. Write it on its own.
      if (Object.keys(holdProps).length) {
        try {
          await hubspotClient.crm.deals.basicApi.update(dealId, { properties: holdProps });
          holdProps = {};
        } catch (e2) {
          console.error(`CRITICAL: hold ${holdProps.qpo_hold_payment_intent_id} placed on ` +
            `deal ${dealId} but NOT recorded in HubSpot:`, e2.message);
        }
      }
    }

    // ── Confirmed ───────────────────────────────────────────
    console.log(
      `Booked: deal ${dealId} → ${architectEmail} @ ${match.startAt} ` +
      `(${match.dateLabel} ${match.timeLabel} ${avail.timeZone})` +
      (hadBooking ? ` [reschedule ${rescheduleCount + 1}/${MAX_RESCHEDULES}]` : '')
    );

    const bookingFacts = {
      dateLabel: match.dateLabel,
      timeLabel: match.timeLabel,
      timeZone: avail.timeZone,
      startAt: match.startAt,
      // endAt feeds the add-to-calendar links in the booked/moved
      // templates. Without it they fall back to start + 60 minutes,
      // which is correct today but silently wrong the day slot length
      // becomes configurable.
      endAt: match.endAt,
    };

    const template = hadBooking ? 'consultation-moved' : 'consultation-booked';

    if (p.qpo_homeowner_email) {
      try {
        await sendNotification(`${template}-homeowner`, p.qpo_homeowner_email, Object.assign({
          firstName: (p.qpo_homeowner_name || 'there').split(' ')[0],
          architectName: avail.architect.name,
          architectFirm: avail.architect.firm,
          qpoDealId: p.qpo_source_deal_id || dealId,
        }, bookingFacts));
      } catch (e) { console.error('Homeowner notification failed:', e.message); }
    }

    // IDENTITY GATE: the architect payload deliberately carries NO
    // homeowner name. Full name and street address are revealed in
    // the consultation itself, not before, and a payload that never
    // holds the name can't leak it through a future template edit.
    try {
      await sendNotification(`${template}-architect`, architectEmail, bookingFacts);
    } catch (e) { console.error('Architect notification failed:', e.message); }

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        rescheduled: hadBooking,
        reschedulesRemaining: MAX_RESCHEDULES - (hadBooking ? rescheduleCount + 1 : rescheduleCount),
        rescheduleFloorHours: RESCHEDULE_FLOOR_HOURS,
        booking: {
          startAt: match.startAt,
          endAt: match.endAt,
          dateLabel: match.dateLabel,
          timeLabel: match.timeLabel,
          timeZone: avail.timeZone,
        },
        architect: avail.architect,
      }),
    };
  } catch (err) {
    // Log the real thing, show the homeowner a sentence. HubSpot's
    // validation errors arrive as a wall of JSON with correlation IDs
    // and rate-limit headers attached, and qpo.html renders whatever
    // lands in `error` straight into the card.
    console.error('book-slot error:', err && err.message, err && err.body);
    const known = err && err.statusCode && err.statusCode < 500;
    return bad(
      known ? err.statusCode : 500,
      known ? err.message : "We couldn't complete your booking. Please try again."
    );
  }
};

// ── Stage props ─────────────────────────────────────────────
// Mirrors update-qpo.js's buildStageProps, minus the milestone
// stamping — this file only ever moves between two stages, and
// importing the OS version would drag its whole action map into a
// homeowner endpoint.
//
// Writes ONLY qpo_workflow_stage and qpo_stage_expires_at. There is
// no qpo_stage_entered_at property in portal 242039746 and nothing
// reads one; including it made HubSpot reject the entire patch with
// PROPERTY_DOESNT_EXIST, so the booking silently failed to save.
function buildStageProps(stage, timeZone) {
  const cfg = StageConfig.getStageConfig(stage);
  const props = { qpo_workflow_stage: stage };
  if (cfg && cfg.clockHours) {
    props.qpo_stage_expires_at = StageConfig
      .addBusinessHours(new Date(), cfg.clockHours, timeZone).getTime();
  } else {
    // scheduled-discovery has no clock. Clear any inherited expiry
    // or the sweep will archive a perfectly good booking.
    props.qpo_stage_expires_at = '';
  }
  return props;
}