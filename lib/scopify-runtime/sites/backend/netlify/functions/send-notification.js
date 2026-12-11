// ══════════════════════════════════════════════════════════════
// SEND-NOTIFICATION.JS — Shared transactional email helper
// ══════════════════════════════════════════════════════════════
// Every email is a nudge pointing users back to their dashboard.
// All emails BCC hi@scopifyapp.com.
// ══════════════════════════════════════════════════════════════
// CHANGES (May 16, 2026):
//   1. Chrome (wrapHtml, button, colors, URLs, formatExpiry, transport)
//      moved to ./notification-helpers.js — also mirrored both repos.
//   2. greenButton → primaryButton (clearer naming).
//   3. Added three reference templates for the time-clock notification
//      buildout: reminder-scheduling-discovery, expiry-revising-post-
//      onsite-homeowner, cta-confirm-abandon.
//   4. Existing template content (subject + body) unchanged in this
//      pass. The 36-hour update on architect-new-qpo and Priority Day
//      surfacing on homeowner-accepted will land in the next batch
//      alongside the broader callsite-wiring work.
// ══════════════════════════════════════════════════════════════
// MIRRORED FILE: physical copies live in BOTH repos
// (Calculator Backend + Scopify OS). Edit both when changing.

const {
  BCC_ADDRESS,
  NEW_QPO_URL,
  COLORS,
  homeownerQpoUrl,
  architectDashboardUrl,
  formatExpiry,
  formatDate,
  formatTime12,
  // Imported under another name: the local wrapHtml below adds the
  // no-reply line to every template (3 Oct 2026).
  wrapHtml: baseWrapHtml,
  primaryButton,
  buttonRow,
  infoBox,
  escapeHtml,
  quoteBlock,
  googleCalendarUrl,
  outlookCalendarUrl,
} = require('./notification-helpers');

// ══════════════════════════════════════════════════════════════
// NO-REPLY (3 Oct 2026)
// ══════════════════════════════════════════════════════════════
// Ruled 3 Oct 2026: a homeowner's decision to schedule or not belongs
// inside the app, not in an email thread with support (Chris Sarro had
// replied to one of these to say he wasn't booking). Every notification
// now goes out with a Reply-To nobody reads — noreply@ does not exist, so a
// reply bounces — and each ends with the one place to act on it.
// People can still write to Scopify; they compose a new email to do it.
//
// One entry per template: who receives it, and what they go there to do.
// 'h' → myScopify (homeowner), 'a' → Scopify OS (architect).
// A template missing here still gets the no-reply sentence, without the
// pointer — add it when a template is added.
function myscopifyUrl(dealId) {
  const { homeownerPath } = require('../../../../access-links.cjs');
  return `https://app.scopifyapp.com${homeownerPath('myscopify', { dealId: dealId || '*', email: '' })}`;
}
const NO_REPLY = {
  'architect-new-qpo':                       ['a', "review the request"],
  'architect-revised-qpo':                   ['a', "see the updated scope"],
  'homeowner-accepted':                      ['h', "choose a time for the consultation"],
  'homeowner-declined':                      ['h', "see your other options"],
  'homeowner-architect-withdrew':            ['h', "pick your project back up"],
  'homeowner-confirmed':                     ['h', "see the consultation details"],
  'homeowner-welcome':                       ['h', "update your outline or send it to architects"],
  'homeowner-idle-expiry':                   ['h', "refine or send your outline"],
  'homeowner-draft-ready':                   ['h', "review the draft and leave comments"],
  'homeowner-draft-revised':                 ['h', "review the changes"],
  'architect-final-requested':               ['a', "issue the final contract"],
  'homeowner-final-issued':                  ['h', "review and sign the contract"],
  'architect-revision-requested':            ['a', "answer the comments"],
  'homeowner-comment-posted':                ['a', "answer on the thread"],
  'architect-comment-posted':                ['h', "answer on the thread"],
  'architect-contract-signed':               ['a', "see the signed contract"],
  'homeowner-contract-signed':               ['h', "see the signed contract"],
  'architect-lost-selection':                ['a', "see your other consultations"],
  'reminder-scheduling-discovery':           ['h', "choose a time for the consultation"],
  'expiry-revising-post-onsite-homeowner':   ['h', "follow the contract's progress"],
  'cta-confirm-abandon':                     ['h', "see your outline"],
  'homeowner-idle-1':                        ['h', "send your outline to an architect"],
  'homeowner-idle-2':                        ['h', "adjust your scope"],
  'architect-draft-abandoned':               ['a', "see the file"],
  'homeowner-signature-nudge':               ['h', "review and sign the agreement"],
  'architect-final-auto-issued':             ['a', "see the agreement"],
  'architect-final-blocked':                 ['a', "clear what's holding the agreement"],
  'architect-blocked-archived':              ['a', "see the archived file"],
  'homeowner-contract-delayed':              ['h', "follow the contract's progress"],
  'homeowner-contract-abandoned':            ['h', "see your outline and your options"],
  'homeowner-draft-nudge':                   ['h', "review the draft"],
  'architect-draft-nudge':                   ['a', "answer on the thread"],
  'scheduling-window-closed':                ['h', "send your outline again"],
  'consultation-booked-homeowner':           ['h', "see or move the consultation"],
  'consultation-booked-architect':           ['a', "see the consultation"],
  'consultation-moved-homeowner':            ['h', "see the new time"],
  'consultation-moved-architect':            ['a', "see the new time"],
  'consultation-reminder-24h':               ['h', "see the consultation details"],
  'consultation-joinable-homeowner':         ['h', "join the consultation"],
  'consultation-joinable-architect':         ['a', "join the consultation"],
  'hold-reauth-failed-homeowner':            ['h', "update your card"],
  'hold-card-chase-homeowner':               ['h', "update your card"],
  'hold-never-fixed-homeowner':              ['h', "see your options"],
  'hold-never-fixed-architect':              ['a', "see your calendar"],
  'consultation-released-homeowner':         ['h', "see your options"],
  'consultation-released-architect':         ['a', "see your calendar"],
  'noshow-homeowner-to-homeowner':           ['h', "see your options"],
  'noshow-homeowner-to-architect':           ['a', "see the consultation"],
  'noshow-architect-to-homeowner':           ['h', "send your outline to a different architect"],
  'noshow-architect-to-architect':           ['a', "see the consultation"],
  'noshow-both-to-homeowner':                ['h', "see your options"],
  'noshow-both-to-architect':                ['a', "see the consultation"],
  'onsite-confirmed':                        ['h', "see the site visit details"],
  'onsite-not-needed':                       ['h', "see what comes next"],
  'onsite-reminder-2d':                      ['h', "see the site visit details"],
  'onsite-reminder-eve':                     ['h', "see the site visit details"],
  'onsite-reminder-eve-architect':           ['a', "see the site visit details"],
  'onsite-reminder-90m':                     ['h', "see the site visit details"],
  'homeowner-draft-auto-sent':               ['h', "review the draft"],
  'architect-draft-auto-sent':               ['a', "see the draft"],
  'homeowner-final-contract-issued':         ['h', "review and sign the agreement"],
  'homeowner-signature-expired':             ['h', "see your outline"],
  'architect-signature-expired':             ['a', "see the file"],
  'homeowner-contract-stalled':              ['h', "follow the contract's progress"],
  'architect-contract-stalled':              ['a', "clear what's holding the agreement"],
  'scheduling-halfway':                      ['h', "choose a time for the consultation"],
  // Homeowner lights (3 Nov 2026)
  'architect-light':                         ['a', "pursue or pass"],
  'architect-light-closed':                  ['a', "see your other consultations"],
  // Third element: the link reads "here" instead of "myScopify" (Mike, 4 Nov 2026).
  'homeowner-light-reminder':                ['h', "tell us how the consultation went", 'here'],
};

// Set by sendNotification for the duration of one synchronous template
// call, so the wrapper knows which template it is closing.
let currentTemplate = null;

function noReplyLine(type) {
  const entry = NO_REPLY[type];
  const style = `font-size: 12px; color: ${COLORS.textMuted}; border-top: 1px solid ${COLORS.border}; padding-top: 14px; margin: 24px 0 0;`;
  if (!entry) {
    return `<p style="${style}">Please don't reply to this email. Replies aren't received.</p>`;
  }
  const [who, action, label] = entry;
  const link = who === 'a'
    ? `<a href="${architectDashboardUrl()}" style="color: ${COLORS.brandMid};">${label || 'Scopify OS'}</a>`
    : `<a href="${myscopifyUrl()}" style="color: ${COLORS.brandMid};">${label || 'myScopify'}</a>`;
  // "Go here to…" reads better than "Go to here to…".
  return `<p style="${style}">Please don't reply to this email. Go ${label ? '' : 'to '}${link} to ${action}.</p>`;
}

// Every template calls wrapHtml(content); this adds the line last.
function wrapHtml(content) {
  return baseWrapHtml(content + noReplyLine(currentTemplate));
}

// Homeowner names arrive as the homeowner typed them into the calculator,
// so "michael test" and "MICHAEL TEST" both reach the architect's inbox as
// written. This normalises the obvious cases WITHOUT damaging the
// non-obvious ones.
//
// A word is only touched when it is entirely lower or entirely upper case.
// Mixed case was typed deliberately — McDonald, DeLuca, O'Shea — and
// blanket title-casing would turn McDonald into Mcdonald, which is worse
// than leaving a lowercase name alone.
//
// Splits on spaces, hyphens and apostrophes, so o'brien becomes O'Brien and
// mary-jane becomes Mary-Jane.
//
// Kept local to this file for the same reason homeownerContractUrl is: the
// mirror surface stays at one file instead of spreading into
// notification-helpers.js.
function titleName(v) {
  const s = String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
  if (!s) return '';
  return s.split(' ').map(function (word) {
    const uniform = word === word.toLowerCase() || word === word.toUpperCase();
    if (!uniform) return word;
    return word.replace(/[^\s'\u2019-]+/g, function (part) {
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    });
  }).join(' ');
}

// Homeowner contract view. Keyed on the CLONE deal id — one clone is one
// homeowner/architect pairing, and the contract belongs to the pairing, not
// to the source QPO. Kept local to this file so the mirror surface stays at
// one file instead of spreading into notification-helpers.js.
const homeownerContractUrl = (cloneDealId) => {
  const { homeownerPath } = require('../../../../access-links.cjs');
  return `https://app.scopifyapp.com${homeownerPath('contract', { dealId: cloneDealId || '*', email: '' })}`;
};

// IANA zone → the abbreviation a homeowner actually recognises.
// Consultation times are rendered in the HOMEOWNER's zone (derived
// from their zip), which is also the architect's in every real case.
// Unknown zones fall through to no suffix rather than printing
// "America/Indiana/Vevay" in an email.
const TZ_SHORT = {
  'America/New_York': 'ET',
  'America/Chicago': 'CT',
  'America/Denver': 'MT',
  'America/Phoenix': 'MST',
  'America/Los_Angeles': 'PT',
  'America/Anchorage': 'AKT',
  'Pacific/Honolulu': 'HST',
};
const tzShort = (tz) => TZ_SHORT[tz] || '';

// Page CTA and calendar CTA as one row, with an Outlook text link
// underneath. Google is the button because that is what the panel
// actually runs on; Outlook rides below rather than splitting the row
// three ways. If startAt is absent the block degrades to the page CTA
// alone rather than emitting a dead button.
function ctaWithCalendar(pageUrl, pageLabel, facts, calLabel) {
  const google = googleCalendarUrl(facts);
  if (!google) return primaryButton(pageUrl, pageLabel);
  const outlook = outlookCalendarUrl(facts);
  return `
    ${buttonRow([
      { url: pageUrl, label: pageLabel, style: 'primary' },
      { url: google, label: calLabel || 'Add To Your Calendar', style: 'secondary' },
    ])}
    ${outlook
      ? `<p style="text-align: center; font-size: 12px; color: ${COLORS.textMuted}; margin: -12px 0 20px;">Outlook instead? <a href="${outlook}" style="color: ${COLORS.brandMid}; text-decoration: none;">Add it here</a>.</p>`
      : ''
    }`;
}

