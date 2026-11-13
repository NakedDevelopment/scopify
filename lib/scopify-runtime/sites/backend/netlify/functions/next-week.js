// next-week.js
//
// The homeowner's "None of these work for me" once every time in the
// current week is on screen (14 Oct 2026).
//
// Before this, that click led to "Not right now", which closes the
// consultation for good. A homeowner who has just asked for more times
// and still can't make any of them has not decided against meeting;
// they have a calendar problem. Closing on them was the wrong answer.
//
// ── WHAT IT DOES ────────────────────────────────────────────────
// Moves the clone one scheduling week forward, at most twice:
//
//   week 1   the band get-slots has always offered (5 business days
//            from the day after acceptance), standing days first,
//            overflow on request
//   offset 1 "Next week's times" — the next 5 business days, all days
//   offset 2 "Last chance" — the 5 after that, all days
//
// Each step writes:
//   • qpo_sched_week_offset   the week get-slots and book-slot generate
//   • qpo_stage_expires_at    the new deadline: the last moment a slot in
//                             that week can still be booked (its start
//                             minus the 24h buffer). The existing hourly
//                             sweep wipes the deal when it passes, exactly
//                             as it wipes an expired first week — so a
//                             request can sit in an architect's inbox for
//                             three weeks at most, never longer.
//   • qpo_scheduling_reminder_sent_at cleared, so the sweep's T-12 nudge
//     fires once more against the new deadline
//   • qpo_scheduling_halfway_sent_at stamped, so the halfway nudge (which
//     speaks of an 18-hour window) does not fire inside a week-long one
//
// After the last-chance week there is nothing further: the page offers
// to end the request so the homeowner can send to another architect.
//
// ── WHAT IT REFUSES ─────────────────────────────────────────────
//   • A booked, closed, wiped, archived or declined consultation.
//   • A deal whose current deadline has already passed — the sweep owns
//     that ending and this must not resurrect it in the minutes before
//     the hourly pass gets there.
//   • Going past MAX_WEEK_OFFSET.
//
// ── GOING BACK (15 Oct 2026) ────────────────────────────────────
// direction: 'back' moves one week the other way — a homeowner on the
// last-chance week may find the previous week works after all. The
// deadline is recomputed for that week the same way (its last open
// slot minus 24h) and is allowed to shorten: going back is a choice to
// book sooner. Never below an hour from now. The forward cap still
// holds, so going back and forth cannot stretch a request past three
// weeks. Refused when the previous week has no bookable time left.
//
// `from` is the week the page was showing. If the deal is already past
// it (a double tap, or a second tab), the call succeeds without moving
// again, so one click can never skip a week.
//
// Auth model matches book-slot.js and not-right-now.js: the dealId is
// the capability. Writes nothing to Stripe, sends no email.

const hubspot = require('../../../../hubspot.cjs');
const StageConfig = require('./stage-config');
const { computeSlots, weekBand, cleanWeekOffset, MAX_WEEK_OFFSET, BOOKING_CUTOFF_HOURS } = require('./get-slots');

const HOUR = 60 * 60 * 1000;

