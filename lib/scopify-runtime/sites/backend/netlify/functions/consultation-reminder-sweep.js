// ══════════════════════════════════════════════════════════════
// CONSULTATION-REMINDER-SWEEP.JS — every 5 minutes
// ══════════════════════════════════════════════════════════════
// Three jobs the Daily webhook structurally cannot do.
//
// 1. T-24h reminder to the HOMEOWNER. This was timed against an
//    18-hour reschedule floor, so T-24 left six hours in which a
//    change was still free. The floor is 24 as of 22 Aug 2026, so
//    the reminder moved with it, to T-36, so twelve usable hours
//    remain in which a change is still free.
//
// 2. T-15m join links to BOTH parties. The room opens at T-15 and
//    the QPO page's pill flips on its own, but only for someone
//    sitting on that page. This is for everyone else.
//
// 3. T+10 no-show adjudication. A no-show is the ABSENCE of a join
//    event, and no webhook can deliver an absence. Webhooks observe
//    presence; cron observes its lack.
//
// Plus a backstop: if meeting.ended never arrives — Daily drops it,
// the circuit breaker was open, the room expired unattended — a
// consultation both parties joined would otherwise sit forever with
// no draft clock. Past the scheduled end we close it out from the
// scheduled end.
//
// ── Why every 5 minutes ─────────────────────────────────────
// T-15 can't be hit by an hourly cron. The cost is that each pass
// must be idempotent: qpo_reminder_24h_sent_at and
// qpo_reminder_15m_sent_at are the guards, and without them this
// mails the same homeowner twelve times an hour.
// ══════════════════════════════════════════════════════════════

const hubspot = require('../../../../hubspot.cjs');
const StageConfig = require('./stage-config');
const StripeHold = require('./stripe-hold');
const Daily = require('./daily-api');
const { sendNotification } = require('./send-notification');
// $199 architect no-show fee and $149 homeowner no-show credit, recorded
// in Stripe the moment the verdict lands (29 Sep 2026).
const Billing = require('./architect-billing');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

// Must equal RESCHEDULE_FLOOR_HOURS in book-slot.js. Raised 18 → 24 on
// 22 Aug 2026 to match the locked policy and Terms &sect;6.
const RESCHEDULE_FLOOR_HOURS = 24;

// 24 → 36 on 22 Aug 2026. The name is kept, along with
// qpo_reminder_24h_sent_at, because renaming the guard property would
// re-send this email to every consultation currently booked.
//
// WHY 36 AND NOT 24: this email is the last point at which a homeowner
// can still move their time for free. With the floor at 24, a reminder
// at T-24 arrives exactly as that window shuts — it could only ever
// report the loss. At T-36 there are twelve usable hours left, which
// is the difference between a reminder and a notice. Once the $199
// hold ships this is also the last chance to avoid a capture, so it
// has to land while acting on it is still possible.
const REMIND_24H_AT = 36 * HOUR;   // before the slot
const REMIND_15M_AT = 15 * MIN;    // before the slot — matches room open
const ADJUDICATE_AT = 10 * MIN;    // after the slot start

// Device trouble parks a hold rather than judging it. This is how long it
// parks before the money is released anyway. A wrong release costs $199; a
// wrong capture costs a chargeback, a refund, and a homeowner who tells
// people Scopify charged them for a call it could not connect. 48 hours is
// enough to look at it by hand and short enough that the authorization has
// not yet expired underneath the decision.
const DEVICE_TROUBLE_RELEASE_AT = 48 * HOUR;
const CLOSEOUT_GRACE = 15 * MIN;   // after the slot end, for the backstop

// Hold upkeep (21 Sep 2026). A hold is re-authorized this long before
// Stripe's capture_before, if the slot is still ahead. A day leaves room
// for a sweep outage and for a decline to be noticed while the homeowner
// can still do something about it. A fresh authorization is good for at
// least 4 days 18 hours (Visa's shortest window), so one re-authorization
// always carries a hold past a slot booked at the far end of the band.
// 72h, raised from 24h on 22 Sep 2026. The lead is how early a hold is
// replaced before its authorization would expire — and a DECLINE here is
// the homeowner's warning that their card is dead. At 24h a decline left
// barely a day, one email, and a locked door. Nothing stops Stripe from
// replacing a hold early, so the only cost of the longer lead is holds
// replaced slightly sooner than strictly necessary.
const REAUTH_LEAD = 72 * HOUR;
// A hold must still be alive this long after the slot starts — the
// T+10 adjudication, plus slack for a late sweep pass.
const HOLD_NEEDED_UNTIL = ADJUDICATE_AT + HOUR;

// Of the $199 captured from a homeowner no-show, this much goes back to
// the architect as a credit on their next arrears invoice; Scopify keeps
// the rest for running the process. Locked 22 Sep 2026.
const COURTESY_CREDIT = 149;

// A booking whose hold DECLINED and was never repaired is released this
// long before the slot, rather than letting the architect sit waiting
// for someone get-room.js will refuse at the door. Two hours: late
// enough that the homeowner has had every chance to fix the card, early
// enough that nobody clears their desk for it.
const DEAD_CARD_RELEASE_AT = 2 * HOUR;

// A failed hold is CHASED, not announced once. The decline email goes out
// the moment it happens (hold upkeep, below); these two are the follow-ups
// — a day out, and four hours out, which is the last point at which
// fixing the card still saves the booking from the 2-hour release.
const CARD_CHASE_24H = 24 * HOUR;
const CARD_CHASE_4H = 4 * HOUR;