// Calendar event copy. The architect variant is bound by the same
// IDENTITY GATE as the email itself — no homeowner name, no address,
// ever, including inside an event that lands on a third-party calendar.
const architectCalendarEvent = (facts) => Object.assign({
  title: 'Scopify Consultation',
  details: `Free 60-minute consultation booked through Scopify. Scope, cost band and property details are on your dashboard: ${architectDashboardUrl()} — your join link is there too. The homeowner's name and address come up in the room.`,
  location: 'Online — Scopify',
}, facts);

const homeownerCalendarEvent = (facts, architectLabel, qpoDealId) => Object.assign({
  title: `Consultation with ${architectLabel}`,
  details: `Free 60-minute consultation, held online. Join from your QPO page: ${homeownerQpoUrl(qpoDealId)}`,
  location: 'Online — Scopify',
}, facts);

// ══════════════════════════════════════════════════════════════
// TEMPLATES
// ══════════════════════════════════════════════════════════════

const templates = {

  // ── ARCHITECT: New QPO arrived (minimal doorbell) ──────
  'architect-new-qpo': ({ otherArchitectCount, expiresAt }) => ({
    subject: 'New Scopify consultation request',
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">You have a new consultation request</h2>
      <p>A homeowner has sent you a Qualified Project Outline. Log into your Dashboard for details.</p>
      ${otherArchitectCount > 0
        ? `<p style="font-size: 13px; color: ${COLORS.textMuted};">${otherArchitectCount} other architect${otherArchitectCount > 1 ? 's' : ''} also received this request.</p>`
        : ''
      }
      <p style="font-size: 13px; color: ${COLORS.textMuted};">The request expires ${expiresAt ? `on <strong>${formatExpiry(expiresAt)}</strong>` : 'soon'}.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── ARCHITECT: Homeowner revised scope ──────────────────
  'architect-revised-qpo': ({ homeownerName, zip }) => ({
    subject: `Updated project scope — ${homeownerName} (${zip})`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">A homeowner updated their project scope</h2>
      <p><strong>${homeownerName}</strong> in <strong>${zip}</strong> has revised their Qualified Project Outline. The updated scope and cost breakdown are ready for your review.</p>
      ${primaryButton(architectDashboardUrl(), 'Review Updated QPO')}
    `),
  }),

  // ── HOMEOWNER: Architect accepted → pick a time ─────────
  // Booking is in-platform now; there is no external scheduling link
  // and no "link coming shortly" branch to fall back to. Two facts do
  // the persuading: the times are real, and the list only shrinks.
  // ── HOMEOWNER: Architect accepted ───────────────────────
  // THE MOST IMPORTANT EMAIL SCOPIFY SENDS.
  //
  // It is the only moment where the homeowner has not yet chosen WHEN or
  // WHERE they will take the call. Once they have booked, the decision is
  // made: the reminder can say "use a laptop" all it likes, but somebody
  // who picked a slot mid-commute is on a train.
  //
  // It is also the one chance to correct what a homeowner thinks a
  // consultation IS. Almost everyone arrives expecting a sales call — a
  // polite hour, a pitch, a proposal by email a week later. So they treat
  // it like one: half-attention, phone, from anywhere. That expectation is
  // what makes an hour with a licensed architect worth less than it should
  // be, and no amount of logistics copy fixes it. The frame has to change
  // first; the laptop then follows as an obvious consequence rather than
  // as a rule.
  //
  // Consultations are the product. The estimator qualifies the project;
  // this hour is where a homeowner finds out whether the thing they want
  // is real. Every sentence here is load-bearing on that.
  //
  // Deliberately ONE CTA. Prep detail earns its length; a second button
  // splits the only decision this email is asking for.
  'homeowner-accepted': ({ firstName, architectName, architectFirm, qpoDealId, fitSentence }) => ({
    subject: `${architectFirm || architectName} accepted — now pick your hour`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">You're on${firstName ? ', ' + firstName : ''}</h2>
      <p><strong>${architectFirm || architectName}</strong> accepted your consultation request.${fitSentence ? ' ' + fitSentence : ''} They've reviewed your Qualified Project Outline (QPO) and are ready for a productive meeting with you.</p>

      <p style="font-weight: 700; color: ${COLORS.brandDark}; margin: 18px 0 6px;">The consultation is a working session.</p>
      <p>For up to sixty minutes you and a licensed architect interrogate your own project together, line by line of the QPO. The architect will also have aerial and county records on screen, and comparable projects.</p>
      <p>This meeting is free for you, but it is of high value to the architect. What you get is an answer to the question that has been circling in your head this whole time: <strong>is what I want achievable, at something near this budget?</strong> Most people have never had an hour like this with someone qualified to lead it. You've done the work that got you here, and the difference between you and other homeowners is the difference between hoping and knowing.</p>

      ${infoBox(`
        <div style="font-size: 13px; font-weight: 700; color: ${COLORS.brandDark}; margin-bottom: 8px;">So the meeting flows well</div>
        <div style="font-size: 13.5px; color: ${COLORS.textDark}; line-height: 1.65;">
          <strong>Join from a laptop or desktop.</strong> You will be reading your outline and looking at maps, drawings and photographs together with the architect. Joining by phone is ineffective, and an hour lost.<br><br>
          <strong>Pick a time you can sit down for and give your full attention.</strong> Somewhere quiet, with a real screen — not on your commute home from work.<br><br>
          <strong>Have supplemental information?</strong> A property survey or plat map, existing drawings, photographs of the spaces, past contractor estimates, HOA or historic-district paperwork. Have it open on your screen to share. Anything at all helps, but nothing is mandatory.
        </div>
      `)}

      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Choose Your Time')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">The architect's open times run for the next five business days, and the earliest ones go first. Choose a slot you can give your full attention to rather than the soonest one — this is the hour the whole project turns on.</p>
    `),
  }),

  // ── HOMEOWNER: Architect declined ───────────────────────
  'homeowner-declined': ({ architectName, architectFirm, qpoDealId, remainingCount }) => ({
    subject: `Update on your consultation request`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Update on your consultation request</h2>
      <p><strong>${architectFirm || architectName}</strong> is fully committed to existing projects and unable to take on new consultations at this time.</p>
      ${remainingCount > 0
        ? `<p style="font-size: 13px; color: ${COLORS.textMuted};">Your ${remainingCount} other architect${remainingCount > 1 ? 's are' : ' is'} still reviewing your request.</p>`
        : `<p style="font-size: 13px; color: ${COLORS.textMuted};">We're growing our network in your area and will notify you when new architects become available.</p>`
      }
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── HOMEOWNER: The architect closed the project out ──────
  // Fires from update-qpo.js `archive-qpo` whenever an architect archives a
  // LIVE clone — one past the consultation, in drafting or contracting.
  //
  // BRANCHES ON REASON, and that is the whole point. The first version of
  // this template said "has stepped back from your project and will not be
  // continuing" for every archive. Look at what the reasons actually are:
  //
  //   Homeowner non-responsive       — the homeowner went quiet
  //   Homeowner ended project        — the homeowner stopped
  //   Walked away after consultation — the homeowner walked
  //   Project deemed infeasible      — a shared finding
  //
  // THREE OF FOUR ARE HOMEOWNER-SIDE. Not one is an architect abandoning
  // someone, which is the one thing the old copy asserted. A homeowner who
  // had told their architect they were pausing received a note saying the
  // architect had stepped back from THEM. Harsh, and false.
  //
  // Pre-consultation withdrawal is a different email entirely —
  // `homeowner-declined`, sent from `decline-consultation`.
  'homeowner-architect-withdrew': ({ firstName, architectName, architectFirm, qpoDealId, remainingCount, hadContract, reason }) => {
    const firm = architectFirm || architectName;
    const r = String(reason || '').toLowerCase();
    const homeownerSide = r.includes('non-responsive') || r.includes('ended project') || r.includes('walked away');
    const infeasible = r.includes('infeasible');
    // The architect passed after the homeowner's yellow or red light, or
    // the drafting window closed with no Pursue (3 Nov 2026). Must match
    // LIGHT_PASS_REASON in update-qpo.js and stage-expiry-sweep.js.
    const passed = r.includes('passed after the consultation');
    const hi = firstName ? `, ${firstName}` : '';

    const subject = homeownerSide
      ? `Your project outline is still yours`
      : passed
        ? `An update on your consultation with ${firm}`
      : infeasible
        ? `An update on your project from ${firm}`
        : `An update on your project`;

    const opening = passed
      ? `<h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">An update on your project${hi}</h2>
         <p><strong>${firm}</strong> has decided not to prepare a draft agreement for this project.</p>`
      : homeownerSide
      ? `<h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Closed out for now${hi}</h2>
         <p><strong>${firm}</strong> has closed this project out on their side. If you have paused, changed direction, or simply had life get in the way, that is completely ordinary — projects wait for the right moment far more often than they die.</p>`
      : infeasible
        ? `<h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">An update on your project${hi}</h2>
           <p><strong>${firm}</strong> has closed this project out. Having looked at it closely, they do not believe it is achievable as currently scoped.</p>
           <p>That is genuinely useful, even though it is not what you were hoping to hear. Knowing now is worth a great deal more than finding out after months of drawings and a construction bid.</p>`
        : `<h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">An update on your project${hi}</h2>
           <p><strong>${firm}</strong> will not be continuing with this project. We know that is not what you were expecting.</p>`;

    return {
      subject,
      html: wrapHtml(`
        ${opening}
        <p><strong>Nothing you have done is lost.</strong> Your Qualified Project Outline is unchanged and remains yours — the scope, the costs, every choice you made. Nothing needs doing right now.</p>
        ${hadContract
          ? `<p style="font-size: 13px; color: ${COLORS.textMuted};">Any draft agreement you were reviewing is now closed and will not be issued. You have not been charged and you are under no obligation.</p>`
          : ''
        }
        ${remainingCount > 0
          ? `<p style="font-size: 13px; color: ${COLORS.textMuted};">Your ${remainingCount} other architect${remainingCount > 1 ? 's are' : ' is'} still working with you, so your project carries on.</p>`
          : `<p style="font-size: 13px; color: ${COLORS.textMuted};">Whenever you are ready — next month or next year — your outline is here and you can send it to ${homeownerSide ? `${firm} again, or to other architects` : 'other architects'}. There is no charge and no obligation.</p>`
        }
        ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
      `),
    };
  },

  // ── HOMEOWNER: Consultation confirmed ───────────────────
  'homeowner-confirmed': ({ architectName, architectFirm, consultDate, consultTime, consultType, qpoDealId }) => ({
    subject: `Your consultation with ${architectFirm || architectName} is confirmed`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your consultation is confirmed</h2>
      <p>Your consultation with <strong>${architectFirm || architectName}</strong> is set:</p>
      ${infoBox(`
        <div style="font-size: 14px; font-weight: 600; color: ${COLORS.brandDark};">${consultDate || 'Date TBD'}${consultTime ? ' at ' + formatTime12(consultTime) : ''}</div>
        ${consultType ? `<div style="font-size: 13px; color: ${COLORS.brandMid}; margin-top: 4px;">${consultType === 'virtual' ? 'Virtual Meeting' : consultType === 'in-office' ? 'In-Office Meeting' : 'In-Home Meeting'}</div>` : ''}
      `)}
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── HOMEOWNER: Welcome / first QPO generated ────────────
  'homeowner-welcome': ({ firstName, qpoDealId, last4 }) => ({
    subject: `Your project numbers are in, ${firstName}`,
    html: wrapHtml(`
      <h1 style="margin:0 0 22px;font-size:25px;line-height:1.25;font-weight:700;color:${COLORS.textDark};letter-spacing:-0.01em;">Hey ${firstName}, your QPO is ready</h1>
      <p style="margin:0 0 18px;">You just did something most homeowners never do: you got a real, honest cost for your project — before spending a dime on drawings or committing to anyone.</p>
      <p style="margin:0 0 18px;">That's your QPO, your Qualified Project Outline. It's the clear-eyed starting point that keeps a project from going sideways later.</p>
      <p style="margin:0 0 30px;">Whenever you're ready, see your top 3 architects — ranked by how closely their work matches your goals — and send your outline to one or all of them. Sending is free. When you book a consultation we place a $199 hold, released when you both attend.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View your outline & architects')}
      <p>Your QPO stays open for <strong>7 days</strong>. Refine the scope and regenerate it as often as you like in that window — then send it to your matched architects when it's ready. After 7 days the estimate ages out, and you can start a fresh one with current numbers whenever you're ready.</p>
      <p>To return to it later — to update your scope or send it to architects — sign in with this email address and the last 4 digits of your cell number (<strong>${last4}</strong>).</p>
      <p><strong>Bookmark <a href="${myscopifyUrl(qpoDealId)}" style="color: ${COLORS.brandDark};">myScopify</a>.</strong> It's where architects' responses appear and where you'll pick a consultation time. And add <strong>hi@scopifyapp.com</strong> to your contacts, so the next update doesn't land in spam.</p>
    `),
  }),

// ── HOMEOWNER: QPO window closing (day ~6 of 7) ─────────
  // Fired by idle-qpo-sweep.js at EXPIRY_NOTICE_HOURS for a never-sent
  // QPO (qpo_sent_count = 0). Fixed-window frame: the 7-day clock runs
  // from first generation and does NOT reset on in-window regenerate.
  // Push the SEND, not a refresh — "start fresh" is post-expiry only.
  // Agent voice. Idempotency: qpo_idle_expiry_sent_at.
  // Data: firstName, qpoDealId, expiresAt (ISO).
  'homeowner-idle-expiry': ({ firstName, qpoDealId, expiresAt }) => ({
    subject: 'Your Scopify QPO window closes soon',
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName} — your QPO window is closing</h2>
      <p>Your Qualified Project Outline has been open since you generated it. Like a contractor's quote, it's good for a set window — yours runs through <strong>${formatExpiry(expiresAt)}</strong>.</p>
      <p>If you're ready to move, now's the time: send your QPO to your matched architects before the window closes.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View & Send Your QPO')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">If the timing isn't right, no problem — when this one lapses you can start a fresh QPO whenever you're ready.</p>
    `),
  }),

  // ══════════════════════════════════════════════════════════════
  // ══════════════════════════════════════════════════════════════
  // ── CONTRACT ARC ──────────────────────────────────────────────
  // ══════════════════════════════════════════════════════════════
  // Homeowner side is agent/guide voice; architect side is peer-to-peer.
  // Every homeowner link points at the CLONE deal id, never the source.
  // ══════════════════════════════════════════════════════════════

  // ── HOMEOWNER: Draft agreement ready (send-draft) ───────
  // Non-binding. The page carries no signature capability at this stage.
  // Push the READ, then the Request Final Contract button inside the doc.
  // Data: firstName, architectName, architectFirm, cloneDealId,
  //       note (optional — the architect's cover note, 5 Nov 2026).
  'homeowner-draft-ready': ({ firstName, architectName, architectFirm, cloneDealId, note }) => ({
    subject: `Your draft agreement is ready, ${firstName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName}, your draft is ready</h2>
      <p>${architectName}${architectFirm ? ` of ${architectFirm}` : ''} has worked through everything you covered in your consultation and put together a draft agreement for your project.</p>
      ${quoteBlock(note, architectFirm ? `${architectName}, ${architectFirm}` : architectName)}
      <p>This is a draft. Nothing is binding and there's nothing to sign yet — read it at your own pace and make sure the scope matches what you have in mind.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Read Your Draft Agreement')}
      <p>When it looks right, use the <strong>Request Final Contract</strong> button at the bottom of the document. That's what tells ${architectName} to prepare the version you'll sign.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Sign in with this email address and the last 4 digits of your cell number.</p>
    `),
  }),

  // ── HOMEOWNER: Architect revised the draft mid-review ───
  // NOT a re-send. contract-render.js renders LIVE values until the contract
  // freezes at awaiting-signature, so the homeowner's page already shows the
  // revision the moment it is saved — they simply have no reason to look.
  // This is the reason to look, and nothing more.
  // Data: firstName, architectName, architectFirm, cloneDealId.
  'homeowner-draft-revised': ({ firstName, architectName, architectFirm, cloneDealId }) => ({
    subject: `${architectName} has addressed your comments`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName}, your architect has addressed your comments</h2>
      <p>${architectName}${architectFirm ? ` of ${architectFirm}` : ''} has revised the draft and would like you to review it again.</p>
      <p>Your review window hasn't changed — it still runs from when the draft was first sent.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Review the Draft Again')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Sign in with this email address and the last 4 digits of your cell number.</p>
    `),
  }),

  // ── ARCHITECT: Homeowner requested the final contract ───
  // The mandatory gate. Nothing signable exists until the architect issues.
  // Data: homeownerName, homeownerAddress.
  'architect-final-requested': ({ homeownerName, homeownerAddress }) => ({
    subject: `${homeownerName} requested the final contract`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${homeownerName} is ready to move</h2>
      <p>They've read the draft${homeownerAddress ? ` for ${homeownerAddress}` : ''} and asked for the final contract.</p>
      <p>Nothing has gone out. Check the scope and fee once more, then issue the signable version — values freeze at that point and can't be edited after.</p>
      ${primaryButton(architectDashboardUrl(), 'Review & Issue')}
    `),
  }),

  // ── HOMEOWNER: Final contract issued (issue-final-contract) ──
  // Values are frozen at this point. One comeback remains.
  // Data: firstName, architectName, architectFirm, cloneDealId,
  //       note (optional — the architect's cover note, 5 Nov 2026).
  'homeowner-final-issued': ({ firstName, architectName, architectFirm, cloneDealId, note }) => ({
    subject: `Your contract is ready to sign, ${firstName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName}, your contract is ready</h2>
      <p>${architectName}${architectFirm ? ` of ${architectFirm}` : ''} has issued the final version. The scope and fee are locked to what you reviewed.</p>
      ${quoteBlock(note, architectFirm ? `${architectName}, ${architectFirm}` : architectName)}
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Review & Sign')}
      <p>Take the time you need with it. If something still isn't right, you can send it back with comments once before you sign.</p>
    `),
  }),

  // ── ARCHITECT: Homeowner returned it with comments ──────
  // Data: homeownerName, roundsUsed, maxIssues.
  // ORPHANED as of Aug 2026 — nothing sends this. Its only caller was the
  // request-revision action, removed when issuing the final contract became
  // terminal. Kept rather than deleted because send-notification.js is a
  // mirror file: a template present in one repo and absent in the other is
  // the failure mode this file exists to avoid. Delete from BOTH copies or
  // neither.
  'architect-revision-requested': ({ homeownerName, roundsUsed, maxIssues }) => ({
    subject: `${homeownerName} returned the contract with comments`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${homeownerName} sent it back</h2>
      <p>They returned the contract with comments rather than signing. Their notes are on the deal in your dashboard.</p>
      ${infoBox(`Final issues used: ${roundsUsed} of ${maxIssues}`)}
      <p>Adapt what needs adapting and issue again.</p>
      ${primaryButton(architectDashboardUrl(), 'Open the Deal')}
    `),
  }),

  // ── ARCHITECT: Homeowner posted on the draft thread ─────
  // draft-under-review only. The comment BODY is deliberately not carried:
  // an excerpt drives clicks but puts the conversation back into inboxes,
  // which is exactly what one shared thread exists to prevent.
  // Data: homeownerName, homeownerAddress.
  'homeowner-comment-posted': ({ homeownerName, homeownerAddress, commentBody }) => {
    // First name carries the body; full name carries the subject line, where
    // an architect scanning an inbox needs to know WHICH homeowner.
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    const where = String(homeownerAddress || '').trim();

    return {
      subject: `${full} has left a comment regarding your draft contract.`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${first} posted a comment regarding ${where ? where : 'your draft contract'}.</h2>
        ${quoteBlock(commentBody, full)}
        <p>It's on the <strong>Comments</strong> tab of the contract in your dashboard, where you can reply.</p>
        <p>This is time-sensitive, so please address ${first}'s comment soon!</p>
        ${primaryButton(architectDashboardUrl(), 'Open the Thread')}
      `),
    };
  },

  // ── HOMEOWNER: Architect replied on the draft thread ────
  // Data: firstName, architectName, architectFirm, cloneDealId.
  'architect-comment-posted': ({ firstName, architectName, architectFirm, cloneDealId, commentBody }) => ({
    subject: `${architectName} replied on your draft`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName}, ${architectName} replied</h2>
      <p>${architectName}${architectFirm ? ` of ${architectFirm}` : ''} has answered on your draft.</p>
      ${quoteBlock(commentBody, architectFirm ? `${architectName}, ${architectFirm}` : architectName)}
      <p>It's on the <strong>Comments</strong> tab, alongside the agreement itself.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Read the Reply')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Sign in with this email address and the last 4 digits of your cell number.</p>
    `),
  }),

  // ── ARCHITECT: Hired. The homeowner signed. ─────────────
  // Every other transition in this system notifies. This one — the one that
  // ends the arc and starts the work — sent email only to the architects who
  // LOST, so the winner found out by opening their dashboard.
  // Data: architectFirstName, homeownerName, homeownerAddress, retainer,
  //       cosignerName, nameCorrected.
  'architect-contract-signed': ({ architectFirstName, homeownerName, homeownerAddress, retainer, cosignerName, nameCorrected }) => ({
    subject: `${homeownerName} signed — you're hired`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${architectFirstName}, ${homeownerName} signed the contract</h2>
      <p>The agreement${homeownerAddress ? ` for ${homeownerAddress}` : ''} is fully executed${cosignerName ? `, signed by ${homeownerName} and ${cosignerName}` : ''}. They're your client.</p>
      ${retainer ? `<p>Your first retainer is <strong>${retainer}</strong>.</p>` : ''}
      ${nameCorrected ? `<p style="font-size: 13px; color: ${COLORS.textMuted};">They corrected their legal name before signing — from “${nameCorrected}”. The contract carries the corrected name.</p>` : ''}
      <p style="margin: 18px 0 0;">From all of us at Scopify — congratulations. Go do the work.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── HOMEOWNER: They signed ──────────────────────────────
  // Two callers, one template:
  //   1. sign-contract — fires the moment the homeowner signs.
  //   2. set-payment-url — fires when the FIRST link lands on a deal that
  //      is already signed, i.e. the architect issued without one and
  //      added it afterwards. Only the first; a replaced link stays silent.
  //
  // So it has to read correctly in both states, which is why paymentUrl is
  // nullable rather than required. With a link it is a bill; without one it
  // is a receipt that promises the bill. The no-link branch is what lets
  // the architect issue before their invoice exists without leaving the
  // homeowner staring at a signed contract and no next step.
  //
  // retainer arrives PRE-FORMATTED ('$4,250') or as '' — update-qpo builds
  // it from architect_retainer_1_snapshot, the frozen value, not the live
  // calculated property. Never re-derive it here.
  //
  // contractUrl is HOMEOWNER_CONTRACT_URL (/myscopify), not the per-deal
  // contract page: after signing, their contract is the thing their whole
  // dashboard is now about, and one landing place survives a link that
  // gets forwarded or opened weeks later.
  // Data: firstName, architectName, architectFirm, retainer, qpoDealId,
  //       paymentUrl (string|null), contractUrl.
  'homeowner-contract-signed': ({ firstName, architectName, architectFirm, retainer, paymentUrl, contractUrl }) => {
    // lookupArchitect can return blanks on a thin contact record, and
    // "Your agreement with  is fully executed" is worse than a generic
    // noun. Degrade rather than emit a hole.
    const who = architectName
      ? `${architectName}${architectFirm ? ` of ${architectFirm}` : ''}`
      : (architectFirm || 'your architect');
    const firstOf = architectName ? architectName.trim().split(/\s+/)[0] : '';
    const url = String(paymentUrl || '').trim();

    // WITH a link — the retainer is the whole point of the email, so it
    // goes in the box and the pay button leads. Contract second: they have
    // just read it, and the thing they have not done is pay.
    if (url) {
      return {
        subject: `Signed — ${retainer ? `your first retainer is ${retainer}` : 'your first retainer is ready'}`,
        html: wrapHtml(`
          <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">It's signed, ${firstName}</h2>
          <p>Your agreement with ${who} is fully executed. ${firstOf ? `${firstOf} has` : 'They have'} a copy too.</p>
          ${infoBox(`
            <div style="font-size: 12px; color: ${COLORS.textMuted}; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 4px;">First retainer</div>
            <div style="font-size: 22px; font-weight: 700; color: ${COLORS.brandDark};">${retainer || 'See your contract'}</div>
            <div style="font-size: 13px; color: ${COLORS.textMuted}; margin: 6px 0 0;">Paying it is what starts the work.</div>
          `)}
          ${buttonRow([
            { url, label: 'Pay First Retainer', style: 'primary' },
            { url: contractUrl, label: 'View Contract', style: 'secondary' },
          ])}
          <p style="font-size: 13px; color: ${COLORS.textMuted};">The payment page is your architect's own — Scopify doesn't take a cut of your retainer. Your contract stays on your dashboard for as long as you need it.</p>
        `),
      };
    }

    // WITHOUT a link — confirm the signature and say plainly that the bill
    // is coming, so silence is not mistaken for something having gone
    // wrong. No dollar figure in the subject: quoting an amount they cannot
    // yet pay invites a reply asking where to send it.
    return {
      subject: `It's signed, ${firstName} — ${architectFirm || architectName || 'your architect'} is on the clock`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">It's signed, ${firstName}</h2>
        <p>Your agreement with ${who} is fully executed. ${firstOf ? `${firstOf} has` : 'They have'} a copy too.</p>
        ${retainer ? `<p>Your first retainer is <strong>${retainer}</strong>.</p>` : ''}
        <p>${firstOf ? `${firstOf} is` : 'They are'} setting up the payment link for it now. We'll email you the moment it's ready — nothing for you to chase.</p>
        ${primaryButton(contractUrl, 'View Contract')}
      `),
    };
  },

  // ── ARCHITECT: Lost the selection ───────────────────────
  // Called by notifyLosers() from sign-contract and homeowner-hired. This
  // template did not exist while both callers were live — sendNotification
  // logged "Unknown notification type" and returned, so every losing
  // architect since launch has been told nothing at all.
  // Data: homeownerName.
  'architect-lost-selection': ({ homeownerName }) => ({
    subject: 'Consultation closed — the homeowner chose another architect',
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${homeownerName} went another way</h2>
      <p>They've signed with one of the other architects they were matched with. The QPO is closed on your dashboard — nothing for you to do.</p>
      <p>Most homeowners meet more than one architect before deciding.</p>
      ${primaryButton(architectDashboardUrl(), 'View Your Dashboard')}
    `),
  }),

  // ══════════════════════════════════════════════════════════════
  // ── REFERENCE TEMPLATES FOR TIME-CLOCK NOTIFICATION BUILDOUT ──
  // ══════════════════════════════════════════════════════════════
  // Voice lock: warm peer-to-peer, no reply-to-email recovery paths,
  // snooze-you-lose. Recovery is always in-platform (other matched
  // architects, fresh QPO, or in-app buttons).
  // ══════════════════════════════════════════════════════════════

// ── HOMEOWNER: 12h reminder to schedule Discovery ───────
  // Fired by cron at T-12h before scheduling-discovery expiry.
  // Agent voice — frames the constraint as the architect's calendar,
  // not Scopify's clock. We're the messenger watching out for them.
  // Data: firstName, architectName, architectFirm, expiresAt (ISO),
  //       qpoDealId. (schedulingUrl retired Aug 3 2026 — booking
  //       is in-platform; the CTA lands on the picker.)
  'reminder-scheduling-discovery': ({ firstName, architectName, architectFirm, expiresAt, qpoDealId }) => ({
    subject: `Last chance to grab a slot with ${architectFirm || architectName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName} — just a heads-up</h2>
      <p><strong>${architectFirm || architectName}</strong>'s availability to host your Discovery consult closes <strong>${formatExpiry(expiresAt)}</strong>.</p>
      <p>Grab a time before their slots fill up.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Choose Your Time')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">If you don't lock in a time, this request closes and ${architectFirm || architectName} is released. Your project details are saved — you can start a fresh consultation request whenever you're ready.</p>
    `),
  }),