function toMs(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) { const n = Number(s); return Number.isFinite(n) ? n : null; }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const bad = (code, error, extra) => ({
    statusCode: code,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: false, error }, extra || {})),
  });
  const ok = (body) => ({
    statusCode: 200,
    headers: corsHeaders,
    body: JSON.stringify(Object.assign({ success: true }, body)),
  });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: '' };
  if (event.httpMethod !== 'POST') return bad(405, 'POST only');

  try {
    const { dealId, from, direction } = JSON.parse(event.body || '{}');
    const back = direction === 'back';
    if (!dealId || !/^\d+$/.test(String(dealId))) return bad(400, 'dealId required');

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let deal;
    try {
      deal = await hubspotClient.crm.deals.basicApi.getById(String(dealId), [
        'qpo_status', 'qpo_archived', 'qpo_workflow_stage',
        'qpo_slot_start_at', 'qpo_trashed_by_architect',
        'qpo_scheduling_expired_at', 'qpo_sched_not_now_at',
        'qpo_second_chance', 'qpo_second_chance_declined',
        'qpo_matched_architect', 'qpo_homeowner_zip', 'qpo_accepted_at', 'qpo_sched_anchor_at',
        'qpo_stage_expires_at', 'qpo_sched_week_offset',
      ]);
    } catch (e) {
      return bad(404, 'Consultation not found.');
    }
    const p = deal.properties || {};
    const current = cleanWeekOffset(p.qpo_sched_week_offset);

    // Already moved past the week the page showed — answer as if this
    // call did it.
    const fromWeek = Number.isFinite(parseInt(from, 10)) ? parseInt(from, 10) : null;
    if (fromWeek !== null && (back ? current < fromWeek : current > fromWeek)) {
      return ok({ weekOffset: current, alreadyMoved: true });
    }

    if (p.qpo_sched_not_now_at) {
      return bad(409, 'You closed this consultation, so it can no longer be scheduled.', { reason: 'closed' });
    }
    if (p.qpo_slot_start_at) {
      return bad(409, 'This consultation is already booked.', { reason: 'booked' });
    }
    if (p.qpo_archived === 'true' || p.qpo_status !== 'scheduling'
        || p.qpo_trashed_by_architect === 'true' || p.qpo_scheduling_expired_at) {
      return bad(409, 'This consultation is no longer open for scheduling.', { reason: 'not-open' });
    }
    if (p.qpo_second_chance === 'true' && p.qpo_second_chance_declined === 'true') {
      return bad(409, 'This architect is not available for another consultation on this project.',
        { reason: 'second-chance-declined' });
    }

    const now = Date.now();
    const currentExpiry = toMs(p.qpo_stage_expires_at);
    if (currentExpiry !== null && now > currentExpiry) {
      return bad(409, 'Your scheduling window for this architect has closed.', { reason: 'window-closed' });
    }

    if (back && current <= 0) {
      return bad(409, 'There is no earlier week to go back to.', { reason: 'first-week', weekOffset: current });
    }
    if (!back && current >= MAX_WEEK_OFFSET) {
      return bad(409, 'That was the last week of times this architect can offer for this request.',
        { reason: 'last-week', weekOffset: current });
    }

    const architectEmail = (p.qpo_matched_architect || '').toLowerCase().trim();
    const zip = (p.qpo_homeowner_zip || '').trim();
    // Same anchor get-slots uses: a reopened deal counts from its reopen.
    const acceptedMs = toMs(p.qpo_sched_anchor_at || p.qpo_accepted_at);
    if (!architectEmail || !/^\d{5}$/.test(zip) || acceptedMs === null) {
      return bad(500, 'This consultation is missing scheduling data.');
    }
    const acceptedAt = new Date(acceptedMs);
    const tz = StageConfig.timeZoneForZip(zip);
    const next = back ? current - 1 : current + 1;

    // ── The new deadline ──────────────────────────────────────
    // The last moment anything in the new week can still be booked:
    // its latest open slot minus the 24h buffer. With no open slot (the
    // architect is full that week) the end of the week minus the buffer,
    // so the page still shows the week and the last-chance step.
    // Never earlier than the deadline already running, never inside the
    // next hour — moving forward must not shorten anyone's window.
    const avail = await computeSlots(hubspotClient, {
      architectEmail, zip, acceptedAt,
      requestOverflow: true,
      ignoreDealId: String(dealId),
      weekOffset: next,
    });
    const band = weekBand(acceptedAt, tz, next);
    const lastSlotMs = avail.slots.length
      ? Math.max(...avail.slots.map(s => new Date(s.startAt).getTime()))
      : null;
    if (back && lastSlotMs === null) {
      return bad(409, 'There are no times left in the previous week.', { reason: 'prev-week-empty', weekOffset: current });
    }
    let deadline = (lastSlotMs !== null ? lastSlotMs : band.endInstant.getTime())
      - BOOKING_CUTOFF_HOURS * HOUR;
    deadline = back
      ? Math.max(deadline, now + HOUR)
      : Math.max(deadline, currentExpiry || 0, now + HOUR);

    await hubspotClient.crm.deals.basicApi.update(String(dealId), {
      properties: {
        qpo_sched_week_offset: String(next),
        qpo_stage_expires_at: deadline,
        qpo_workflow_stage: 'scheduling-discovery',
        qpo_scheduling_reminder_sent_at: '',
        qpo_scheduling_halfway_sent_at: new Date(now).toISOString(),
      },
    });

    console.log(`next-week: deal ${dealId} ${back ? 'BACK ' : ''}→ week offset ${next} (week of ${band.label}), ` +
      `${avail.slots.length} slot(s), book by ${new Date(deadline).toISOString()}`);

    return ok({
      weekOffset: next,
      weekLabel: band.label,
      bookBy: new Date(deadline).toISOString(),
      lastChance: next >= MAX_WEEK_OFFSET,
    });

  } catch (err) {
    console.error('next-week error:', err && err.message, err && err.body);
    return bad(500, 'Something went wrong. Please try again.');
  }
};