// Civil-date walkers. Plain {y,m,d} arithmetic with no Date involved,
// because a UTC Date shifts the calendar day underneath a west-coast
// homeowner and the whole point here is the homeowner's local calendar.
function civilDayBefore({ y, m, d }) {
  if (d > 1) return { y, m, d: d - 1 };
  if (m > 1) return { y, m: m - 1, d: new Date(Date.UTC(y, m - 1, 0)).getUTCDate() };
  return { y: y - 1, m: 12, d: 31 };
}
function isWeekendCivil({ y, m, d }) {
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

const toMs = (v) => {
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  const p = Date.parse(v);
  return Number.isFinite(p) ? p : null;
};

// ── Reopen scheduling after a no-show ──────────────────────────
// Everything that belongs to ONE consultation is cleared, so the next
// booking is judged on its own facts. Before 22 Sep 2026 the architect
// no-show path cleared the slot but kept the verdict and the join
// stamps — and adjudication only judges a blank verdict, so a rebooked
// consultation would never have been judged, and its hold never
// released or captured. The verdict survives in HubSpot's property
// history because it is written in the pass BEFORE this one clears it.
function reopenScheduling(d, tz, now) {
  const hours = StageConfig.clockHoursForStage('scheduling-discovery', {
    onsiteRequired: d.qpo_onsite_required,
  });
  return {
    qpo_workflow_stage: 'scheduling-discovery',
    qpo_stage_expires_at: hours
      ? StageConfig.addBusinessHours(new Date(now), hours, tz).getTime()
      : '',
    qpo_status: 'scheduling',
    qpo_slot_start_at: '',
    qpo_slot_end_at: '',
    qpo_reschedule_count: '0',
    qpo_consult_outcome: '',
    qpo_homeowner_joined_at: '',
    qpo_architect_joined_at: '',
    qpo_homeowner_arrived_at: '',
    qpo_architect_arrived_at: '',
    qpo_reminder_24h_sent_at: '',
    qpo_reminder_15m_sent_at: '',
    // stage-expiry-sweep's halfway nudge and closing reminder are
    // per-window; the new window gets its own.
    qpo_scheduling_halfway_sent_at: '',
    qpo_scheduling_reminder_sent_at: '',
    qpo_card_chase_24h_sent_at: '',
    qpo_card_chase_4h_sent_at: '',
    // Scheduling weeks (15 Oct 2026). The reopened booking gets its own
    // five-day band counted from now, starting again at week one.
    // get-slots, book-slot and next-week anchor on qpo_sched_anchor_at
    // when it is set; without this, the band still hung off the original
    // acceptance and had usually closed by the time a no-show was judged,
    // so the "second chance" opened onto no times at all.
    qpo_sched_anchor_at: now,
    qpo_sched_week_offset: '',
  };
}

function fmtIn(ms, tz) {
  return {
    dateLabel: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(ms)),
    timeLabel: new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(ms)),
  };
}