// ── HOMEOWNER: Revising-post-onsite auto-locked → contract incoming ───
  // Fired when revising-qpo-post-onsite expires (auto-lock + flip to
  // preparing-contract). Agent voice — Scopify is green-lighting the
  // architect to proceed on the homeowner's implicit go-ahead.
  // Data: firstName, architectName, architectFirm, onsiteHeldAt (ISO),
  //       preparingExpiresAt (ISO of when the contract is expected),
  //       qpoDealId.
  'expiry-revising-post-onsite-homeowner': ({ firstName, architectName, architectFirm, onsiteHeldAt, preparingExpiresAt, qpoDealId }) => ({
    subject: `${architectFirm || architectName} is preparing your contract`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName}</h2>
      <p>Following your on-site consultation with <strong>${architectFirm || architectName}</strong>${onsiteHeldAt ? ` on <strong>${formatDate(onsiteHeldAt)}</strong>` : ''}, you haven't requested any further changes to your QPO — so we're green-lighting <strong>${architectFirm || architectName}</strong> to send you their proposal contract.</p>
      ${infoBox(`
        <div style="font-size: 13px; color: ${COLORS.textMuted}; margin-bottom: 4px;">Proposal contract expected by</div>
        <div style="font-size: 15px; font-weight: 700; color: ${COLORS.brandDark};">${formatExpiry(preparingExpiresAt)}</div>
      `)}
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Changed your mind? You can abandon this consultation from your QPO at any time.</p>
    `),
  }),

// ── HOMEOWNER: Abandon click confirmation ──────────────
  // Fired when homeowner clicks Abandon on a post-Discovery-Held stage.
  // Agent voice — Scopify handled the release on their behalf.
  // Data: firstName, architectName, architectFirm, remainingCount, qpoDealId.
  'cta-confirm-abandon': ({ firstName, architectName, architectFirm, remainingCount, qpoDealId }) => ({
    subject: `We've released ${architectFirm || architectName} from your QPO`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Got it, ${firstName}</h2>
      <p>We've notified <strong>${architectFirm || architectName}</strong> that you're not moving forward — they've been released from your QPO.</p>
      ${remainingCount > 0
        ? `<p>You still have <strong>${remainingCount}</strong> other matched architect${remainingCount > 1 ? 's' : ''} ready to chat. Pick up wherever you'd like from your QPO.</p>
           ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}`
        : `<p>This was your last matched architect. If you'd like, we can match you with new architects in your area — start a fresh QPO and we'll route it.</p>
          ${primaryButton(NEW_QPO_URL, 'Start a New QPO')}`
      }
    `),
  }),

  // ══════════════════════════════════════════════════════════════
  // ── HOMEOWNER: Idle-QPO nurture (generated, not yet sent) ─────
  // ══════════════════════════════════════════════════════════════
  // Fired by the idle scheduler when a QPO has generated but not been
  // sent to any architect. Voice lock: warm agent voice, single CTA,
  // recovery in-platform (the QPO page). Architect-agnostic by design.

  // ── Idle nudge 1: contractor-default reframe ───────────
  // Data: firstName, qpoDealId.
  'homeowner-idle-1': ({ firstName, qpoDealId }) => ({
    subject: `Before you call a contractor, ${firstName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName} — one quick thing first</h2>
      <p>With your QPO in hand, you might be tempted to skip ahead and have a contractor quote the job. Totally normal instinct — but here's what usually trips people up.</p>
      <p>A contractor can't give you a price they'll stand behind until someone has defined exactly what's being built. Without a clear scope and drawings, that "quote" is really a guess — and guesses are where budgets climb once the work starts.</p>
      <p>That's the part an architect handles: defining the scope so a contractor can bid against something real. You've already given them a head start with your QPO. It's the difference between a number that moves and a number that holds.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Send Your QPO')}
    `),
  }),

  // ── Idle nudge 2: cost-lever upside ────────────────────
  // Data: firstName, qpoDealId.
  'homeowner-idle-2': ({ firstName, qpoDealId }) => ({
    subject: `Your QPO is a tool, not a verdict, ${firstName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Hey ${firstName} — your budget can go further</h2>
      <p>Your QPO gave you the real cost. Here's what a lot of homeowners don't realize: that number puts <strong>you</strong> in the driver's seat. It's the yardstick every architect and contractor now has to measure up to — a number you hand them, instead of one they hand you.</p>
      <p>And a good architect can help your budget go further still — phasing the work, adjusting scope, putting the spend where it actually matters for how you live. That conversation is where a project gets smarter, not just clearer.</p>
      <p>The home you've been picturing — the room the kids need, the space that finally works for your family — starts with that one meeting.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Book Your Free Consultation')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Whenever you're ready, it all starts back on your QPO.</p>
    `),
  }),


// ── ARCHITECT: Homeowner went silent on the draft ───────
  // Fired by stage-expiry-sweep.js. The architect did the work and the
  // homeowner stopped responding — say so plainly, no consolation.
  'architect-draft-abandoned': ({ homeownerName }) => ({
    subject: `${homeownerName} didn't respond to the draft`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Draft window closed</h2>
      <p><strong>${homeownerName}</strong> didn't respond to the draft agreement within the review window, so the file has closed on your dashboard.</p>
      <p>Nothing further is needed from you.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── HOMEOWNER: Contract issued, not yet signed ──────────
  // Nudge only — this beat never auto-archives. Sent once.
  'homeowner-signature-nudge': ({ firstName, cloneDealId }) => ({
    subject: 'Your agreement is ready to sign',
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Still waiting on your signature</h2>
      <p>Hi ${firstName} — your architect issued your final agreement and it's ready whenever you are.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Review & Sign')}
    `),
  }),

  // ── ARCHITECT: the contract issued without a click ──────
  // The most consequential architect email in the arc: notice that a
  // document went to a homeowner over their signature. Says plainly
  // which act triggered it and that their signature is on it. Peer
  // voice, no congratulation — this is a record, not a celebration.
  'architect-final-auto-issued': ({ homeownerName, homeownerAddress, trigger }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    const where = String(homeownerAddress || '').trim();
    return {
      subject: `Final agreement issued to ${full}`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your final agreement${where ? ` for ${where}` : ''} has issued</h2>
        <p>${trigger === 'requested'
            ? `${first} requested the final agreement, so your draft issued as it stood.`
            : `The review window closed, so your draft issued as it stood.`}</p>
        <p>It carries <strong>your signature</strong>, and the wording is now frozen — edits to your Contract tab from here will not change what ${first} is reading.</p>
        <p>${first} has 36 hours to sign. You'll hear either way.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // ── ARCHITECT: a gate refused the automatic issue ───────
  // Should be vanishingly rare — every gate here also ran at send-draft,
  // so reaching this means something changed after the draft went out.
  // Nothing is archived and no clock is running: the deal waits.
  'architect-final-blocked': ({ homeownerName, homeownerAddress, reason, finalNotice, expiresAt, timeZone }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    const where = String(homeownerAddress || '').trim();

    // TWO SENDS, ONE TEMPLATE. The sweep fires this at the moment of
    // refusal and once more at the midpoint of the blocked window, then
    // archives. The second has to read as a last call rather than a
    // repeat — an identical email arriving twice teaches the reader that
    // the first one did not matter.
    const closes = finalNotice && expiresAt ? formatExpiry(expiresAt, timeZone) : '';
    if (finalNotice) {
      return {
        subject: `Final notice — ${full}'s agreement closes${closes ? ` ${closes}` : ' shortly'}`,
        html: wrapHtml(`
          <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Last call on ${first}'s agreement${where ? ` for ${where}` : ''}</h2>
          <p>This is the second and final reminder. The agreement still cannot issue, and ${first} has been told you are finalising it.</p>
          ${reason ? infoBox(`
            <div style="font-size: 13px; color: ${COLORS.textMuted};">What is stopping it</div>
            <div style="font-size: 14px; color: ${COLORS.textDark}; margin-top: 2px;">${escapeHtml(reason)}</div>
          `) : ''}
          <p><strong>If it is still unresolved${closes ? ` ${closes}` : ''}, the file closes and ${first} is told the project did not proceed.</strong> Correct the condition above and the agreement issues on its own — you do not need to click anything.</p>
          ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
        `),
      };
    }

    return {
      subject: `Action needed — ${full}'s agreement could not issue`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${first}'s agreement${where ? ` for ${where}` : ''} did not issue</h2>
        <p>The review window closed and the agreement was due to issue, but a check on the contract itself refused it. Nothing has been sent to ${first} and nothing has been closed — the file is waiting for you.</p>
        ${reason ? infoBox(`
          <div style="font-size: 13px; color: ${COLORS.textMuted};">What stopped it</div>
          <div style="font-size: 14px; color: ${COLORS.textDark}; margin-top: 2px;">${escapeHtml(reason)}</div>
        `) : ''}
        <p>Most often this is a fee or scope that changed on your profile after the draft went out. Correct it, then issue the agreement by hand from your dashboard.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // ── ARCHITECT: the blocked window ran out ───────────────
  // Terminal. Sent once, with the archive. Deliberately not a scolding:
  // the recovery path is the whole point of saying anything at all.
  // Data: homeownerName, homeownerAddress, reason.
  'architect-blocked-archived': ({ homeownerName, homeownerAddress, reason }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    const where = String(homeownerAddress || '').trim();
    return {
      subject: `Closed — ${full}'s agreement did not issue`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${first}'s file${where ? ` for ${where}` : ''} has closed</h2>
        <p>The agreement could not issue and the window to correct it has run out, so the file is archived and ${first} has been told the project did not proceed.</p>
        ${reason ? infoBox(`
          <div style="font-size: 13px; color: ${COLORS.textMuted};">What stopped it</div>
          <div style="font-size: 14px; color: ${COLORS.textDark}; margin-top: 2px;">${escapeHtml(reason)}</div>
        `) : ''}
        <p>It is in your archive rather than gone. If you sort out what is above and ${first} still wants to build, write to support@scopifyapp.com and we will put the file back in front of them.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // ── HOMEOWNER: the contract is late ─────────────────────
  // Their review window closed and they were promised a contract. Until
  // this existed the architect was the only party told, so the side that
  // had been given a deadline heard nothing at all once it passed.
  //
  // VAGUE ON PURPOSE. The cause is the architect's to fix and naming it
  // invites the homeowner to chase a person they cannot help. No CTA that
  // asks anything of them either — there is nothing for them to do.
  // Data: firstName, cloneDealId.
  'homeowner-contract-delayed': ({ firstName, cloneDealId }) => ({
    subject: `A short delay on your contract, ${firstName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your contract is taking a little longer</h2>
      <p>Your review window has closed and your architect is putting the final version together. Nothing is wrong on your side and there is nothing you need to do.</p>
      <p>We will email you the moment it is ready to sign.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'View Your Draft')}
    `),
  }),

  // ── HOMEOWNER: it never came ────────────────────────────
  // Terminal, and the hardest email in the arc to get right. They were
  // told a contract was coming and now it is not. No blame toward the
  // architect — they may work with them again — and a real way forward:
  // the other architects who were matched are still there.
  // Data: firstName, qpoDealId.
  'homeowner-contract-abandoned': ({ firstName, qpoDealId }) => ({
    subject: `Your project did not move forward, ${firstName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">We could not get your contract finished</h2>
      <p>Your architect was not able to complete the final agreement in time, so we have closed this file rather than leave you waiting on it indefinitely. We are sorry — you did everything asked of you.</p>
      <p>Your project outline is untouched and still yours. If you would like to pick this back up, you can send it to another architect from your dashboard, and none of your scope or costs need redoing.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Open Your Project')}
    `),
  }),

  // ══════════════════════════════════════════════════════════
  // THE REVIEW-WINDOW PAIR — draft-under-review pre-expiry
  // ══════════════════════════════════════════════════════════
  // The 72-hour review is the longest window in the arc and used to run
  // in total silence. A homeowner could post real questions, receive an
  // answer they never opened, and watch the draft archive without one
  // word of warning. These two end that.
  //
  // Both state the closing time explicitly — the homeowner disclosure
  // rule, and the architect's counterpart to it.

  // ── HOMEOWNER at T-24 ───────────────────────────────────
  // Agent voice. Two states: the ball is theirs (comment or go final), or
  // they have already commented and the architect owes a reply. Saying
  // "your move" to someone who has already commented reads as not having
  // been heard, which is the opposite of what this email is for.
  'homeowner-draft-nudge': ({ firstName, architectName, architectFirm, cloneDealId, expiresAt, timeZone, awaitingArchitect }) => {
    const who = architectFirm || architectName || 'your architect';
    const when = formatExpiry(expiresAt, timeZone);
    return {
      subject: awaitingArchitect
        ? 'Your agreement is almost final'
        : 'Anything you want changed on your draft?',
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${firstName}, your draft becomes your agreement soon</h2>
        ${when ? infoBox(`
          <div style="font-size: 13px; color: ${COLORS.textMuted};">Comments close</div>
          <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark}; margin-top: 2px;">${when}</div>
        `) : ''}
        ${awaitingArchitect
          ? `<p>Your questions are with ${who} and they're due to come back to you. Worth a look at the thread — their answer may already be there.</p>
             <p>After ${when || 'the window closes'}, this becomes your final agreement. If anything you asked about is still open at that point, ${who} will follow up with you directly on it.</p>`
          : `<p>${who} has a draft agreement waiting for you. If there's anything you'd like changed, say so on the thread and they'll take a look.</p>
             <p>Happy with it as it reads? You don't need to do anything. After ${when || 'the window closes'} it becomes your final agreement automatically — or you can ask for it now.</p>`
        }
        ${primaryButton(homeownerContractUrl(cloneDealId), 'Open Your Draft')}
        <p style="font-size: 13px; color: ${COLORS.textMuted};">Nothing gets signed on your behalf — once it's final you'll have time to read it through and decide. Sign in with this email address and the last 4 digits of your cell number.</p>
      `),
    };
  },

  // ── ARCHITECT at T-12 ───────────────────────────────────
  // Peer voice. The architect's first pre-expiry warning anywhere in the
  // arc. Two states: their reply is outstanding, or the homeowner has
  // gone quiet and there is nothing to answer — in which case this is a
  // heads-up that the deal is about to close, not a task.
  'architect-draft-nudge': ({ homeownerName, homeownerAddress, expiresAt, timeZone, commentsOutstanding }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    const when = formatExpiry(expiresAt, timeZone);
    const where = String(homeownerAddress || '').trim();
    // "the time noted above" is only true while the box that notes it is
    // rendering. formatExpiry returns '' on a malformed stored value, and a
    // sentence pointing at a suppressed box is worse than a plainer one.
    const atTime = when ? 'At the time noted above' : 'When this review window closes';
    return {
      subject: commentsOutstanding
        ? `${full} is waiting on your reply — this issues as drafted soon`
        : `${full}'s draft issues as your final agreement soon`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${
          commentsOutstanding
            ? `${first} has comments for you${where ? ` regarding ${where}` : ''}`
            : `${first} has yet to comment further on your draft${where ? ` for ${where}` : ''}`
        }</h2>
        ${when ? infoBox(`
          <div style="font-size: 13px; color: ${COLORS.textMuted};">As drafted, the agreement becomes final:</div>
          <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark}; margin-top: 2px;">${when}</div>
        `) : ''}
        ${commentsOutstanding
          ? `<p>Their comments are on the thread for you to address. ${atTime}, this draft issues as the final agreement, with your signature, exactly as it stands today.</p>
             <p>Any comment response that will change <strong>scope, cost, fee or timing</strong> has to be in the draft before then. Points that don't are yours to take up with ${first} directly once it's issued.</p>`
          : `<p>Nothing is outstanding on your side. ${atTime}, this draft issues as the final agreement, with your signature, exactly as it stands today.</p>
             <p>If anything has changed since you sent it, now is the time. Otherwise there is nothing to do — and a direct note to ${first} carries further than another notification.</p>`
        }
        ${primaryButton(architectDashboardUrl(), 'Open the Thread')}
      `),
    };
  },

  // ── Fired by stage-expiry-sweep.js when a homeowner was sent a
  // scheduling link and never booked within the window. No blame, no "you
  // missed it."
  //
  // Changed 31 Oct 2026: the way back is THIS outline, not a fresh one.
  // A closed request no longer blocks sending the same outline to the
  // same architect again (send-qpo.js), and homeowners come back weeks,
  // months, even years later — so the button opens the outline, where the
  // closed card offers "Send my outline to architects" (or "Update my
  // outline" once it is more than 90 days old). The old "Start a Fresh
  // QPO" sent them through the whole calculator to reach the same place.
  // data: { firstName, qpoDealId } — qpoDealId is the SOURCE deal.
  'scheduling-window-closed': ({ firstName, qpoDealId }) => ({
    subject: 'Your consultation request has closed',
    html: wrapHtml(`
      <p style="font-size: 16px; margin: 0 0 16px;">Hi ${firstName},</p>

      <p style="font-size: 14px; margin: 0 0 16px;">
        Times were held for your consultation, and none was booked within the
        scheduling window, so this request has now closed.
      </p>

      ${infoBox(`
        <p style="font-size: 14px; margin: 0; font-weight: 600;">Your outline is still yours.</p>
        <p style="font-size: 13px; margin: 8px 0 0; color: ${COLORS.textMuted};">
          Whenever you’re ready — next week or next year — send it again from
          myScopify, to the same architect or someone new. If a few months have
          passed, you’ll update it first so the numbers reflect today’s costs.
        </p>
      `)}

      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Open Your Outline')}
    `),
  }),

  // ══════════════════════════════════════════════════════════
  // SCOPIFY TIME — booking confirmations (added Aug 3, 2026)
  // ══════════════════════════════════════════════════════════
  // Booking AUTO-CONFIRMS. Neither of these asks anyone to approve
  // anything; they are receipts. Times render in the homeowner's
  // zone, which is the architect's too in every real case — see the
  // tz-mismatch guard in get-slots.js.

  // ── HOMEOWNER: consultation booked ──────────────────────
  // Agent voice. Says the two things that reduce no-shows: it is
  // already confirmed, and here is the one lever if plans change.
  'consultation-booked-homeowner': ({ firstName, architectName, architectFirm, dateLabel, timeLabel, timeZone, qpoDealId, startAt, endAt }) => ({
    subject: `Consultation with ${architectFirm || architectName} is set`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">You're booked, ${firstName}</h2>
      <p>Your consultation with <strong>${architectFirm || architectName}</strong> is confirmed.</p>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
        <div style="font-size: 13px; color: ${COLORS.textMuted}; margin-top: 8px;">60 minutes, online — no download, no account. Your link will be on your QPO page.</div>
      `)}
      <p><strong>About the $199 hold.</strong> We've placed a $199 hold on your card for this consultation. It isn't a charge: join the call and it's released the same day. It protects the hour set aside for you and is charged only if the consultation goes unattended.</p>
      ${ctaWithCalendar(homeownerQpoUrl(qpoDealId), 'View Your QPO', homeownerCalendarEvent({ startAt, endAt }, architectFirm || architectName, qpoDealId))}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">A reminder that this is a working session, not an introduction — <strong>join from a laptop or desktop</strong>, somewhere you can sit and share a screen. You will be reading your outline together.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Need a different time? You can move it once from your QPO page, up to 24 hours before it starts. Bookings can't be cancelled — the architect is holding this hour for you.</p>
    `),
  }),

  // ── ARCHITECT: consultation booked ──────────────────────
  // Peer voice, and deliberately anonymous. IDENTITY GATE: the
  // homeowner's name and address are revealed in the consultation,
  // not before, so this payload never carries them.
  'consultation-booked-architect': ({ dateLabel, timeLabel, timeZone, startAt, endAt }) => ({
    subject: `Consultation booked — ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">A homeowner booked one of your slots</h2>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
      `)}
      <p>It's yours — no confirmation needed. Their full scope, cost band and property details are on your dashboard now. Their name and address come up in the room when you meet.</p>
      ${ctaWithCalendar(architectDashboardUrl(), 'Open Your Dashboard', architectCalendarEvent({ startAt, endAt }))}
    `),
  }),

  // ── HOMEOWNER: consultation moved ───────────────────────
  // Reschedule is atomic — the old time was replaced, never vacated.
  // Copy says "moved", not "cancelled and rebooked", because that is
  // what happened, and because it makes the one-change limit read as
  // a fact rather than a punishment.
  'consultation-moved-homeowner': ({ firstName, architectName, architectFirm, dateLabel, timeLabel, timeZone, qpoDealId, startAt, endAt }) => ({
    subject: `Your consultation has been moved to ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your new time is set, ${firstName}</h2>
      <p>Your consultation with <strong>${architectFirm || architectName}</strong> has moved. Your previous time has been released.</p>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
      `)}
      ${ctaWithCalendar(homeownerQpoUrl(qpoDealId), 'View Your QPO', homeownerCalendarEvent({ startAt, endAt }, architectFirm || architectName, qpoDealId), 'Add The New Time')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">This was your one change for this consultation, so this time is final. Your architect has it on their calendar. If you'd added the old time to yours, delete that entry.</p>
    `),
  }),

  // ── ARCHITECT: consultation moved ───────────────────────
  'consultation-moved-architect': ({ dateLabel, timeLabel, timeZone, startAt, endAt }) => ({
    subject: `Consultation moved — now ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">A booked consultation moved</h2>
      <p>The homeowner changed their time. Your original slot is back in your availability.</p>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
      `)}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">This was their only permitted change — the new time is fixed. If you'd added the old time to your calendar, delete that entry.</p>
      ${ctaWithCalendar(architectDashboardUrl(), 'Open Your Dashboard', architectCalendarEvent({ startAt, endAt }), 'Add The New Time')}
    `),
  }),

  // ══════════════════════════════════════════════════════════
  // SCOPIFY TIME — reminders and no-shows (Aug 3, 2026)
  // ══════════════════════════════════════════════════════════
  // Architect-facing templates here carry NO homeowner name. Identity
  // is revealed in the consultation, and a no-show is not a
  // consultation — so a missed meeting must not disclose what a held
  // one would have.

  // ── T-24h, homeowner. Timed against the 18-hour reschedule
  // floor: at T-24 they still have six hours in which changing
  // their time is free, so the email is useful rather than anxious.
  // holdFailed (22 Sep 2026): a reminder that says "see you tomorrow" to
  // someone whose card died would be the cruellest email here. The body
  // leads with the card instead, and the rest still follows.
  'consultation-reminder-24h': ({ firstName, architectName, architectFirm, dateLabel, timeLabel, timeZone, qpoDealId, canStillChange, holdFailed }) => ({
    // NOT "Tomorrow" — this sends at T-36h as of 22 Aug 2026, which is
    // usually the day before yesterday's tomorrow. The date is in the
    // box below; the subject only has to get it opened.
    subject: holdFailed
      ? `Action needed before your consultation`
      : `Your consultation with ${architectFirm || architectName}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${holdFailed ? `Your card needs updating, ${firstName}` : `Your consultation is coming up, ${firstName}`}</h2>
      ${holdFailed ? `<p>Before anything else: the $199 hold on your card was declined and hasn't been replaced. <strong>The hold is what opens the meeting room</strong>, and two hours before the start we give the hour back to the architect.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Update Your Card')}` : ''}
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
        <div style="font-size: 13px; color: ${COLORS.textMuted}; margin-top: 8px;">60 minutes with <strong>${architectFirm || architectName}</strong>, online.</div>
      `)}
      <p>Your join link arrives 15 minutes before the start. Nothing to install and no account to create — it opens in your browser.</p>
      <p><strong>Worth gathering before then:</strong> a property survey or plat, existing drawings, photographs of the spaces, past contractor estimates, and any HOA or historic-district paperwork. Nothing is required — but every document you have is an hour you don't spend guessing.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">And if you can, take this at a desk. You will be reading your outline and looking at maps and drawings together, which a phone cannot really do.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
      ${canStillChange
        ? `<p style="font-size: 13px; color: ${COLORS.textMuted};">Need a different time? You can still change it from your QPO page, up to 24 hours before the start.</p>`
        : `<p style="font-size: 13px; color: ${COLORS.textMuted};">This time is now fixed — your architect is holding the hour.</p>`}
    `),
  }),

  // ── T-15m, homeowner. The room is open. ─────────────────
  // holdFailed (22 Sep 2026): get-room.js refuses a homeowner whose hold
  // died, so handing them a join button here would walk them into a
  // locked door at the worst possible moment. They get the card instead.
  'consultation-joinable-homeowner': ({ firstName, architectName, architectFirm, timeLabel, timeZone, joinUrl, holdFailed, qpoDealId }) => ({
    subject: holdFailed ? `Your consultation can't open yet` : `Your consultation starts in 15 minutes`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${holdFailed ? `Update your card to join, ${firstName}` : `Time to join, ${firstName}`}</h2>
      <p>Your consultation with <strong>${architectFirm || architectName}</strong> starts at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}.${holdFailed ? ` The room won't open until the $199 hold is back on your card.` : ` The room is open now.`}</p>
      ${holdFailed
        ? primaryButton(homeownerQpoUrl(qpoDealId), 'Update Your Card')
        : primaryButton(joinUrl, 'Join Your Consultation')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">It opens in your browser — no download, no account. If your camera or microphone needs a moment, joining early gives you time to sort it.</p>
    `),
  }),

  // ── T-15m, architect. Anonymous by construction. ────────
  'consultation-joinable-architect': ({ timeLabel, timeZone, joinUrl }) => ({
    subject: `Your consultation starts in 15 minutes`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your room is open</h2>
      <p>Starting at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}. The homeowner's name and address come up in the room when you both join.</p>
      ${primaryButton(joinUrl, 'Join Consultation')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">When you leave, we'll ask one question: whether the project needs an on-site visit.</p>
    `),
  }),

  // ── Homeowner didn't show ───────────────────────────────
  // 22 Sep 2026. holdCharged is true only when the capture actually went
  // through — the email never claims a charge that didn't happen.
  // secondChanceUntil is set on a FIRST no-show, when scheduling reopens
  // for one more booking with the same architect (36 business hours).
  // Points to myScopify, not a reply: Scopify doesn't staff an inbox.
  // 22 Sep 2026. Sent when the day-before re-authorization of the $199
  // hold is DECLINED. The booking is untouched; what is broken is the
  // card. get-room.js refuses the homeowner while the hold reads
  // 'failed', so this is not a courtesy note — it is the only warning
  // before a locked door. The architect is deliberately not told.
  'hold-reauth-failed-homeowner': ({ firstName, dateLabel, timeLabel, timeZone, qpoDealId }) => ({
    subject: `Action needed before your consultation`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your card was declined, ${firstName}</h2>
      <p>Your consultation on <strong>${dateLabel} at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</strong> is still booked — nothing about the time has changed.</p>
      <p>Banks release a hold after a few days, so we tried to confirm the $199 hold on your card again, and your card was declined.</p>
      <p><strong>The hold is what opens the consultation room</strong>, so please update your card before the call. It takes a minute from your QPO page.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Update Your Card')}
    `),
  }),

  // ── Chasing a declined card (22 Sep 2026) ───────────────────
  // Follow-ups to hold-reauth-failed-homeowner, a day out and four hours
  // out. Same ask, rising urgency, and always the deadline in plain
  // words: at two hours the hour goes back to the architect.
  'hold-card-chase-homeowner': ({ firstName, architectFirm, architectName, dateLabel, timeLabel, timeZone, hoursLeft, qpoDealId }) => ({
    subject: hoursLeft <= 4
      ? `Last chance to keep your consultation`
      : `Your consultation needs a card update`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${hoursLeft <= 4 ? `A few hours left, ${firstName}` : `Your card still needs updating, ${firstName}`}</h2>
      <p>Your consultation with <strong>${architectFirm || architectName}</strong> on ${dateLabel} at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''} is still booked, but the $199 hold on your card was declined and hasn't been replaced.</p>
      <p><strong>The hold is what opens the meeting room.</strong> Two hours before the start we give the hour back to the architect, and the consultation is released.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Update Your Card')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">It takes a minute, and your time stays exactly as it is.</p>
    `),
  }),

  // ── The card was never fixed (22 Sep 2026) ──────────────────
  // The hold declined, the homeowner was emailed, and two hours before
  // the slot it still read 'failed'. The consultation is released so the
  // architect doesn't clear their desk for a door get-room.js would
  // refuse. Recorded as a homeowner no-show, which is what reopens
  // scheduling — but nothing is charged, so the email says nothing about
  // money.
  'hold-never-fixed-homeowner': ({ firstName, architectFirm, architectName, dateLabel, timeLabel, secondChanceUntil, qpoDealId }) => ({
    subject: `Your consultation was released`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">We released your consultation, ${firstName}</h2>
      <p>Your card was never updated, so the $199 hold for <strong>${dateLabel} at ${timeLabel}</strong> was never in place. We've given the hour back to <strong>${architectFirm || architectName}</strong> rather than have them wait for a call you couldn't join.</p>
      <p>Nothing was charged.</p>
      ${secondChanceUntil ? `<p>You can book once more with <strong>${architectFirm || architectName}</strong> until <strong>${secondChanceUntil}</strong>. You'll need a working card — booking places the $199 hold again.</p>` : ''}
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Book a New Time')}
    `),
  }),

  'hold-never-fixed-architect': ({ dateLabel, timeLabel, timeZone }) => ({
    subject: `Consultation released — ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your ${dateLabel} hour is free again</h2>
      <p>The homeowner didn't confirm their booking, so we released the ${dateLabel} consultation at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''} rather than leave you waiting on the call.</p>
      <p>They can book you again within the next 36 business hours. Nothing is billed for this one.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── The architect gave the hour back (22 Sep 2026) ──────────
  // Released 24h or more ahead. The homeowner is out nothing: hold
  // returned, outline straight back to scheduling, reschedule allowance
  // handed back.
  'consultation-released-homeowner': ({ firstName, architectFirm, architectName, dateLabel, timeLabel, note, qpoDealId }) => ({
    subject: `${architectFirm || architectName} had to release your consultation`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">A change of plan, ${firstName}</h2>
      <p><strong>${architectFirm || architectName}</strong> had a conflict and released your consultation on ${dateLabel} at ${timeLabel}.</p>
      ${note ? `<p style="border-left: 3px solid ${COLORS.line}; padding-left: 12px; color: ${COLORS.textMuted};">${note}</p>` : ''}
      <p><strong>Your $199 hold has been released in full</strong>, and your outline is back in scheduling. You can pick a new time with them, or send it to other architects.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Choose a New Time')}
    `),
  }),

  // feeApplies: true on the second and later release in a billing cycle,
  // false on the first, null when the counter could not be read — in
  // which case the email says nothing about money at all.
  'consultation-released-architect': ({ dateLabel, timeLabel, timeZone, feeApplies }) => ({
    subject: `You released the ${dateLabel} consultation`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Consultation released</h2>
      <p>You released the ${dateLabel} consultation at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}. The homeowner has been told, their hold is released, and they can choose a new time with you.</p>
      ${feeApplies === true ? `<p>This is your second release this billing cycle, so it carries the $199 fee on your next Scopify statement.</p>` : ''}
      ${feeApplies === false ? `<p>Your first release this billing cycle — no fee.</p>` : ''}
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  'noshow-homeowner-to-homeowner': ({ firstName, architectFirm, architectName, dateLabel, timeLabel, qpoDealId, holdCharged, secondChanceUntil }) => ({
    subject: `${architectFirm || architectName} missed you`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">We missed you, ${firstName}</h2>
      <p><strong>${architectFirm || architectName}</strong> missed you at the consultation you scheduled for ${dateLabel} at ${timeLabel}.</p>
      ${holdCharged ? `<p>As explained when you booked, an unattended consultation means we retain the $199 hold on your card.</p>` : ''}
      ${secondChanceUntil ? `<p>You can book once more with <strong>${architectFirm || architectName}</strong> until <strong>${secondChanceUntil}</strong>. Your card on file will hold $199 again for the new time.</p>` : ''}
      <p>If you'd still like to continue the consultation process through Scopify, visit myScopify for your options.</p>
      ${primaryButton(myscopifyUrl(qpoDealId), 'Open myScopify')}
    `),
  }),

  // secondChanceUntil (22 Sep 2026): the homeowner may book once more
  // with this architect until then — default yes for the architect.
  // creditApplies (29 Sep 2026): the $149 courtesy credit was recorded on
  // the architect's next statement. Standard and Special only, and only
  // when the homeowner's hold was actually captured.
  'noshow-homeowner-to-architect': ({ dateLabel, timeLabel, timeZone, secondChanceUntil, creditApplies }) => ({
    subject: `Homeowner no-show — ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">The homeowner didn't join</h2>
      <p>Nobody arrived for your ${dateLabel} consultation at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}. Your hour is yours again.</p>
      ${creditApplies ? `<p>A <strong>$149 credit</strong> goes on your next Scopify statement for the hour you held.</p>` : ''}
      ${secondChanceUntil
        ? `<p>They can book once more with you until <strong>${secondChanceUntil}</strong>. If they do, it's a regular consultation.</p>`
        : `<p>This was their second chance, so it won't reopen.</p>`}
      <p>Recorded on our side. Sorry for the wasted slot.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── Architect didn't show ───────────────────────────────
  'noshow-architect-to-homeowner': ({ firstName, architectFirm, architectName, dateLabel, timeLabel, qpoDealId }) => ({
    subject: `Your architect didn't join — we're sorry`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">That shouldn't have happened, ${firstName}</h2>
      <p>You showed up on ${dateLabel} at ${timeLabel} and <strong>${architectFirm || architectName}</strong> didn't. That's on us and on them, not on you.</p>
      <p>We've recorded it. Your outline is ready to go to a different architect whenever you are.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // feeApplies (29 Sep 2026): the $199 fee was recorded on the next
  // statement. Standard and Special only.
  'noshow-architect-to-architect': ({ dateLabel, timeLabel, timeZone, feeApplies }) => ({
    subject: `You missed a consultation — ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">A homeowner waited for you</h2>
      <p>Your ${dateLabel} consultation at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''} went ahead without you. They joined; you didn't.</p>
      ${feeApplies ? `<p>A missed consultation carries a <strong>$199 fee</strong> on your next Scopify statement. Releasing a consultation 24 hours or more ahead has no fee the first time in a billing cycle.</p>` : ''}
      <p>If something went wrong on your end, write to support@scopifyapp.com and we'll look at it. If your week is full, pause new requests from your profile rather than letting slots sit.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── Neither showed ──────────────────────────────────────
  'noshow-both-to-homeowner': ({ firstName, architectFirm, architectName, dateLabel, timeLabel, qpoDealId }) => ({
    subject: `Your consultation didn't happen`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Nobody made it, ${firstName}</h2>
      <p>Neither you nor <strong>${architectFirm || architectName}</strong> joined on ${dateLabel} at ${timeLabel}.</p>
      <p>If you'd still like to speak with an architect about this project, your outline is still yours to send.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  'noshow-both-to-architect': ({ dateLabel, timeLabel, timeZone }) => ({
    subject: `Consultation didn't happen — ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Neither party joined</h2>
      <p>Your ${dateLabel} slot at ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''} went unused by both sides. Recorded, and no consultation is counted.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ══════════════════════════════════════════════════════════
  // ON-SITE VISITS
  //
  // The homeowner picks a site-visit date in the same session they
  // book the consultation, before anyone knows whether the visit is
  // needed. The architect settles that at the end of the call. So
  // there are two outcomes to announce, and then — only if it is
  // going ahead — a reminder ladder.
  //
  // The ladder is three touches, not the consultation's two. A video
  // call fails because someone DECIDES not to join; a site visit
  // fails because someone FORGETS to be somewhere. Different failure,
  // different cadence.
  // ══════════════════════════════════════════════════════════

  // ── Architect confirmed the visit is needed ──────────────
  'onsite-confirmed': ({ firstName, architectName, architectFirm, dateLabel, timeLabel, timeZone, qpoDealId }) => ({
    subject: `Site visit confirmed — ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${architectFirm || architectName} would like to walk your home</h2>
      <p>${firstName}, your consultation covered enough that ${architectName} wants to see the spaces in person. The time you chose when you booked is confirmed.</p>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
        <div style="font-size: 13px; color: ${COLORS.textMuted}; margin-top: 8px;">At your home, with <strong>${architectFirm || architectName}</strong>.</div>
      `)}
      <p><strong>Please be there.</strong> ${architectName} is setting aside the drive as well as the hour, and a visit nobody answers the door for costs an architect most of a working day.</p>
      <p>Can't make it? Tell us at least 24 hours ahead from your QPO page and there's no penalty.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── Architect decided no visit is needed ─────────────────
  // Sent the same day. The date is erased on our side the moment the
  // architect answers; if we don't say so, it stays on the
  // homeowner's calendar and becomes a phantom appointment.
  'onsite-not-needed': ({ firstName, architectName, architectFirm, dateLabel, qpoDealId }) => ({
    subject: `No site visit needed`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">No site visit needed, ${firstName}</h2>
      <p>${architectFirm || architectName} has everything required from your consultation, so the visit you'd held for <strong>${dateLabel}</strong> won't be going ahead.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">You can take it off your calendar. No hold was placed for it, and nothing is owed.</p>
      <p>${architectName} is working on your proposal now — you'll hear from us as soon as it's ready.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── Ladder 1 of 3: two business days out, 9am local ──────
  'onsite-reminder-2d': ({ firstName, architectName, architectFirm, dateLabel, timeLabel, timeZone, qpoDealId }) => ({
    subject: `Site visit ${dateLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your site visit is coming up, ${firstName}</h2>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
        <div style="font-size: 13px; color: ${COLORS.textMuted}; margin-top: 8px;">At your home, with <strong>${architectFirm || architectName}</strong>.</div>
      `)}
      <p><strong>Worth doing beforehand:</strong> clear access to the areas being discussed, including attics, basements, and crawl spaces. Have any survey, plat, or existing drawings out. If there's a pet who'd rather not meet a stranger, plan for that.</p>
      <p>Someone over 18 needs to be home for the whole visit.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Need to change it? You can, up to 24 hours before, from your QPO page.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── Ladder 2 of 3: evening before, 7pm local ─────────────
  'onsite-reminder-eve': ({ firstName, architectName, architectFirm, timeLabel, timeZone, qpoDealId }) => ({
    subject: `Site visit tomorrow at ${timeLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Tomorrow, ${firstName}</h2>
      <p><strong>${architectFirm || architectName}</strong> arrives at <strong>${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</strong>.</p>
      <p>They're travelling to you, so if anything has changed, tonight is the time to say so — after this, a cancellation means someone has already made the trip.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── Ladder 2 of 3: same evening, to the ARCHITECT ────────
  // Carries the address and the mobile, and says the reminder ladder
  // ran. Someone deciding whether to commit an hour of driving is
  // owed the knowledge that the homeowner has been told twice.
  'onsite-reminder-eve-architect': ({ homeownerName, homeownerAddress, homeownerPhone, dateLabel, timeLabel, timeZone }) => ({
    subject: `Site visit tomorrow — ${timeLabel}`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Site visit tomorrow</h2>
      ${infoBox(`
        <div style="font-size: 15px; font-weight: 600; color: ${COLORS.brandDark};">${dateLabel} · ${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</div>
        <div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 6px;">${homeownerName}</div>
        ${homeownerAddress ? `<div style="font-size: 14px; color: ${COLORS.brandMid};">${homeownerAddress}</div>` : ''}
        ${homeownerPhone ? `<div style="font-size: 14px; color: ${COLORS.brandMid}; margin-top: 4px;">${homeownerPhone}</div>` : ''}
      `)}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">They've had two reminders from us and get a third 90 minutes beforehand. If they need to cancel without penalty, tonight is their last window.</p>
      ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
    `),
  }),

  // ── Ladder 3 of 3: T-90 minutes ──────────────────────────
  // The one that catches a genuine forget while there is still time
  // to say so — the homeowner is awake, and the architect has not yet
  // left. Single question, single answer.
  'onsite-reminder-90m': ({ firstName, architectName, architectFirm, timeLabel, timeZone, qpoDealId }) => ({
    subject: `Site visit in 90 minutes`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">In about 90 minutes, ${firstName}</h2>
      <p><strong>${architectFirm || architectName}</strong> is due at <strong>${timeLabel}${tzShort(timeZone) ? ' ' + tzShort(timeZone) : ''}</strong>, and is about to set off.</p>
      <p><strong>If you're not going to be there, tell us now.</strong> A message in the next few minutes saves a wasted journey. After they've left, it can't.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── Halfway through the 36-hour scheduling window ────────
  // The window is 36 business hours and had one nudge, at T-12. The
  // pre-QPO idle ladder gives four touches to a homeowner with
  // nothing at stake; this one has a real architect holding real
  // slots and got one. This is the second.
  //
  // It carries the forward-looking disclosure — the last comfortable
  // moment to say what booking involves before they do it.
  // ══════════════════════════════════════════════════════════
  // AUTO-ADVANCE PATHS
  //
  // These fire when a stage clock runs out and the system moves the
  // deal on by itself. Every call site is wrapped in try/catch that
  // logs and continues, so a missing template here does NOT stop the
  // transition — the deal advances and the person it happened to is
  // simply never told. That is the worst possible failure shape, and
  // it is why these are worth having even though nothing crashes
  // without them.
  //
  // Voice rule throughout: the system did something, and it says so
  // plainly. It never blames the party being written to, and it never
  // blames the OTHER party to the party being written to — the
  // homeowner does not need to know the architect ran out of time.
  // ══════════════════════════════════════════════════════════

  // ── preparing-draft expired → draft auto-sent ────────────
  // Homeowner side. From here it is indistinguishable from a draft the
  // architect sent deliberately, and it should read that way.
  'homeowner-draft-auto-sent': ({ firstName, cloneDealId, qpoDealId }) => ({
    subject: `Your draft agreement is ready`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your draft agreement is ready, ${firstName}</h2>
      <p>The draft covering your project is now yours to read. Take it properly — scope, fee, and what happens in what order are all in there, and this is the stage where questions are cheap.</p>
      <p>Anything you want changed, say so in the draft itself. Comments go straight to your architect, and there is no limit on rounds.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Read Your Draft Agreement')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">If the review window closes with no comments from you, the agreement issues as it stands.</p>
    `),
  }),

  // ── Same event, architect side ───────────────────────────
  // Their own deadline passed, so this is direct. The consequence that
  // matters is that the Contract tab no longer changes what the
  // homeowner is reading.
  'architect-draft-auto-sent': ({ homeownerName, cloneDealId }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    return {
      subject: `Draft sent to ${full}`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your drafting window closed</h2>
        <p>The draft issued to ${first} as it stood. Nothing was held back and nothing was added.</p>
        <p>${first} is reading it now and can comment on any section. You'll hear as soon as they do.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // ── draft-under-review expired, gates met → final issued ─
  // Homeowner side. The counterpart, architect-final-auto-issued,
  // already exists. The clock is the point: 36 hours to sign.
  'homeowner-final-contract-issued': ({ firstName, cloneDealId }) => ({
    subject: `Your final agreement is ready to sign`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your agreement is ready to sign, ${firstName}</h2>
      <p>The review window has closed and your architect's final agreement has issued. It carries their signature already, and the wording is now fixed.</p>
      <p><strong>You have 36 hours to sign.</strong> If that passes without a signature, the agreement closes and your architect is released to other work.</p>
      ${primaryButton(homeownerContractUrl(cloneDealId), 'Read and Sign')}
      <p style="font-size: 13px; color: ${COLORS.textMuted};">Read it before you sign. If something in it is wrong, tell your architect rather than signing and sorting it out later.</p>
    `),
  }),

  // ── awaiting-signature expired → archived ────────────────
  // Nothing is being sold here. The homeowner let it lapse; the useful
  // thing is that the work they did is not gone.
  'homeowner-signature-expired': ({ firstName, cloneDealId }) => ({
    subject: `Your agreement has closed`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">The signature window has closed, ${firstName}</h2>
      <p>Your agreement went unsigned, so it has closed and your architect is released to other projects. Nothing is owed.</p>
      <p>Your Qualified Project Outline is still yours. The scope, the costs, and everything you worked out are unchanged, and you can take them to any architect whenever you're ready.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">If the timing simply went wrong, start a new outline when it suits you — you won't be starting from nothing.</p>
    `),
  }),

  // ── Same event, architect side. Short by design. ─────────
  'architect-signature-expired': ({ homeownerName }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    return {
      subject: `${full} did not sign`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Signature window closed</h2>
        <p>${first} did not sign within the window, so the agreement has closed and the project has moved to your Archive. You are released.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // ── Review window closed but the final CANNOT issue ──────
  // canAutoIssueFinal() refused: a dirty draft, a missing fee rate or
  // payment URL, or comments left undispositioned. All architect-side.
  //
  // So the homeowner is told nothing about the cause. They are told
  // the truth — it is with their architect — without being handed a
  // grievance to carry into the relationship.
  'homeowner-contract-stalled': ({ firstName, qpoDealId }) => ({
    subject: `Your agreement is being finalised`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Still with your architect, ${firstName}</h2>
      <p>Your agreement needs a last pass from your architect before it can issue for signature. They've been notified and it's with them now.</p>
      <p>Nothing is required from you, and nothing you've done is holding it up. We'll email the moment it's ready to sign.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'View Your QPO')}
    `),
  }),

  // ── Same event, architect side. This one has to be blunt. ─
  // The homeowner is waiting on something only this architect can
  // clear, and the deal will sit here until they do.
  'architect-contract-stalled': ({ homeownerName, cloneDealId }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    return {
      subject: `Action needed — ${full}'s agreement cannot issue`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${first}'s agreement is stuck</h2>
        <p>The review window closed, but the final agreement could not issue automatically. Something in your Contract tab still needs you.</p>
        ${infoBox(`
          <div style="font-size: 13px; color: ${COLORS.brandMid}; line-height: 1.7;">
            Usually one of these:<br>
            • unsaved edits still open on the draft<br>
            • no fee rate set<br>
            • no payment link on the agreement<br>
            • homeowner comments not yet answered
          </div>
        `)}
        <p>${first} has been told it is being finalised, and they've been asked for nothing. It will stay here until you clear it.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  'scheduling-halfway': ({ firstName, architectName, architectFirm, expiryLabel, hoursLeft, qpoDealId }) => ({
    subject: `Still time to pick your consultation`,
    html: wrapHtml(`
      <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">Your architect is waiting, ${firstName}</h2>
      <p><strong>${architectFirm || architectName}</strong> accepted your project and is holding time for you. You have until <strong>${expiryLabel}</strong> to choose a slot — about <strong>${hoursLeft} business hours</strong> from now.</p>
      <p>Booking earlier also means more to choose from: the available times were set when ${architectName} accepted, and they don't refill.</p>
      <p><strong>What booking involves.</strong> You'll pick a 60-minute video consultation, then a time in the five business days after it when ${architectName} could walk your home if the project needs it. We place a <strong>$199 hold</strong> at booking — not a charge — released when you attend.</p>
      <p style="font-size: 13px; color: ${COLORS.textMuted};">If you're waiting to feel more certain before you book: in our experience that feeling doesn't arrive from waiting. It arrives from the consultation.</p>
      ${primaryButton(homeownerQpoUrl(qpoDealId), 'Choose Your Time')}
    `),
  }),

  // ══ HOMEOWNER LIGHTS (3 Nov 2026) ═══════════════════════════
  // The architect never sees the homeowner's 1–10 score: only the light
  // and, on yellow and red, the reason the homeowner picked.
  'architect-light': ({ homeownerName, light, reason, note, auto }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    const color = light === 'green' ? 'green' : light === 'red' ? 'red' : 'yellow';
    // Coordinated colour (3 Nov 2026): a dot before the name, and the box
    // behind the reason tinted to match. Same values as LIGHT_DOT and
    // LIGHT_TINT in the OS card (app.jsx).
    const DOT = { green: '#2E9E5B', yellow: '#D9A520', red: '#C0392B' }[color];
    const TINT = { green: '#E8F5EC', yellow: '#FDF3D0', red: '#FBE4E6' }[color];
    const heading = `<span style="display: inline-block; width: 12px; height: 12px; border-radius: 50%; background: ${DOT}; margin-right: 8px; vertical-align: 1px;"></span>${full} is ${color}-lighting you to prepare a draft contract`;
    // reason: the architect-facing line from set-light.js, never the
    // homeowner's option wording. note: their own words, shown apart.
    const why = (color !== 'green' && (reason || note)) ? `
      <div style="background: ${TINT}; border-radius: 6px; padding: 14px 18px; margin: 16px 0;">
        ${reason ? `<div style="font-size: 14px; color: ${COLORS.textDark}; font-style: italic;">&ldquo;${escapeHtml(reason)}&rdquo;</div>` : ''}
        ${note ? `<div style="font-size: 13px; color: ${COLORS.textMuted}; margin-top: ${reason ? '8px' : '0'};">In their words: ${escapeHtml(note)}</div>` : ''}
      </div>` : '';
    const body = color === 'green'
      ? `<p>Your drafting window is running. Everything from the consultation is on your dashboard.</p>`
      : color === 'yellow'
        ? `${auto ? `<p>${first} didn't answer within 24 hours of the consultation, so it counts as a yellow light.</p>` : why}
           <p>Choose <strong>Pursue</strong> or <strong>Pass</strong> on the consultation card.</p>
           <p style="font-size: 13px; color: ${COLORS.textMuted};">Pursue: the consultation is billed like any other, and your drafting window restarts from that click. Pass: it closes with no charge, and ${first} is told. If you don't choose before your drafting window closes, it closes as a Pass.</p>`
        : `${why}
           <p>There is no charge for this consultation, and the file closes when your drafting window does.</p>
           <p style="font-size: 13px; color: ${COLORS.textMuted};">If you think it's still worth a draft, <strong>Pursue anyway</strong> is on the consultation card. Pursuing bills the consultation like any other.</p>`;
    return {
      subject: `${first} is ${color}-lighting a draft contract`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${heading}</h2>
        ${body}
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // The drafting window closed on a yellow or red with no Pursue.
  'architect-light-closed': ({ homeownerName, light }) => {
    const full = titleName(homeownerName) || 'Your homeowner';
    const first = full.split(' ')[0];
    return {
      subject: `Closed: ${full}'s consultation`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">${first}'s consultation closed as a Pass</h2>
        <p>Your drafting window closed without a Pursue on ${first}'s ${light === 'red' ? 'red' : 'yellow'} light, so the file closed. There is no charge for it, and ${first} has been told.</p>
        ${primaryButton(architectDashboardUrl(), 'Open Your Dashboard')}
      `),
    };
  },

  // One reminder, two business hours after the call.
  'homeowner-light-reminder': ({ firstName, architectName, architectFirm, qpoDealId }) => {
    const who = architectName || architectFirm || 'your architect';
    return {
      subject: `How did your consultation go?`,
      html: wrapHtml(`
        <h2 style="font-size: 18px; color: ${COLORS.brandDark}; margin: 0 0 12px; text-wrap: balance;">How did your consultation go${firstName ? `, ${firstName}` : ''}?</h2>
        <p>To help improve Scopify's service for its users, we would like to ask you about your consultation with <strong>${architectFirm || who}</strong>: how ready are you to take the next step with them?</p>
        <p>It takes a few seconds.</p>
        ${primaryButton(homeownerQpoUrl(qpoDealId), 'Answer On Your QPO Page')}
      `),
    };
  },

};

// ══════════════════════════════════════════════════════════════
// WHITE LABEL LINKS (30 Oct 2026)
// ══════════════════════════════════════════════════════════════
// A homeowner who started on an architect's own subdomain
// (scopify.sweebearchitecture.com) gets links back to THAT subdomain, not
// app.scopifyapp.com. Both serve the same files, but sign-in is stored
// per domain, and a homeowner who came from the architect's website
// should stay on it.
//
// Done here, once, after the template is built, so no template and no
// caller had to change: every app.scopifyapp.com (and beta.) link in a
// HOMEOWNER email ('h' in NO_REPLY) is rewritten to the host's domain.
// Architect emails are never touched.
//
// Which domain: data.hostDomain when the caller knows it (generate-report
// passes it for the welcome email, because HubSpot search lags a fresh
// write), otherwise the host stamped on the homeowner's most recent
// White Label deal. Any failure leaves the links exactly as built.
//
// Self-contained on purpose: this is a mirror file, and white-label.js
// exists only in the Calculator Backend.
const WL_LINK_HOSTS = /https:\/\/(app|beta)\.scopifyapp\.com/g;
const wlDomainCache = new Map();
const WL_CACHE_MS = 5 * 60 * 1000;

async function whiteLabelDomainFor(email) {
  const key = String(email || '').toLowerCase().trim();
  // Raw fetch, NOT @hubspot/api-client (31 Oct 2026). This file is a mirror,
  // and the Scopify OS site's package.json has no HubSpot SDK — a require()
  // here, even inside this function, failed the OS bundle at deploy.
  // Only the developer-portal token is read. HUBSPOT_ACCESS_TOKEN and
  // HUBSPOT_TOKEN are the live connector and are ignored. sandbox-fake has
  // no portal, so there is no domain to look up.
  const { sandboxToken, crmMode } = require('../../../../crm-target.cjs');
  const token = crmMode() === 'sandbox' ? sandboxToken() : '';
  if (!key || !token) return null;
  const hit = wlDomainCache.get(key);
  if (hit && Date.now() - hit.at < WL_CACHE_MS) return hit.value;
  let value = null;
  try {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const sr = await fetch('https://api.hubapi.com/crm/v3/objects/deals/search', {
      method: 'POST', headers,
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: 'qpo_homeowner_email', operator: 'EQ', value: key },
          { propertyName: 'qpo_host_architect_id', operator: 'HAS_PROPERTY' },
        ] }],
        properties: ['qpo_host_architect_id'],
        sorts: [{ propertyName: 'hs_lastmodifieddate', direction: 'DESCENDING' }],
        limit: 1,
      }),
    });
    if (!sr.ok) throw new Error('deal search ' + sr.status);
    const res = await sr.json();
    const hostId = res.results && res.results[0] && res.results[0].properties.qpo_host_architect_id;
    if (hostId) {
      const cr = await fetch(
        `https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(String(hostId))}?properties=scopify_white_label_domain`,
        { headers });
      if (!cr.ok) throw new Error('contact read ' + cr.status);
      const c = await cr.json();
      const d = String((c.properties || {}).scopify_white_label_domain || '').toLowerCase().trim();
      if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) value = d;
    }
  } catch (e) {
    console.error('send-notification: White Label lookup failed — links unchanged:', e.message);
    return null;
  }
  wlDomainCache.set(key, { at: Date.now(), value });
  return value;
}

async function applyWhiteLabelLinks(type, to, data, html) {
  const entry = NO_REPLY[type];
  if (!entry || entry[0] !== 'h') return html;
  let domain = data && data.hostDomain ? String(data.hostDomain).toLowerCase().trim() : '';
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) domain = await whiteLabelDomainFor(to);
  if (!domain) return html;
  return html.replace(WL_LINK_HOSTS, 'https://' + domain);
}

// ══════════════════════════════════════════════════════════════
// SEND
// ══════════════════════════════════════════════════════════════

async function sendNotification(type, to, data) {
  const templateFn = templates[type];
  if (!templateFn) {
    console.error(`Unknown notification type: ${type}`);
    return;
  }

  // Templates are synchronous, so the wrapper sees the right type.
  currentTemplate = type;
  let built;
  try {
    built = templateFn(data);
  } finally {
    currentTemplate = null;
  }
  const { subject } = built;
  const html = await applyWhiteLabelLinks(type, to, data || {}, built.html);

  try {
    const { sendMail } = require('../../../../mailer.cjs');
    await sendMail({
      from: `"Scopify" <${process.env.EMAIL_USER || 'noreply@example.com'}>`,
      // No-reply (3 Oct 2026): noreply@ deliberately does not exist, so a
      // reply bounces instead of starting a conversation outside the app.
      // Set explicitly so replies never fall back to the send account.
      // Every template ends with where to go instead (noReplyLine above).
      replyTo: 'noreply@scopifyapp.com',
      to,
      bcc: BCC_ADDRESS,
      subject,
      html,
      template: type,
    });
    console.log(`Notification queued (${type}): mailer mode ${process.env.SCOPIFY_MAILER || 'outbox'}.`);
  } catch (err) {
    console.error(`Notification failed (${type}):`, err.message);
    // Don't throw — notifications should never block the main flow
  }
}

function renderTemplate(type, data) {
  const templateFn = templates[type];
  if (!templateFn) throw new Error(`Unknown notification type: ${type}`);
  currentTemplate = type;
  try { return templateFn(data || {}); }
  finally { currentTemplate = null; }
}

function listTemplateNames() {
  return Object.keys(templates);
}

module.exports = { sendNotification, renderTemplate, listTemplateNames };