exports.handler = async () => {
  const started = Date.now();
  const now = Date.now();
  const stats = { scanned: 0, sent24h: 0, sent15m: 0, adjudicated: 0, closedOut: 0, provisioned: 0, noRoom: 0, deviceTrouble: 0, errors: 0,
    onsiteScanned: 0, onsite2d: 0, onsiteEve: 0, onsite90m: 0,
    holdsChecked: 0, holdsReauthorized: 0, holdsReauthFailed: 0, holdsReleased: 0,
    deadCardReleased: 0, cardChases: 0 };

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // Bound the scan by slot time. Everything this sweep does happens
    // between 30 hours before a slot and 3 hours after it, so there's
    // no reason to page through the whole pipeline every 5 minutes.
    const from = now - 3 * HOUR;
    const to = now + 30 * HOUR;

    const res = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{
        filters: [
          // GTE + LTE rather than BETWEEN. The HubSpot Node SDK drops
          // `highValue` when it serialises the filter, so BETWEEN reaches
          // the API with no upper bound and the whole search 400s:
          //   "operator BETWEEN requires a highValue"
          // That threw before the loop, so every pass returned 500 having
          // touched nothing — no reminders, no join links, no adjudication,
          // silently, since this function was written. Two filters in one
          // filterGroup are ANDed, which is the same query without the
          // serialisation hazard.
          { propertyName: 'qpo_slot_start_at', operator: 'GTE', value: String(from) },
          { propertyName: 'qpo_slot_start_at', operator: 'LTE', value: String(to) },
        ],
      }],
      properties: [
        'qpo_slot_start_at', 'qpo_slot_end_at', 'qpo_room_name', 'qpo_architect_room_link',
        'qpo_homeowner_name', 'qpo_homeowner_email', 'qpo_homeowner_zip',
        'qpo_matched_architect', 'qpo_source_deal_id', 'qpo_archived', 'qpo_status',
        'qpo_consult_outcome', 'qpo_homeowner_joined_at', 'qpo_architect_joined_at',
        // Hold state. Enumerated because HubSpot returns only what is
        // asked for — an omitted qpo_hold_status reads as undefined, which
        // looks exactly like "no hold" and would silently skip the money.
        'qpo_hold_status', 'qpo_hold_payment_intent_id',
        'qpo_hold_customer_id', 'qpo_hold_payment_method_id',
        'qpo_hold_resolved_at',
        'qpo_reschedule_count',
        'qpo_homeowner_arrived_at', 'qpo_architect_arrived_at',
        'qpo_discovery_held_at', 'qpo_onsite_required', 'qpo_workflow_stage',
        'qpo_reminder_24h_sent_at', 'qpo_reminder_15m_sent_at', 'qpo_reschedule_count',
        // Set when a homeowner no-show reopens scheduling (22 Sep 2026).
        // Marks the rebooked consultation as free to the architect, and
        // spends the homeowner's one second chance.
        'qpo_second_chance',
        'qpo_card_chase_24h_sent_at', 'qpo_card_chase_4h_sent_at',
      ],
      limit: 100,
    });

    const deals = res.results || [];
    stats.scanned = deals.length;

    // One contact lookup per architect, not per deal.
    const archCache = {};
    async function architectOf(email) {
      if (!email) return { name: '', firm: '' };
      if (archCache[email]) return archCache[email];
      try {
        const c = await hubspotClient.crm.contacts.searchApi.doSearch({
          filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
          properties: ['firstname', 'lastname', 'company'],
          limit: 1,
        });
        const cp = (c.results && c.results[0] && c.results[0].properties) || {};
        archCache[email] = {
          name: [cp.firstname, cp.lastname].filter(Boolean).join(' ') || email,
          firm: cp.company || '',
        };
      } catch (e) {
        archCache[email] = { name: email, firm: '' };
      }
      return archCache[email];
    }

    for (const deal of deals) {
      const d = deal.properties || {};
      const id = deal.id;

      if (d.qpo_archived === 'true') continue;
      if (d.qpo_status === 'declined') continue;
      if (d.qpo_consult_outcome === 'Cancelled') continue;

      const startMs = toMs(d.qpo_slot_start_at);
      if (!startMs) continue;
      const endMs = toMs(d.qpo_slot_end_at) || startMs + HOUR;

      const tz = StageConfig.timeZoneForZip(d.qpo_homeowner_zip);
      const when = fmtIn(startMs, tz);
      const arch = await architectOf((d.qpo_matched_architect || '').toLowerCase().trim());
      const homeownerEmail = d.qpo_homeowner_email || '';
      const firstName = (d.qpo_homeowner_name || 'there').split(' ')[0];
      const props = {};
      // A reopen is written SEPARATELY, after props. The verdict must land
      // first so HubSpot's property history records it; the reopen then
      // clears it for the next consultation. Writing both in one payload
      // would lose the verdict entirely.
      let reopen = null;
      let holdCharged = false;
      // Set only when the $149 credit / $199 fee was actually recorded, so
      // an email never promises money that isn't on the statement.
      let creditApplies = false;
      let feeApplies = false;

      const common = {
        dateLabel: when.dateLabel,
        timeLabel: when.timeLabel,
        timeZone: tz,
        architectName: arch.name,
        architectFirm: arch.firm,
        qpoDealId: d.qpo_source_deal_id || id,
      };

      try {
        // ── 0. Room backstop ────────────────────────────────
        // book-slot.js provisions the room, but it deliberately does not
        // fail a booking when Daily is down — the slot is held either
        // way. Nothing else ever retried, so a booking that lost its
        // room stayed roomless: no join links at T-15, no door for
        // either party, and a no-show verdict at T+10 against two people
        // who did nothing wrong.
        //
        // Runs across the whole scan window, so it retries every five
        // minutes from 30 hours out and heals the moment Daily recovers.
        // nbf/exp derive from the slot, so a room built early is still
        // correct.
        let roomName = d.qpo_room_name || '';
        if (!roomName && now < endMs) {
          try {
            const room = await Daily.createRoom(new Date(startMs), new Date(endMs));
            roomName = room.name;
            props.qpo_room_name = room.name;
            props.qpo_room_url = room.url;
            props.qpo_architect_room_link = Daily.roomLink(room.name, 'architect');
            stats.provisioned++;
            console.log(`Late room provisioning for deal ${id} — booking left none`);
          } catch (e) {
            console.error(`Late room provisioning FAILED for deal ${id}:`, e && e.message);
          }
        }

        // ── 0c. Chasing a card that declined ────────────────
        // Two follow-ups on their own guards, so a homeowner who misses
        // the first email gets another at a different hour of a
        // different day. Runs before the ordinary reminders because a
        // dead hold changes what those reminders should say.
        const holdFailed = d.qpo_hold_status === StripeHold.HOLD.FAILED;
        if (holdFailed && homeownerEmail && now < startMs - DEAD_CARD_RELEASE_AT) {
          const chase = (!d.qpo_card_chase_24h_sent_at && now >= startMs - CARD_CHASE_24H && now < startMs - CARD_CHASE_4H)
            ? { prop: 'qpo_card_chase_24h_sent_at', hoursLeft: 24 }
            : (!d.qpo_card_chase_4h_sent_at && now >= startMs - CARD_CHASE_4H)
              ? { prop: 'qpo_card_chase_4h_sent_at', hoursLeft: 4 }
              : null;
          if (chase) {
            await sendNotification('hold-card-chase-homeowner', homeownerEmail,
              Object.assign({ firstName, hoursLeft: chase.hoursLeft }, common));
            props[chase.prop] = now;
            stats.cardChases++;
            console.log(`Deal ${id}: card chase at T-${chase.hoursLeft}h`);
          }
        }

        // ── 1. T-24h, homeowner only ────────────────────────
        // Skipped entirely if the booking was made inside 24 hours —
        // firing "your consultation is tomorrow" ten minutes after
        // they booked it reads as a system that isn't paying attention.
        if (!d.qpo_reminder_24h_sent_at
            && now >= startMs - REMIND_24H_AT
            && now < startMs - REMIND_15M_AT
            && homeownerEmail) {
          await sendNotification('consultation-reminder-24h', homeownerEmail, Object.assign({
            firstName,
            // A reminder that says "see you tomorrow" to someone whose
            // card died is the cruellest email this system could send.
            // The template swaps its whole body on this flag.
            holdFailed,
            // Reads the floor from one place so this and book-slot.js
            // cannot disagree about whether the email should offer a
            // change the endpoint will refuse.
            canStillChange: (startMs - now) > RESCHEDULE_FLOOR_HOURS * HOUR,
          }, common));
          props.qpo_reminder_24h_sent_at = now;
          stats.sent24h++;
        }

        // ── 2. T-15m, both parties, with join links ─────────
        if (!d.qpo_reminder_15m_sent_at
            && now >= startMs - REMIND_15M_AT
            && now < endMs
            && roomName) {
          const homeownerLink = Daily.roomLink(roomName, 'homeowner');
          const architectLink = props.qpo_architect_room_link || d.qpo_architect_room_link || Daily.roomLink(roomName, 'architect');

          if (homeownerEmail) {
            // Same rule at the door: no join link to a room that will
            // refuse them. The template sends them to the card instead.
            await sendNotification('consultation-joinable-homeowner', homeownerEmail,
              Object.assign({ firstName, joinUrl: homeownerLink, holdFailed }, common));
          }
          if (d.qpo_matched_architect) {
            // IDENTITY GATE: no homeowner name in the architect payload.
            await sendNotification('consultation-joinable-architect', d.qpo_matched_architect, {
              dateLabel: when.dateLabel, timeLabel: when.timeLabel,
              timeZone: tz, joinUrl: architectLink,
            });
          }
          props.qpo_reminder_15m_sent_at = now;
          stats.sent15m++;
        }

        // ── 3. T+10 adjudication ────────────────────────────
        // Only when the outcome is still blank. 'Both Attended' is
        // written by the join webhook and must never be overwritten
        // by a cron that ran while the call was in progress.
        // ── No room, no verdict ─────────────────────────────
        // A no-show is a CHOICE not to attend. With no room there was no
        // door to walk through, so absence proves nothing and any
        // outcome written here would be a fabrication — including the
        // one that keeps someone's money. Leave it blank, say so
        // loudly, and let a human resolve it. The adjudication below is
        // gated on roomName for exactly this reason.
        // ── 0b. The card was never fixed ────────────────────
        // qpo_hold_status 'failed' means the day-before re-authorization
        // declined; the homeowner was emailed and get-room.js has been
        // refusing them since. If they never updated the card, the hour
        // is released BEFORE the architect clears their desk for it.
        //
        // Recorded as 'Homeowner No-Show' deliberately: that is the
        // verdict the second-chance logic keys on, so the outline
        // reopens for 36 business hours with one more booking against
        // the same architect — which will require a working card,
        // because book-slot.js places a fresh hold. Writing the verdict
        // here also stops adjudication from running at T+10, so nothing
        // tries to charge a card that is already known to be dead.
        //
        // No courtesy credit: nothing was captured, and two hours is
        // enough notice for the architect to use the time.
        if (!d.qpo_consult_outcome
            && d.qpo_hold_status === StripeHold.HOLD.FAILED
            && now >= startMs - DEAD_CARD_RELEASE_AT
            && now < startMs + ADJUDICATE_AT) {
          props.qpo_consult_outcome = 'Homeowner No-Show';
          reopen = Object.assign(reopenScheduling(d, tz, now), { qpo_second_chance: 'true' });
          const until = reopen.qpo_stage_expires_at ? fmtIn(reopen.qpo_stage_expires_at, tz) : null;
          const untilLabel = until ? `${until.dateLabel} at ${until.timeLabel}` : null;
          stats.deadCardReleased++;

          if (homeownerEmail) {
            await sendNotification('hold-never-fixed-homeowner', homeownerEmail,
              Object.assign({ firstName, secondChanceUntil: untilLabel }, common));
          }
          if (d.qpo_matched_architect) {
            await sendNotification('hold-never-fixed-architect', d.qpo_matched_architect, {
              dateLabel: when.dateLabel, timeLabel: when.timeLabel, timeZone: tz,
            });
          }

          console.log(`Deal ${id}: hold never repaired — consultation released 2h out, second chance until ${untilLabel}`);
          if (Object.keys(props).length) {
            await hubspotClient.crm.deals.basicApi.update(id, { properties: props });
          }
          await hubspotClient.crm.deals.basicApi.update(id, { properties: reopen });
          continue;
        }

        if (!d.qpo_consult_outcome && now >= startMs + ADJUDICATE_AT && !roomName) {
          console.error(
            `ADJUDICATION SKIPPED for deal ${id}: slot passed with no room ever provisioned. ` +
            `Neither party could have joined. Outcome left blank — RESOLVE BY HAND.`
          );
          stats.noRoom++;
        }

        if (!d.qpo_consult_outcome && now >= startMs + ADJUDICATE_AT && roomName) {
          // ── Re-read before judging ──────────────────────────
          // The deals above came from SEARCH, whose index lags by
          // minutes. A join or an arrival that landed since that
          // query is invisible here, and this is the one place in
          // the sweep where acting on a stale copy convicts
          // somebody. getById is read-after-write consistent.
          let fresh = null;
          try {
            const re = await hubspotClient.crm.deals.basicApi.getById(id, [
              'qpo_consult_outcome',
              'qpo_homeowner_joined_at', 'qpo_architect_joined_at',
              'qpo_homeowner_arrived_at', 'qpo_architect_arrived_at',
            ]);
            fresh = re.properties || null;
          } catch (e) {
            console.error(`Adjudication re-read FAILED for deal ${id} — no verdict written:`, e && e.message);
          }

          const homeownerIn = !!(fresh && fresh.qpo_homeowner_joined_at);
          const architectIn = !!(fresh && fresh.qpo_architect_joined_at);
          const homeownerHere = homeownerIn || !!(fresh && fresh.qpo_homeowner_arrived_at);
          const architectHere = architectIn || !!(fresh && fresh.qpo_architect_arrived_at);

          // ── Arrived but never got through ───────────────────
          // Opening the room is an earnest attempt: they found the
          // link, the key checked out, they were inside the window,
          // and the next thing they saw was the prejoin screen.
          // Failing to get past their own camera or microphone is a
          // device failure, not a decision to skip. qpo_consult_outcome
          // has no value for that and one must not be invented here.
          const deviceTrouble =
            (homeownerHere && !homeownerIn) || (architectHere && !architectIn);

          if (fresh && fresh.qpo_consult_outcome) {
            // Landed between the search and now. Whatever wrote it
            // had fresher facts than this pass does.
          } else if (!fresh || deviceTrouble) {
            if (deviceTrouble) {
              console.error(
                `ADJUDICATION SKIPPED for deal ${id}: someone opened the room and never got in ` +
                `(homeowner arrived=${homeownerHere} joined=${homeownerIn}, ` +
                `architect arrived=${architectHere} joined=${architectIn}). ` +
                `Reads as device trouble, not a no-show — RESOLVE BY HAND.`
              );
              stats.deviceTrouble++;

              // Parked, not judged — but the hold cannot sit forever.
              // Past the window it is released and the case logged. The
              // authorization would lapse on its own within days anyway;
              // doing it deliberately means HubSpot records what happened
              // instead of the money quietly evaporating.
              if (d.qpo_hold_status === StripeHold.HOLD.AUTHORIZED
                  && d.qpo_hold_payment_intent_id
                  && now >= startMs + DEVICE_TROUBLE_RELEASE_AT) {
                const rel = await StripeHold.releaseHold({
                  paymentIntentId: d.qpo_hold_payment_intent_id, dealId: id,
                });
                props.qpo_hold_status = rel.status;
                props.qpo_hold_resolved_at = Date.now();   // epoch ms — HubSpot datetime
                console.error(
                  `DEVICE TROUBLE on deal ${id}: unresolved after ${DEVICE_TROUBLE_RELEASE_AT / HOUR}h ` +
                  `— hold RELEASED. Outcome still blank, still needs a human.`
                );
              }
            }
          } else {
            let outcome = null;
            if (homeownerIn && architectIn) outcome = 'Both Attended';
            else if (homeownerIn) outcome = 'Architect No-Show';
            else if (architectIn) outcome = 'Homeowner No-Show';
            else outcome = 'Neither Attended';

            props.qpo_consult_outcome = outcome;
            stats.adjudicated++;

            // ── The money ───────────────────────────────────
            // Runs BEFORE the emails, so a homeowner is never told the
            // hold was released by a pass that then failed to release it.
            //
            //   Both Attended      release  — they turned up
            //   Homeowner No-Show  CAPTURE  + a silent credit to the
            //                      architect, who cleared an hour and is
            //                      billed $399 for it regardless
            //   Architect No-Show  release  + the homeowner rebooks
            //   Neither Attended   CAPTURE  — locked 22 Aug. Neither party
            //                      knows the other also failed to appear,
            //                      and the hold is a promise to yourself
            //                      to honour a commitment, not a wager on
            //                      the other side showing up
            //
            // A LAPSED hold is one whose re-authorization declined before
            // the slot (hold upkeep, below): status 'failed', never
            // resolved, card still on file. There is nothing to capture,
            // but the terms still apply — a no-show is charged to the
            // saved card directly, and anything else simply closes it.
            const holdLive = d.qpo_hold_status === StripeHold.HOLD.AUTHORIZED
              && !!d.qpo_hold_payment_intent_id;
            const holdLapsed = d.qpo_hold_status === StripeHold.HOLD.FAILED
              && !d.qpo_hold_resolved_at
              && !!d.qpo_hold_customer_id && !!d.qpo_hold_payment_method_id;

            if (holdLive || holdLapsed) {
              const takeIt = (outcome === 'Homeowner No-Show' || outcome === 'Neither Attended');
              const card = {
                customerId: d.qpo_hold_customer_id,
                paymentMethodId: d.qpo_hold_payment_method_id,
                dealId: id,
              };
              let money;
              if (takeIt) {
                money = holdLive
                  ? await StripeHold.captureHold(Object.assign({ paymentIntentId: d.qpo_hold_payment_intent_id }, card))
                  : await StripeHold.chargeSavedCard(card);
              } else {
                money = holdLive
                  ? await StripeHold.releaseHold({ paymentIntentId: d.qpo_hold_payment_intent_id, dealId: id })
                  : { ok: true, status: StripeHold.HOLD.RELEASED, note: 'no live authorization to release' };
              }

              props.qpo_hold_status = money.status;
              props.qpo_hold_resolved_at = Date.now();   // epoch ms — HubSpot datetime
              // Only a charge that went through may be SAID to have gone
              // through. The no-show email reads this.
              holdCharged = takeIt && !!money.ok;

              if (!money.ok) {
                // Recorded, never retried blind. A capture that failed
                // after the authorization expired AND the saved card
                // refused is money that needs a human and an email, not
                // a loop that hammers a declining card every 5 minutes.
                console.error(
                  `HOLD ${takeIt ? 'CAPTURE' : 'RELEASE'} FAILED on deal ${id} ` +
                  `(${outcome}): ${money.error}. Status -> ${money.status}.`
                );
              } else {
                console.log(`HOLD ${money.status} on deal ${id} (${outcome})`);
              }

              // The architect's compensation for an hour they cleared and
              // showed up for. Recorded in Stripe the moment the capture
              // succeeds (29 Sep 2026) and named in the architect's email.
              // Failure here must not disturb a verdict that is already
              // correct.
              // ── The architect's courtesy credit ─────────────
              // 22 Sep 2026, replacing both the free rebooked
              // consultation and the 50%-off-a-future-consultation
              // credit. Those taxed an UNRELATED homeowner's deal for
              // what this homeowner did. This is self-funded instead:
              // of the $199 captured, $149 goes back to the architect as
              // a credit on their next arrears invoice and Scopify keeps
              // $50 for running the process. Nobody else is involved.
              //
              // Only when money was actually taken — no capture, no
              // credit — and only when the architect was the one left
              // waiting. 'Neither Attended' captures the hold but earns
              // no credit: they didn't show either.
              if (outcome === 'Homeowner No-Show' && holdCharged && d.qpo_matched_architect) {
                try {
                  // A -$149 line on the architect's next Scopify statement
                  // (architect-billing.js). Standard and Special only: Free
                  // Consults earns no credit, and nothing is recorded while
                  // ARCHITECT_BILLING_EPOCH is unset.
                  const credit = await Billing.recordHomeownerNoShowCredit(d.qpo_matched_architect, id, startMs);
                  creditApplies = !!credit.recorded;
                } catch (e) {
                  console.error(`Courtesy credit failed for ${d.qpo_matched_architect}:`, e && e.message);
                }
              }
            }

            // ── Architect No-Show reopens scheduling ────────
            // Locked 22 Aug: automatic, not homeowner-initiated. Someone
            // who was stood up should not have to take the next action.
            //
            // qpo_reschedule_count is RESET, not incremented. The
            // homeowner did not reschedule anything — book-slot.js reads
            // that counter against MAX_RESCHEDULES, and leaving it would
            // spend a change they never made.
            //
            // The saved card survives, so rebooking places a fresh hold
            // with no second card form.
            if (outcome === 'Architect No-Show') {
              // Stage clock rebuilt the same way the close-out below does
              // it — clockHoursForStage + addBusinessHours. There is no
              // buildStageProps in StageConfig; book-slot.js has a local
              // one, and reaching for a helper that does not exist here
              // would have thrown inside a verdict that was already
              // correct and already had money moved against it.
              reopen = reopenScheduling(d, tz, now);
              console.log(`Deal ${id}: architect no-show — scheduling reopened, reschedule count reset`);

              // The $199 missed-consultation fee, recorded in Stripe NOW. It
              // cannot be counted later: the reopen below wipes this verdict
              // off the deal. Standard and Special only.
              if (d.qpo_matched_architect) {
                try {
                  const fee = await Billing.recordArchitectNoShowFee(d.qpo_matched_architect, id, startMs);
                  feeApplies = !!fee.recorded;
                } catch (e) {
                  console.error(`No-show fee failed for ${d.qpo_matched_architect} on deal ${id} — RESOLVE BY HAND:`, e && e.message);
                }
              }
            }

            // ── Homeowner No-Show: one second chance ────────
            // Locked 22 Sep 2026. The homeowner may book ONCE more with
            // the same architect, within the ordinary 36-business-hour
            // scheduling window, starting now — the moment the
            // missed-consultation email goes out. Default yes for the
            // architect (their opt-out lands with the OS pass). The
            // saved card places a fresh hold, as after an architect
            // no-show. The rebooked consultation bills normally — a
            // consultation is a consultation — and the architect's
            // compensation is the $149 courtesy credit taken from the
            // captured hold. A second miss is not reopened.
            let secondChanceUntil = null;
            if (outcome === 'Homeowner No-Show' && d.qpo_second_chance !== 'true') {
              reopen = Object.assign(reopenScheduling(d, tz, now), { qpo_second_chance: 'true' });
              if (reopen.qpo_stage_expires_at) {
                const u = fmtIn(reopen.qpo_stage_expires_at, tz);
                secondChanceUntil = `${u.dateLabel} at ${u.timeLabel}`;
              }
              console.log(`Deal ${id}: homeowner no-show — second chance open until ${secondChanceUntil}`);
            }

            // The verdict is recorded and both parties told. It does NOT
            // move the deal's stage — what happens to a no-show QPO is a
            // product decision, not a sweep's to invent, and the money
            // that hangs off these branches lands separately.
            if (outcome === 'Homeowner No-Show') {
              if (homeownerEmail) await sendNotification('noshow-homeowner-to-homeowner', homeownerEmail,
                Object.assign({ firstName, holdCharged, secondChanceUntil }, common));
              if (d.qpo_matched_architect) await sendNotification('noshow-homeowner-to-architect', d.qpo_matched_architect,
                { dateLabel: when.dateLabel, timeLabel: when.timeLabel, timeZone: tz, secondChanceUntil, creditApplies });
            } else if (outcome === 'Architect No-Show') {
              if (homeownerEmail) await sendNotification('noshow-architect-to-homeowner', homeownerEmail, Object.assign({ firstName }, common));
              if (d.qpo_matched_architect) await sendNotification('noshow-architect-to-architect', d.qpo_matched_architect, { dateLabel: when.dateLabel, timeLabel: when.timeLabel, timeZone: tz, feeApplies });
            } else if (outcome === 'Neither Attended') {
              if (homeownerEmail) await sendNotification('noshow-both-to-homeowner', homeownerEmail, Object.assign({ firstName }, common));
              if (d.qpo_matched_architect) await sendNotification('noshow-both-to-architect', d.qpo_matched_architect, { dateLabel: when.dateLabel, timeLabel: when.timeLabel, timeZone: tz });
            }

            console.log(`Adjudicated deal ${id}: ${outcome} (homeowner=${homeownerIn} architect=${architectIn})`);
          }
        }

        // ── Backstop: meeting.ended never arrived ───────────
        // Both joined, the outcome says so, but nothing closed the
        // consultation out. Anchor on the SCHEDULED end — we have no
        // evidence of the real one, and the scheduled end is the only
        // defensible substitute.
        if (d.qpo_consult_outcome === 'Both Attended'
            && !d.qpo_discovery_held_at
            && now > endMs + CLOSEOUT_GRACE) {
          const hours = StageConfig.clockHoursForStage('preparing-draft', {
            onsiteRequired: d.qpo_onsite_required,
          });
          props.qpo_discovery_held_at = endMs;
          props.qpo_discovery_completed_at = endMs;
          props.qpo_locked_at = endMs;
          props.qpo_status = 'completed';
          props.qpo_workflow_stage = 'preparing-draft';
          props.qpo_stage_expires_at = hours
            ? StageConfig.addBusinessHours(new Date(endMs), hours, tz).getTime()
            : '';
          stats.closedOut++;
          console.log(`Backstop close-out for deal ${id} — meeting.ended never arrived`);
        }

        if (Object.keys(props).length) {
          await hubspotClient.crm.deals.basicApi.update(id, { properties: props });
        }
        if (reopen) {
          await hubspotClient.crm.deals.basicApi.update(id, { properties: reopen });
        }
      } catch (e) {
        stats.errors++;
        console.error(`Sweep failed on deal ${id}:`, e && e.message);
      }
    }

    // ══════════════════════════════════════════════════════
    // ON-SITE VISIT LADDER
    //
    // A separate pass with its own search, deliberately not folded into
    // the loop above. That loop is bounded by qpo_slot_start_at and
    // carries rooms, holds, and adjudication; a site visit has none of
    // those and needs a much wider horizon. Entangling them would mean
    // one query serving two incompatible windows.
    //
    // Three touches, because a site visit fails differently from a video
    // call. A call fails when someone DECIDES not to join. A visit fails
    // when someone FORGETS to be somewhere — and the cost lands on the
    // architect, who has already driven.
    // ══════════════════════════════════════════════════════
    try {
      // Six days ahead. The earliest touch is two BUSINESS days out, and
      // a Monday visit puts that on the previous Thursday — four calendar
      // days. Six leaves room for a holiday-thinned week.
      const onsiteRes = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            // GTE + LTE, never BETWEEN — the Node SDK drops highValue and
            // the search 400s. Same hazard documented on the scan above.
            { propertyName: 'qpo_onsite_slot_start_at', operator: 'GTE', value: String(now) },
            { propertyName: 'qpo_onsite_slot_start_at', operator: 'LTE', value: String(now + 6 * 24 * HOUR) },
          ],
        }],
        properties: [
          'qpo_onsite_slot_start_at', 'qpo_onsite_required',
          'qpo_homeowner_name', 'qpo_homeowner_email', 'qpo_homeowner_zip',
          'qpo_homeowner_address', 'qpo_homeowner_phone',
          'qpo_matched_architect', 'qpo_architect_name', 'qpo_architect_firm',
          'qpo_archived', 'qpo_status',
          'qpo_onsite_reminder_2d_sent_at', 'qpo_onsite_reminder_eve_sent_at',
          'qpo_onsite_reminder_90m_sent_at',
        ],
        limit: 100,
      });

      const onsiteDeals = onsiteRes.results || [];
      stats.onsiteScanned = onsiteDeals.length;

      for (const deal of onsiteDeals) {
        const id = deal.id;
        const d = deal.properties;
        try {
          if (d.qpo_archived === 'true') continue;
          if (d.qpo_status === 'declined') continue;

          // BOTH conditions, not just the date. A date with no
          // confirmation means the homeowner picked a time but the
          // architect has not yet said the visit is needed — and
          // reminding someone about an appointment that may still be
          // erased is worse than saying nothing at all.
          if (d.qpo_onsite_required !== 'true') continue;

          const startMs = toMs(d.qpo_onsite_slot_start_at);
          if (!startMs || startMs <= now) continue;

          const tz = StageConfig.timeZoneForZip(d.qpo_homeowner_zip);
          const start = new Date(startMs);
          const fmt = (o) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz }, o)).format(start);
          const dateLabel = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
          const timeLabel = fmt({ hour: 'numeric', minute: '2-digit' });

          // ── Touch times are WALL-CLOCK, not offsets ────────
          // This is not a style choice; offsets break outright here.
          // On-site slots are 9:30am and 4:30pm only, so a T-36h offset
          // lands at 9:30pm or 4:30AM, and T-14h lands at 7:30pm or
          // 2:30AM. Anchoring to 9am and 7pm local puts every touch in
          // waking hours for both slot times with no clamp needed.
          const p = StageConfig.partsInZone(start, tz);

          // Two business days back, walked a day at a time. Site visits
          // are Wed/Thu/Fri, so this always lands Mon–Wed.
          let back = { y: p.year, m: p.month, d: p.day };
          for (let i = 0; i < 2; i++) {
            do { back = civilDayBefore(back); }
            while (isWeekendCivil(back));
          }
          const at2d = StageConfig.wallTimeToInstant(back.y, back.m, back.d, 9, 0, tz).getTime();

          // The literal calendar day before at 7pm. Visits are Wed–Fri,
          // so the eve is always Tue–Thu and never a weekend.
          const eve = civilDayBefore({ y: p.year, m: p.month, d: p.day });
          const atEve = StageConfig.wallTimeToInstant(eve.y, eve.m, eve.d, 19, 0, tz).getTime();

          const at90m = startMs - 90 * MIN;

          // Each touch fires only in its OWN interval, ending where the
          // next begins. That is what makes a late confirmation safe: if
          // the architect confirms the visit tomorrow morning, the 2d and
          // eve windows are already behind us and only the 90m touch
          // fires. Without this, a late confirmation would send "your
          // visit is in two days" about a visit happening in four hours.
          const firstName = String(d.qpo_homeowner_name || 'there').trim().split(/\s+/)[0] || 'there';
          const hoEmail = d.qpo_homeowner_email;
          const common = {
            firstName,
            architectName: d.qpo_architect_name || 'your architect',
            architectFirm: d.qpo_architect_firm || '',
            dateLabel, timeLabel, timeZone: tz, qpoDealId: id,
          };
          const props = {};

          if (!d.qpo_onsite_reminder_2d_sent_at && now >= at2d && now < atEve && hoEmail) {
            await sendNotification('onsite-reminder-2d', hoEmail, common);
            props.qpo_onsite_reminder_2d_sent_at = now;
            stats.onsite2d++;
          }

          if (!d.qpo_onsite_reminder_eve_sent_at && now >= atEve && now < at90m) {
            if (hoEmail) await sendNotification('onsite-reminder-eve', hoEmail, common);
            // The architect gets this one too. Someone deciding whether
            // to commit an hour of driving is owed the address, the
            // mobile, and the knowledge that the ladder ran.
            if (d.qpo_matched_architect) {
              await sendNotification('onsite-reminder-eve-architect', d.qpo_matched_architect, {
                homeownerName: d.qpo_homeowner_name || 'Homeowner',
                homeownerAddress: d.qpo_homeowner_address || '',
                homeownerPhone: d.qpo_homeowner_phone || '',
                dateLabel, timeLabel, timeZone: tz,
              });
            }
            props.qpo_onsite_reminder_eve_sent_at = now;
            stats.onsiteEve++;
          }

          // The one that actually saves a wasted journey: the homeowner
          // is awake and the architect has not yet left.
          if (!d.qpo_onsite_reminder_90m_sent_at && now >= at90m && hoEmail) {
            await sendNotification('onsite-reminder-90m', hoEmail, common);
            props.qpo_onsite_reminder_90m_sent_at = now;
            stats.onsite90m++;
          }

          if (Object.keys(props).length) {
            await hubspotClient.crm.deals.basicApi.update(id, { properties: props });
          }
        } catch (e) {
          stats.errors++;
          console.error(`On-site ladder failed on deal ${id}:`, e && e.message);
        }
      }
    } catch (e) {
      stats.errors++;
      console.error('On-site ladder pass failed:', e && e.message);
    }

    // ══════════════════════════════════════════════════════
    // HOLD UPKEEP (21 Sep 2026)
    //
    // Every hold HubSpot calls 'authorized', whatever its slot date. Its
    // own search, like the on-site ladder, because the scan above is
    // bounded to 30 hours out and a hold needs attention days earlier.
    //
    // Two jobs:
    //
    //   RELEASE a hold nothing will ever resolve. 'Both Attended' is
    //   written by the Daily webhook, and adjudication only runs on a
    //   BLANK outcome — so before this pass, the most common ending of
    //   all, a homeowner who turned up, left their $199 pending until
    //   Stripe let it lapse days later. Same for a deal archived,
    //   declined or cancelled with a hold on it, and a hold with no
    //   slot left to guard.
    //
    //   RE-AUTHORIZE a hold that will die before its slot is judged.
    //   See stripe-hold.js — on Visa that can be under five days.
    //
    // Every decision is made on a getById re-read, never on the search
    // copy. Search lags writes by minutes, and a stale copy here would
    // re-authorize a hold this pass replaced five minutes ago — voiding
    // the good one.
    // ══════════════════════════════════════════════════════
    try {
      const holdRes = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{ filters: [
          { propertyName: 'qpo_hold_status', operator: 'EQ', value: StripeHold.HOLD.AUTHORIZED },
        ] }],
        properties: ['qpo_hold_status'],
        limit: 100,
      });

      for (const deal of (holdRes.results || [])) {
        const id = deal.id;
        try {
          const re = await hubspotClient.crm.deals.basicApi.getById(id, [
            'qpo_hold_status', 'qpo_hold_payment_intent_id', 'qpo_hold_capture_before',
            'qpo_hold_customer_id', 'qpo_hold_payment_method_id',
            'qpo_slot_start_at', 'qpo_consult_outcome',
            'qpo_archived', 'qpo_status', 'qpo_homeowner_email',
            // For the card-declined email (22 Sep 2026).
            'qpo_homeowner_name', 'qpo_homeowner_zip', 'qpo_source_deal_id',
          ]);
          const h = re.properties || {};
          if (h.qpo_hold_status !== StripeHold.HOLD.AUTHORIZED || !h.qpo_hold_payment_intent_id) continue;
          stats.holdsChecked++;

          const startMs = toMs(h.qpo_slot_start_at);
          const outcome = h.qpo_consult_outcome || '';

          // ── Release: nothing will ever judge this hold ─────
          const deadReason =
            h.qpo_archived === 'true'  ? 'deal archived' :
            h.qpo_status === 'declined' ? 'deal declined' :
            outcome === 'Cancelled'    ? 'consultation cancelled' :
            outcome === 'Both Attended' ? 'both attended' :
            !startMs                   ? 'no slot on the deal' : null;

          if (deadReason) {
            const rel = await StripeHold.releaseHold({ paymentIntentId: h.qpo_hold_payment_intent_id, dealId: id });
            if (rel.ok) {
              await hubspotClient.crm.deals.basicApi.update(id, { properties: {
                qpo_hold_status: StripeHold.HOLD.RELEASED,
                qpo_hold_resolved_at: Date.now(),   // epoch ms — HubSpot datetime
              } });
              stats.holdsReleased++;
              console.log(`HOLD released on deal ${id} (${deadReason})`);
            } else {
              console.error(`HOLD RELEASE FAILED on deal ${id} (${deadReason}): ${rel.error}`);
            }
            continue;
          }

          // A slot already underway belongs to adjudication, blank
          // outcome or not. Re-authorizing a hold mid-call would void
          // the one the T+10 verdict is about to act on.
          if (startMs <= now) continue;

          // ── Re-authorize: will it outlive its slot? ────────
          let captureBefore = toMs(h.qpo_hold_capture_before);
          if (!captureBefore) {
            // Recorded before capture_before was stored, or Stripe
            // returned none. Ask Stripe once and keep the answer.
            const exp = await StripeHold.holdExpiry(h.qpo_hold_payment_intent_id);
            if (exp.status === 'succeeded') {
              console.error(`HOLD on deal ${id} is CAPTURED at Stripe but 'authorized' in HubSpot — RESOLVE BY HAND.`);
              continue;
            }
            captureBefore = exp.status === 'canceled' ? now : exp.captureBefore;
            if (exp.captureBefore) {
              await hubspotClient.crm.deals.basicApi.update(id, { properties: {
                qpo_hold_capture_before: exp.captureBefore,
              } });
            }
          }

          if (captureBefore && captureBefore >= startMs + HOLD_NEEDED_UNTIL) continue;  // outlives the slot
          if (captureBefore && now < captureBefore - REAUTH_LEAD) continue;              // not yet

          const fresh = await StripeHold.reauthorizeHold({
            paymentIntentId: h.qpo_hold_payment_intent_id,
            customerId: h.qpo_hold_customer_id,
            paymentMethodId: h.qpo_hold_payment_method_id,
            dealId: id,
            homeownerEmail: h.qpo_homeowner_email || '',
          });

          if (fresh.ok) {
            await hubspotClient.crm.deals.basicApi.update(id, { properties: {
              qpo_hold_payment_intent_id: fresh.paymentIntentId,
              qpo_hold_status: StripeHold.HOLD.AUTHORIZED,
              qpo_hold_amount: String(fresh.amount),
              qpo_hold_authorized_at: Date.now(),
              qpo_hold_capture_before: fresh.captureBefore || '',
            } });
            stats.holdsReauthorized++;
            console.log(`HOLD re-authorized on deal ${id}: ${fresh.paymentIntentId}`);
          } else if (fresh.keepOld) {
            // Old hold could not be voided; left as it was. Tried again
            // next pass.
            console.error(`HOLD REAUTH deferred on deal ${id}: ${fresh.error}`);
          } else if (fresh.status === StripeHold.HOLD.CAPTURED) {
            console.error(`HOLD on deal ${id}: ${fresh.error} — RESOLVE BY HAND.`);
          } else {
            // The old hold is void and the new one declined. The booking
            // stands — the architect's hour is still theirs — and the
            // saved card stays on file. 'failed' with no resolved_at is
            // what adjudication reads as a LAPSED hold: a no-show is then
            // charged to the card directly. Resolved_at is left blank on
            // purpose so that path stays open.
            await hubspotClient.crm.deals.basicApi.update(id, { properties: {
              qpo_hold_status: StripeHold.HOLD.FAILED,
            } });
            stats.holdsReauthFailed++;
            console.error(
              `HOLD REAUTH DECLINED on deal ${id} (${fresh.error}) — ` +
              `booking stands with no live hold; a no-show will be charged to the saved card.`
            );

            // The homeowner is told, and only the homeowner (22 Sep
            // 2026): the booking stands, the repair is theirs to make,
            // and telling the architect would invite them to write off a
            // meeting that will most likely happen. get-room.js refuses
            // the homeowner while the status reads 'failed', so this
            // email is the only thing standing between them and a locked
            // door. Best-effort — a mail failure must not undo the
            // status write above.
            if (h.qpo_homeowner_email) {
              try {
                const htz = StageConfig.timeZoneForZip(h.qpo_homeowner_zip);
                const hw = fmtIn(startMs, htz);
                await sendNotification('hold-reauth-failed-homeowner', h.qpo_homeowner_email, {
                  firstName: (h.qpo_homeowner_name || 'there').split(' ')[0],
                  dateLabel: hw.dateLabel,
                  timeLabel: hw.timeLabel,
                  timeZone: htz,
                  qpoDealId: h.qpo_source_deal_id || id,
                });
              } catch (e) {
                console.error(`Card-declined email failed for deal ${id}:`, e && e.message);
              }
            }
          }
        } catch (e) {
          stats.errors++;
          console.error(`Hold upkeep failed on deal ${id}:`, e && e.message);
        }
      }
    } catch (e) {
      stats.errors++;
      console.error('Hold upkeep pass failed:', e && e.message);
    }

    console.log(
      `consultation-reminder-sweep: scanned ${stats.scanned} | 24h ${stats.sent24h} | ` +
      `15m ${stats.sent15m} | adjudicated ${stats.adjudicated} | closed ${stats.closedOut} | ` +
      `provisioned ${stats.provisioned} | noRoom ${stats.noRoom} | ` +
      `deviceTrouble ${stats.deviceTrouble} | ` +
      `onsite ${stats.onsiteScanned}/${stats.onsite2d}/${stats.onsiteEve}/${stats.onsite90m} | ` +
      `holds ${stats.holdsChecked}/reauth ${stats.holdsReauthorized}/declined ${stats.holdsReauthFailed}/released ${stats.holdsReleased} | ` +
      `dead-card releases ${stats.deadCardReleased} | card chases ${stats.cardChases} | ` +
      `errors ${stats.errors} | ${Date.now() - started}ms`
    );
    return { statusCode: 200, body: JSON.stringify(stats) };
  } catch (err) {
    console.error('consultation-reminder-sweep fatal:', err && err.message);
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};