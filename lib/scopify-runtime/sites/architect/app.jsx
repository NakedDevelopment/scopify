// ══════════════════════════════════════════════════════════════
// SCOPIFY OS — Architect Dashboard
// ══════════════════════════════════════════════════════════════
// Includes: sign-up flow, editable profile with required fields,
// inbox gating until profile complete, auto-scheduling on accept,
// updated status labels, countdown/competition badges.
// hero billboard above the sign-up card (May 2026).
// ══════════════════════════════════════════════════════════════

const { useState, useEffect } = React;

// ══════════════════════════════════════
// SCOPIFY BRAND
// ══════════════════════════════════════
const S = {
  green: "#094427", greenLight: "#0d5c38", greenPale: "#effafc",
  greenDark: "#063018", greenMuted: "#687f8f",
  cream: "transparent", white: "#FFFFFF", offWhite: "#F8F6F2",
  dark: "#1A1A1A", body: "#2A2A2A", muted: "#888", light: "#B0AAA0",
  border: "#E4E0D8", borderLight: "#EDE9E2",
  accent: "#129788", accentBg: "#effafc",
  amber: "#b88500", amberLight: "#129788",
  urgent: "#802926", urgentBg: "#fde9e7",
};


// ══════════════════════════════════════
// LEGAL DOCUMENTS
// ══════════════════════════════════════
// Each legal document lives ONCE. The Architect Terms are OS's own
// document and sit in the OS root (architect-terms.html): licence, fees and
// billing, consultations, obligations. The homeowner Terms & Conditions and
// the shared Privacy Notice live in the calculator repo root. Privacy §2
// and §6 cover Service Providers and what architects see, and when.
//
// DO NOT COPY THEM INTO THE OS ROOT. Mirror files are this codebase's
// chronic failure — send-notification.js, stage-config.js, and qpo.html,
// which silently missed an entire August patch. Two divergent copies of
// a legal document means enforcing terms nobody was shown.
//
// LEGAL_BASE is the one switch for where the Privacy Notice lives. It
// points at app.scopifyapp.com, the calculator site (1 Oct 2026; was
// beta.scopifyapp.com). Every privacy link in this file reads LEGAL.privacy,
// so a future move (e.g. to the apex, once it stops serving the HubSpot
// CMS page) is this one line and nothing else.
const LEGAL_BASE = "https://app.scopifyapp.com";
const LEGAL = {
  privacy: LEGAL_BASE + "/privacy-policy",
  terms:   "/architect-terms",   // OS root, same site
};

// Stamped onto the contact at acceptance. Bump this when the Architect
// Terms change materially and every architect re-accepts on next sign-up;
// existing contacts are compared server-side.
const TERMS_VERSION = "2026-09-30";

// ══════════════════════════════════════
// STATUS MAP
// ══════════════════════════════════════
const STATUS = {
  "consultation-requested": { label: "Reviewing",              color: S.amber,      bg: S.accentBg,  step: 0 },
  "purchased":              { label: "Accepted",               color: S.greenLight, bg: S.greenPale, step: 1 },
  "scheduling":             { label: "Scheduling",             color: S.greenLight, bg: S.greenPale, step: 2 },
  "confirmed":              { label: "Consultation Confirmed", color: S.green,      bg: S.greenPale, step: 3 },
  "completed":              { label: "Completed",              color: S.muted,      bg: S.offWhite,  step: 4 },
  "converted":              { label: "Signed",                 color: S.green,      bg: S.greenPale, step: 5 },
  "declined":               { label: "Declined",               color: S.urgent,     bg: S.urgentBg,  step: -1 },
  "archived":               { label: "Archived",               color: S.light,      bg: S.offWhite,  step: -1 },
};

// Archive reason options — used in dismiss flow
const ARCHIVE_REASONS_PRE_COMMIT = [
  { value: "Not a good fit",          label: "Not a Good Fit" },
  // Added once the full QPO became readable BEFORE accepting. Distinct
  // from "Not a Good Fit": that one is about the architect's practice,
  // this one is about the project not needing an architect at all — the
  // single most useful decline signal Scopify can collect, because it
  // says the funnel qualified someone who should never have reached one.
  { value: "Project does not require an architect", label: "Project Doesn't Require an Architect" },
  { value: "Too many active projects", label: "Too Many Active Projects" },
  { value: "Out of my service area",   label: "Out of My Service Area" },
];
const ARCHIVE_REASONS_POST_COMMIT = [
  { value: "Homeowner non-responsive",       label: "Homeowner Non-Responsive" },
  { value: "Homeowner ended project",        label: "Homeowner Ended Project" },
  { value: "Walked away after consultation", label: "Walked Away After Consultation" },
  { value: "Project deemed infeasible",      label: "Project Deemed Infeasible" },
];

// NOTE: qpo_archive_reason carries an INVERTED convention in HubSpot — the
// option VALUE is the sentence, the LABEL is the key. Writes must send the
// sentence; see LOST_TO_ANOTHER_REASON in update-qpo.js. No read site here
// needs it anymore: archived deals never reach the active array at all.

// Firm initials for the account avatar. "Sweebe Architecture" -> "SA".
// Connectors are skipped so "Smith and Jones Architects" reads "SJ", not
// "SA". Falls back to the architect's own name, then to a neutral glyph.
const INITIAL_SKIP = new Set(["and", "of", "the", "for", "&", "+"]);

function firmInitials(firm, personName) {
  const source = (firm && firm.trim()) || (personName && personName.trim()) || "";
  if (!source) return "\u00B7";

  const words = source
    .split(/[\s,._\-/]+/)
    .map(w => w.replace(/[^A-Za-z0-9&+]/g, ""))
    .filter(w => w.length > 0 && !INITIAL_SKIP.has(w.toLowerCase()));

  if (words.length === 0) return source.charAt(0).toUpperCase();
  if (words.length === 1) return words[0].charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
}

// Parse a HubSpot date value into a LOCAL calendar date.
//
// qpo_consult_date is a `date` property: HubSpot returns "YYYY-MM-DD" and
// stores midnight UTC. new Date("2026-07-23") parses that as UTC midnight,
// so toLocaleDateString() in any western timezone renders the day BEFORE —
// a 7/23 consult displayed as Jul 22. Build the date from its parts instead
// so the calendar day is preserved regardless of the viewer's zone.
// Short "May 29" label for the client-card timeline pills. Uses
// parseCalendarDate so a midnight-UTC date prop doesn't render the prior day.
function pillDate(v) {
  const d = parseCalendarDate(v);
  if (!d || isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function parseCalendarDate(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  if (/^\d+$/.test(s)) {
    // Epoch ms, written as midnight UTC — read the UTC parts back out.
    const d = new Date(Number(s));
    if (isNaN(d.getTime())) return null;
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}


// Module-scope so every card can use them. `money` was duplicated
// identically inside ScopeEditor and DraftStatusPanel; those copies
// are removed below rather than left to drift.
const money = n => '$' + (Number(n) || 0).toLocaleString('en-US');
// $12,721,706 -> "$12.7M". Construction totals run to eight figures and the
// full number swamps the card it sits on.
const shortMoney = n => {
  const v = Number(n) || 0;
  if (v >= 1e6) return '$' + (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
  return '$' + v.toLocaleString('en-US');
};

// "Wed, Aug 5" from a legacy qpo_consult_date. Matches the shape
// get-qpos.js produces for Scopify Time bookings so the two branches
// of the scheduled pill read identically.
function fmtShortDate(v) {
  const d = parseCalendarDate(v);
  if (!d) return "";
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// Maps qpo_status + qpo_archive_reason to architect-facing outcome copy.
// Used by the Archive tab. Direct, peer-to-peer voice — no shame, no spin.
function outcomeLabel(qpo) {
  if (qpo.status === 'converted') return { label: '🎉 Signed', win: true };
  if (qpo.status === 'declined') return { label: 'You declined', win: false };
  const r = qpo.archiveReason || '';
  const map = {
    'homeowner-chose-another': 'Homeowner chose another architect',
    'not-a-fit': 'Not a fit',
    'overloaded': 'You were too busy',
    'out-of-area': 'Out of your area',
    'non-responsive': 'Homeowner non-responsive',
    'homeowner-ended': 'Homeowner ended project',
    'walked-away': 'Homeowner walked away',
    'auto-expired-routing': "You didn't respond in time",
    'auto-expired-scheduling-discovery': "Homeowner didn't schedule Discovery",
    'auto-expired-revising-qpo-post-discovery': 'Homeowner went silent post-Discovery',
    'auto-expired-scheduling-onsite': "Homeowner didn't schedule on-site",
    'auto-expired-revising-qpo-post-onsite': 'Homeowner went silent post-on-site',
    'auto-expired-preparing-contract': 'You missed the contract window',
    'auto-expired-contract-sent': "Homeowner didn't sign",
  };
  return { label: map[r] || r || 'Archived', win: false };
}

// Workflow stage options (architect-facing).
// SOURCED FROM stage-config.js — index.html loads it as window.StageConfig
// before this file, so the seven-beat arc lives in exactly one place. The
// old hardcoded nine-stage array is gone; it silently drifted out of sync
// with STAGE_CONFIG on Jul 23 and kept offering retired stages for a day.
//
// STAGE_FALLBACK only fires if that script tag fails to load. Keep it in
// sync with STAGE_CONFIG's seven beats, or delete it and let the dropdown
// fail loudly — the current choice is a populated dropdown over a blank one.
const STAGE_FALLBACK = [
  { value: "scheduling-discovery",   label: "Scheduling Discovery"   },
  { value: "scheduled-discovery",    label: "Scheduled Discovery"    },
  { value: "preparing-draft",        label: "Preparing Draft"        },
  { value: "draft-under-review",     label: "Draft Under Review"     },
  { value: "issuing-final-contract", label: "Issuing Final Contract" },
  { value: "awaiting-signature",     label: "Contract Issued"        },
  { value: "client-converted",       label: "Client Converted"       },
];

const SC = (typeof window !== 'undefined' && window.StageConfig) || null;

const CONSULTATION_STAGES =
  (SC && typeof SC.getStageOptions === 'function')
    ? SC.getStageOptions()
    : STAGE_FALLBACK;

    // Stages whose exit is owned by an action, not the architect. The dropdown
// renders read-only here so a human can't fake a transition the system is
// responsible for producing. Add 'draft-under-review' and 'awaiting-signature'
// when the beta contract page ships — both are homeowner-driven.
const LOCKED_STAGES = [
  'preparing-draft',
  'issuing-final-contract',
  'client-converted',
];

// Map a stored stage key onto a current one. Deals written under the old
// nine-stage model carry retired keys; without this the <select> gets a
// value matching no <option> and renders blank. Returns '' for unknown
// keys so the caller's status-based fallback takes over.
function resolveStage(key) {
  if (!key) return '';
  if (SC && typeof SC.resolveStageKey === 'function') {
    return SC.resolveStageKey(key) || '';
  }
  return CONSULTATION_STAGES.some(s => s.value === key) ? key : '';
}

// ══════════════════════════════════════
// HELPERS
// ══════════════════════════════════════
function formatCurrency(n) {
  return "$" + n.toLocaleString("en-US");
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

// A countdown that changes once an hour reads as broken — which is
// exactly how the old whole-hours version looked on a card someone
// stared at. Minutes are the smallest unit that makes a multi-hour
// clock feel alive; seconds only earn their place in the last hour.
function timeLeft(expiresAt, at) {
  if (!expiresAt) return null;
  const now = at || Date.now();
  const diff = new Date(expiresAt).getTime() - now;
  if (diff <= 0) return { unit: 'expired', text: '' };

  if (diff >= 48 * 3600 * 1000) {
    const d = Math.ceil(diff / 86400000);
    return { unit: 'day', text: `${d} day${d > 1 ? 's' : ''}` };
  }

  const totalMin = Math.floor(diff / 60000);
  if (totalMin >= 60) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return { unit: 'hour', text: `${h}h ${String(m).padStart(2, '0')}m` };
  }

  const totalSec = Math.floor(diff / 1000);
  return {
    unit: 'minute',
    text: `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`,
  };
}

function capName(fullName) {
  if (!fullName) return fullName;
  return String(fullName).trim().split(/\s+/)
    .map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : w)
    .join(' ');
}

function maskName(fullName, status) {
  if (!fullName) return "Homeowner";
  fullName = capName(fullName);
  const isPurchased = STATUS[status]?.step >= 1;
  if (isPurchased) return fullName;
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return parts[0];
  return parts[0] + " " + parts[parts.length - 1][0] + ".";
}

// ── Returning homeowner chip (31 Oct 2026) ─────────────────
// This homeowner sent you a request before and it closed before any
// consultation — the scheduling window lapsed, or they chose "Not right
// now". get-qpos.js counts those per homeowner. A first return is the
// ordinary one-hiccup case; a second or later is the pattern worth
// weighing, so it turns amber. The decision stays yours: accept or decline.
// Never shown to the homeowner.
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function ReturningChip({ r, small }) {
  if (!r || !r.priorClosed) return null;
  const repeat = r.priorClosed >= 2;
  const how = r.lastClosedHow === 'closed' ? 'closed' : 'scheduling lapsed';
  const when = r.lastClosedLabel ? ` ${r.lastClosedLabel}` : '';
  const text = repeat
    ? `↺ Returning (${ordinal(r.priorClosed + 1)} request) — last ${how}${when}`
    : `↺ Returning — ${how}${when}`;
  return (
    <div style={{
      display: 'block', width: 'fit-content', marginTop: small ? 4 : 6,
      padding: small ? '2px 7px' : '3px 8px', fontSize: small ? 10 : 11, fontWeight: 600,
      color: repeat ? S.amber : S.green, background: S.offWhite,
      border: `1px solid ${repeat ? S.amberLight : S.border}`, borderRadius: 4,
      fontFamily: "'Roboto Mono',monospace",
    }}>{text}</div>
  );
}

// ══════════════════════════════════════
// SHARED STYLES
// ══════════════════════════════════════
const inputStyle = { width: "100%", padding: "10px 12px", fontSize: 13, border: `1px solid ${S.border}`, borderRadius: 4, outline: "none", fontFamily: "'Open Sans',sans-serif", color: S.body, background: S.offWhite };
const labelStyle = { fontSize: 10, fontWeight: 600, color: S.muted, display: "block", marginBottom: 4, fontFamily: "'Roboto Mono',monospace" };

// ══════════════════════════════════════
// COMPONENTS
// ══════════════════════════════════════

function Section({ title, subtitle, children }) {
  return (
    <div style={{ marginBottom: 28 }}>
      {title && <div style={{ fontFamily: "'Open Sans',sans-serif", fontSize: 13, fontWeight: 700, color: S.green, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>{title}</div>}
      {subtitle && <div style={{ fontSize: 11, color: S.muted, marginBottom: 12, fontFamily: "'Roboto Mono',monospace" }}>{subtitle}</div>}
      {!subtitle && <div style={{ height: 8 }} />}
      {children}
    </div>
  );
}

function StatusTimeline({ status }) {
  const steps = ["Requested", "Accepted", "Scheduling", "Confirmed"];
  const current = STATUS[status]?.step || 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, margin: "12px 0 4px" }}>
      {steps.map((step, i) => (
        <React.Fragment key={i}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
            <div style={{
              width: 18, height: 18, borderRadius: 9,
              background: i <= current ? S.green : S.borderLight,
              border: i <= current ? "none" : `2px solid ${S.border}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 9, color: S.white, fontWeight: 700,
            }}>
              {i <= current && "✓"}
            </div>
            <div style={{ fontSize: 8, color: i <= current ? S.green : S.light, marginTop: 3, fontFamily: "'Roboto Mono',monospace", textAlign: "center" }}>{step}</div>
          </div>
          {i < steps.length - 1 && (
            <div style={{ flex: 1, height: 2, background: i < current ? S.green : S.borderLight, marginBottom: 14 }} />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

// Carries its own interval, for the same reason JoinPill does: this is
// a leaf, so a tick re-renders one badge rather than every card on the
// board. The interval clears itself the moment the clock runs out —
// an expired badge is static and should cost nothing.
//
// `label` and `expiredText` are props because the same badge sits on
// clocks in different courts. Hardcoding "to respond" is what left the
// scheduling card with no countdown at all and a fixed sentence in its
// place.
function CountdownBadge({ expiresAt, label, expiredText }) {
  const [now, setNow] = useState(Date.now());
  const expMs = expiresAt ? new Date(expiresAt).getTime() : NaN;

  useEffect(() => {
    if (!Number.isFinite(expMs)) return undefined;
    if (Date.now() >= expMs) return undefined;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= expMs) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [expMs]);

  const t = timeLeft(expiresAt, now);
  if (t === null) return null;

  const suffix = label || 'left to respond';

  let color, bg, text;
  if (t.unit === 'expired') {
    color = S.urgent; bg = S.urgentBg; text = expiredText || "Response window closed";
  } else if (t.unit === 'minute') {
    // Final hour. mm:ss, and it should look like it.
    color = S.urgent; bg = S.urgentBg; text = `${t.text} ${suffix}`;
  } else if (t.unit === 'hour') {
    color = S.urgent; bg = S.urgentBg; text = `${t.text} ${suffix}`;
  } else {
    color = S.amber; bg = S.accentBg; text = `${t.text} ${suffix}`;
  }

  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      padding: "4px 10px", borderRadius: 12, background: bg,
      fontSize: 11, fontWeight: 600, color, fontFamily: "'Roboto Mono',monospace",
    }}>
      ⏱ {text}
    </div>
  );
}

// ── Join pill ───────────────────────────────────────────────
// The architect's only route into a consultation was the T-15 email.
// Deleted, missed, or filtered by a spam rule and there was no way in
// at all. This mirrors the homeowner's pill on qpo.html.
//
// It carries its own interval rather than lifting a clock into
// ConsultationRow, because a clock on the row would re-render every
// card on the board twice a minute. The interval also stops once the
// window has closed, so an old consultation costs nothing.
// The $199 hold lives on the CALCULATOR backend, with stripe-hold.js and
// the Stripe keys. Endpoints that touch it are called by absolute URL
// from here rather than copied into this site's functions, which would
// mean mirroring stripe-hold.js and putting the Stripe keys on a second
// Netlify site. Both endpoints send Access-Control-Allow-Origin: *.
const CALC_API = 'https://pre-alpha-scopify-backend.netlify.app/.netlify/functions';

// ── The one rebooking after a homeowner no-show ──────────────
// Shown while the homeowner still has time to take it. Declining ends
// it immediately: get-slots returns no times, book-slot refuses a stale
// tab, and their page says so rather than showing an empty picker.
function SecondChanceNotice({ p }) {
  // Was read without being declared, which threw on render (3 Nov 2026).
  const sans = "'Open Sans',sans-serif";
  const [declined, setDeclined] = React.useState(!!p.secondChanceDeclined);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');

  if (declined) {
    return (
      <div style={{ marginTop: 6, fontSize: 10.5, lineHeight: 1.5, color: S.muted, fontFamily: "'Roboto Mono',monospace", textAlign: 'left' }}>
        Rebooking declined. This homeowner can take their outline elsewhere.
      </div>
    );
  }

  async function decline() {
    setBusy(true); setErr('');
    try {
      const res = await fetch(`${CALC_API}/decline-second-chance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealId: p.id,
          architectEmail: window.__scopifyArchitectEmail || '',
        }),
      });
      const j = await res.json();
      if (!j.success) { setErr(j.error || 'That could not be recorded.'); setBusy(false); return; }
      setDeclined(true);
    } catch (e) {
      setErr('Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 4, border: `1px solid ${S.amber}`, background: S.white, textAlign: 'left' }}>
      <div style={{ fontSize: 11.5, lineHeight: 1.5, color: S.text, fontFamily: sans }}>
        They missed the consultation and can book you once more. Your next invoice carries a $149 credit for the hour you lost.
      </div>
      {err && <div style={{ marginTop: 6, fontSize: 11, color: S.urgent, fontFamily: sans }}>{err}</div>}
      <button onClick={decline} disabled={busy}
        style={{ marginTop: 8, background: 'none', border: 'none', padding: 0, color: S.muted, fontSize: 10.5, fontFamily: "'Roboto Mono',monospace", textDecoration: 'underline', cursor: busy ? 'default' : 'pointer' }}>
        {busy ? 'Recording\u2026' : 'Not this time'}
      </button>
    </div>
  );
}

// ── Releasing a booked consultation ──────────────────────────
// Two taps: the link opens a confirmation that states the consequence
// plainly, because this frees an hour the homeowner cleared and returns
// their $199. The optional note is the only free-text field an architect
// can put in front of a homeowner from this card.
function ReleaseConsultation({ p }) {
  const [open, setOpen] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const [done, setDone] = React.useState(false);

  const startMs = p.slotStartAt ? Date.parse(p.slotStartAt) : NaN;
  const hoursOut = isFinite(startMs) ? (startMs - Date.now()) / 36e5 : 0;
  // Courtesy only. release-consultation.js applies the same floor and is
  // the thing that actually decides — a browser clock is not a fact.
  if (!isFinite(startMs) || hoursOut < 24) return null;

  if (done) {
    return (
      <div style={{ marginTop: 6, fontSize: 10.5, color: S.muted, fontFamily: "'Roboto Mono',monospace", textAlign: 'left' }}>
        Released. The homeowner can choose a new time.
      </div>
    );
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        style={{ marginTop: 6, background: 'none', border: 'none', padding: 0, color: S.muted, fontSize: 10.5, fontFamily: "'Roboto Mono',monospace", textDecoration: 'underline', cursor: 'pointer' }}>
        Release this consultation
      </button>
    );
  }

  async function release() {
    setBusy(true); setErr('');
    try {
      const res = await fetch(`${CALC_API}/release-consultation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealId: p.id,
          architectEmail: window.__scopifyArchitectEmail || '',
          note: note.trim(),
        }),
      });
      const j = await res.json();
      if (!j.success) { setErr(j.error || 'That could not be released.'); setBusy(false); return; }
      setDone(true);
    } catch (e) {
      setErr('Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 4, border: `1px solid ${S.borderLight}`, textAlign: 'left' }}>
      <div style={{ fontSize: 11.5, lineHeight: 1.5, color: S.text, fontFamily: sans }}>
        The homeowner is told, their $199 hold is released, and they can choose a new time with you.
        Your first release each billing cycle is free; a second in the same cycle carries the $199
        missed-consultation fee.
      </div>
      <textarea value={note} onChange={e => setNote(e.target.value.slice(0, 300))}
        placeholder="Optional note to the homeowner"
        style={{ width: '100%', marginTop: 8, padding: 8, borderRadius: 4, border: `1px solid ${S.borderLight}`, fontSize: 12, fontFamily: sans, boxSizing: 'border-box', resize: 'vertical', minHeight: 54 }} />
      {err && <div style={{ marginTop: 6, fontSize: 11, color: S.urgent, fontFamily: sans }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button onClick={release} disabled={busy}
          style={{ flex: 1, padding: '8px 12px', borderRadius: 4, border: 'none', background: busy ? S.borderLight : S.urgent, color: busy ? S.muted : S.white, fontSize: 12, fontWeight: 700, cursor: busy ? 'default' : 'pointer', fontFamily: sans }}>
          {busy ? 'Releasing\u2026' : 'Release the hour'}
        </button>
        <button onClick={() => { setOpen(false); setErr(''); }} disabled={busy}
          style={{ padding: '8px 12px', borderRadius: 4, border: `1px solid ${S.borderLight}`, background: S.white, color: S.text, fontSize: 12, fontWeight: 600, cursor: busy ? 'default' : 'pointer', fontFamily: sans }}>
          Keep it
        </button>
      </div>
    </div>
  );
}

function JoinPill({ startAt, endAt, link }) {
  const [, setBeat] = useState(0);

  const startMs = startAt ? new Date(startAt).getTime() : NaN;
  const endMs = endAt ? new Date(endAt).getTime() : startMs + 60 * 60 * 1000;

  useEffect(() => {
    if (!Number.isFinite(startMs)) return undefined;
    if (Date.now() > endMs + 10 * 60 * 1000) return undefined;
    const id = setInterval(() => setBeat(b => b + 1), 30000);
    return () => clearInterval(id);
  }, [startMs, endMs]);

  if (!Number.isFinite(startMs)) return null;

  const now = Date.now();
  const opensAt = startMs - 15 * 60 * 1000;
  const closesAt = endMs + 10 * 60 * 1000;

  // Past the grace period the room is gone. Nothing to offer.
  if (now > closesAt) return null;

  const base = {
    display: "block", marginTop: 6, padding: "6px 10px", borderRadius: 999,
    fontSize: 11, fontWeight: 700, textAlign: "center",
    fontFamily: "'Roboto Mono',monospace", boxSizing: "border-box", width: "100%",
  };

  // Early, or no room provisioned yet. A missing link reads as
  // not-yet — never as a live button that fails when pressed.
  if (now < opensAt || !link) {
    return (
      <div style={{ ...base, background: S.offWhite, color: S.muted, border: `1px solid ${S.border}` }}>
        {link ? "Join opens 15 min before" : "Preparing room…"}
      </div>
    );
  }

  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      style={{ ...base, background: S.green, color: S.white, border: `1px solid ${S.green}`, textDecoration: "none" }}
    >
      Join Meeting →
    </a>
  );
}


// ── Add-to-calendar pill ────────────────────────────────────
// Deliberately written without regex or escape sequences: this block
// travels through copy/paste, and a mangled backslash here takes the
// whole file down with it, not just this card.
function googleCalUrl(startAt, endAt, title, details, location) {
  var start = new Date(startAt);
  if (isNaN(start.getTime())) return "";
  var parsedEnd = endAt ? new Date(endAt) : null;
  var end = (parsedEnd && !isNaN(parsedEnd.getTime()))
    ? parsedEnd
    : new Date(start.getTime() + 60 * 60 * 1000);

  // 2026-08-21T18:30:00.000Z becomes 20260821T183000Z
  function stamp(d) {
    var iso = d.toISOString().split(".")[0];
    return iso.split("-").join("").split(":").join("") + "Z";
  }

  var parts = [
    "action=TEMPLATE",
    "dates=" + stamp(start) + "/" + stamp(end),
    "text=" + encodeURIComponent(title || "Scopify Consultation"),
    "details=" + encodeURIComponent(details || ""),
    "location=" + encodeURIComponent(location || "")
  ];
  return "https://calendar.google.com/calendar/render?" + parts.join("&");
}

// Disappears once the consultation is over — a past hour is not something
// anyone needs to file. Deliberately quiet: this is a utility, not a CTA
// competing with Join Meeting.
function AddToCalendarPill(props) {
  var startMs = props.startAt ? new Date(props.startAt).getTime() : NaN;
  if (!Number.isFinite(startMs)) return null;

  var endMs = props.endAt ? new Date(props.endAt).getTime() : startMs + 60 * 60 * 1000;
  if (Date.now() > endMs) return null;

  var url = googleCalUrl(props.startAt, props.endAt, props.title, props.details, props.location);
  if (!url) return null;

  var style = {
    display: "block", marginTop: 6, padding: "5px 10px", borderRadius: 999,
    fontSize: 11, fontWeight: 600, textAlign: "center",
    fontFamily: "'Roboto Mono',monospace", boxSizing: "border-box", width: "100%",
    background: S.white, color: S.muted, border: "1px solid " + S.border,
    textDecoration: "none"
  };

  return (
    <a href={url} target="_blank" rel="noopener noreferrer" style={style}>
      + Add to calendar
    </a>
  );
}

// Accept button wording, from the plan and what is left of the free
// allowance. billing comes from get-qpos (billing-plan.js), the same function
// update-qpo.js enforces with. null: plain label, never a guessed count.
function acceptLabel(billing) {
  if (!billing) return "Accept Consultation";
  if (billing.plan === "free") return "Accept Consultation (Free Consult)";
  if ((billing.plan === "standard" || billing.plan === "special") && billing.remaining > 0) {
    return billing.remaining === 1
      ? "Accept Consultation (Free, your last free one)"
      : `Accept Consultation (Free, ${billing.remaining} left)`;
  }
  return "Accept Consultation";
}

function QPOCard({ qpo, onAction, onDismiss, billing, actionLoading }) {
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  const [dismissReason, setDismissReason] = useState("");
  // Booking is confirmed here now, not in Consultations. A QPO the homeowner
  // never booked isn't a consultation, so it stays in the inbox until a date
  // exists — which is also the moment its 36h scheduling clock stops mattering.
  const statusInfo = STATUS[qpo.status] || STATUS["consultation-requested"];
  const displayName = maskName(qpo.homeownerName, qpo.status);
  const isLoading = actionLoading === qpo.id;

  const isPreConsult = qpo.status === "consultation-requested";
  const dismissLabel = isPreConsult ? "Decline" : "Archive";
  const dismissAction = isPreConsult ? "decline-consultation" : "archive-qpo";

  return (
    <div className="sc-glass-card" style={{
      padding: "16px 18px", borderRadius: 8, marginBottom: 12,
      borderLeft: `4px solid ${statusInfo.color}`,
      opacity: isLoading ? 0.6 : 1, pointerEvents: isLoading ? "none" : "auto",
    }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontFamily: "'Open Sans',sans-serif", fontSize: 15, fontWeight: 700, color: S.dark }}>
            {displayName}
            <span style={{ fontSize: 12, fontWeight: 400, color: S.muted, marginLeft: 8 }}>— {qpo.zip}</span>
          </div>
          {/* Scope list intentionally absent. The architect can open the QPO
              itself before deciding — the card is a triage row, not the
              decision surface, and ten "+" clauses bury the name and clock. */}
          {qpo.idRequested && (
            <div style={{ display: 'inline-block', marginTop: 6, padding: '3px 8px', fontSize: 11, fontWeight: 600, color: S.green, background: S.offWhite, border: `1px solid ${S.border}`, borderRadius: 4, fontFamily: "'Roboto Mono',monospace" }}>✦ Interior design requested</div>
          )}
          <ReturningChip r={qpo.returning} />
          {/* Corner lot (14 Oct 2026). Amber when an addition reaches into a
              front yard — the zoning risk worth knowing before accepting. */}
          {qpo.cornerLot && (
            <div style={{ display: 'block', width: 'fit-content', marginTop: 6, padding: '3px 8px', fontSize: 11, fontWeight: 600, color: qpo.frontYardRooms && qpo.frontYardRooms.length ? S.amber : S.green, background: S.offWhite, border: `1px solid ${qpo.frontYardRooms && qpo.frontYardRooms.length ? S.amberLight : S.border}`, borderRadius: 4, fontFamily: "'Roboto Mono',monospace" }}>
              {qpo.frontYardRooms && qpo.frontYardRooms.length
                ? `⚠ Zoning alert: project includes ${qpo.frontYardRooms.length > 1 ? 'additions' : 'addition'} in front yard`
                : 'Corner lot'}
            </div>
          )}
          {/* Scheduling week (14 Oct 2026). Only on an accepted, unbooked
              request whose homeowner moved past the first week. */}
          {qpo.status === 'scheduling' && qpo.schedWeekOffset > 0 && (
            <div style={{ display: 'block', width: 'fit-content', marginTop: 6, padding: '3px 8px', fontSize: 11, fontWeight: 600, color: qpo.schedWeekOffset >= 2 ? S.amber : S.green, background: S.offWhite, border: `1px solid ${qpo.schedWeekOffset >= 2 ? S.amberLight : S.border}`, borderRadius: 4, fontFamily: "'Roboto Mono',monospace" }}>
              {qpo.schedWeekOffset >= 2
                ? `Last chance: homeowner scheduling week of ${qpo.schedWeekLabel || 'the week after next'}`
                : 'Homeowner scheduling next week'}
            </div>
          )}
        </div>
        <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 16 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: S.green, fontFamily: "'Open Sans',sans-serif" }}>{formatCurrency(qpo.totalCost)}</div>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: "'Roboto Mono',monospace", marginTop: 2 }}>total construction</div>
        </div>
      </div>

      {/* Meta */}
      <div style={{ display: "flex", gap: 16, marginTop: 10, fontSize: 11, color: S.muted, fontFamily: "'Roboto Mono',monospace" }}>
        <span>Requested: {timeAgo(qpo.requestedAt)}</span>
        {qpo.city && STATUS[qpo.status]?.step >= 1 && <span>{qpo.city}, {qpo.zip}</span>}
      </div>

      {/* Countdown + Competition — only on consultation-requested */}
      {qpo.status === "consultation-requested" && (qpo.expiresAt || qpo.otherArchitectCount > 0) && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10, alignItems: "center" }}>
          {qpo.expiresAt && <CountdownBadge expiresAt={qpo.expiresAt} />}
          {qpo.otherArchitectCount > 0 && (
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 4,
              padding: "4px 10px", borderRadius: 12, background: S.greenPale,
              fontSize: 11, fontWeight: 600, color: S.greenDark, fontFamily: "'Roboto Mono',monospace",
            }}>
              {qpo.otherArchitectCount} other architect{qpo.otherArchitectCount > 1 ? "s" : ""} reviewing
            </div>
          )}
        </div>
      )}

      {/* Value reminder — a reason to accept, so shown only while the
          request is waiting on that decision (15 Oct 2026). */}
      {qpo.status === 'consultation-requested' && <div style={{
        marginTop: 12, padding: "8px 12px", borderRadius: 4,
        background: S.greenPale, fontSize: 11, color: S.greenDark,
        lineHeight: 1.5, fontStyle: "italic",
      }}>
        This homeowner has completed a Qualified Project Outline valued at $1,200 in pre-design intelligence. They arrive scope-defined, budget-confirmed, and ready for your expertise.
      </div>}

      {/* Status Timeline */}
      <StatusTimeline status={qpo.status} />

      {/* Action area — state-dependent */}
      <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${S.borderLight}` }}>
        {/* Full QPO — readable from FIRST RECEIPT, not after acceptance.
            The old gate made the architect commit before they could read
            the scope, so the only way to discover a project was wrong for
            them was to accept it and then bow out — which costs the
            homeowner days on a clock and costs the architect the decline.
            Nothing is protected by holding it back: the $399 doesn't
            attach at acceptance, and homeowner identity is gated
            SEPARATELY on qpo_discovery_held_at, so the name stays masked
            and the address stays empty right through scheduling either
            way. Reading first is strictly better for both sides. */}
        {(
          <a
            href={`/qpo-detail.html?dealId=${qpo.id}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "6px 14px", borderRadius: 4, marginBottom: 12,
              background: S.greenDark, color: "#7CCB92",
              fontSize: 12, fontWeight: 600, textDecoration: "none",
              fontFamily: "'Open Sans',sans-serif",
            }}
          >
            📋 {qpo.status === "consultation-requested"
                  ? "Read the Full QPO Before You Decide — Scope, Goals, Costs"
                  : "View Full QPO — Line Items, Scope Details, Cost Breakdown"}
          </a>
        )}

        {/* State: consultation-requested → Accept */}
        {qpo.status === "consultation-requested" && (
          <button
            onClick={() => onAction(qpo.id, "offer-consultation")}
            style={{
              padding: "10px 24px", borderRadius: 5, border: "none",
              background: `linear-gradient(135deg, ${S.green}, ${S.greenLight})`,
              color: S.white, fontSize: 13, fontWeight: 700, cursor: "pointer",
              fontFamily: "'Open Sans',sans-serif", letterSpacing: "0.02em",
              width: "100%",
            }}
          >
            {isLoading ? "Accepting..." : acceptLabel(billing)}
          </button>
        )}
        {qpo.status === "consultation-requested" && billing && billing.needsCardToAccept && (
          <div style={{ marginTop: 6, fontSize: 10.5, color: S.muted, fontFamily: "'Roboto Mono',monospace", textAlign: "center" }}>
            A card is needed to accept. You'll add it in the next step.
          </div>
        )}

        {/* State: accepted, homeowner choosing a time.
            The architect used to confirm the date/time here. Auto-confirm
            retired that: the homeowner books directly against published
            availability and the architect is notified. Asking them to
            re-enter a time the system already holds invited two sources
            of truth for one meeting. */}
        {(qpo.status === "purchased" || qpo.status === "scheduling") && (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, fontSize: 11, color: S.greenLight }}>
              <span style={{ background: S.greenPale, borderRadius: 10, padding: "2px 8px", fontWeight: 600 }}>✓ Consultation accepted</span>
            </div>
            {qpo.stageExpiresAt && (
              <div style={{ marginBottom: 8 }}>
                <CountdownBadge
                  expiresAt={qpo.stageExpiresAt}
                  label={`left for ${qpo.homeownerName} to schedule`}
                  expiredText="Scheduling window closed"
                />
              </div>
            )}
            {/* Scheduling week (15 Oct 2026): why the countdown runs
                past the usual window. */}
            {qpo.status === 'scheduling' && qpo.schedWeekOffset > 0 && (
              <div style={{ fontSize: 12, color: qpo.schedWeekOffset >= 2 ? S.amber : S.body, lineHeight: 1.6, marginBottom: 6 }}>
                {qpo.schedWeekOffset >= 2
                  ? <><strong>{qpo.homeownerName}</strong> couldn't make any of your times in the first two weeks. This is their last week to book{qpo.schedWeekLabel ? ` (week of ${qpo.schedWeekLabel})` : ''}; if they don't, this request leaves your inbox.</>
                  : <><strong>{qpo.homeownerName}</strong> couldn't make any of your times in the first week, so they're choosing from the following week{qpo.schedWeekLabel ? ` (week of ${qpo.schedWeekLabel})` : ''}.</>}
              </div>
            )}
            <div style={{ fontSize: 12, color: S.body, lineHeight: 1.6 }}>
              <strong>{qpo.homeownerName}</strong> is picking a time from your availability. You'll be notified the moment they book — nothing to confirm on your end.
            </div>
          </div>
        )}

       {/* confirmed + completed states intentionally absent: those deals
            live on the Consultations tab, not the pre-consultation inbox.
            The inbox list filter (step <= 2) already excludes them. */}

        {/* Decline / Archive — now requires a reason */}
        <div style={{ marginTop: 12 }}>
          {!confirmDismiss ? (
            <button
              onClick={() => setConfirmDismiss(true)}
              style={{
                padding: "10px 24px", borderRadius: 5, border: "none",
                background: S.borderLight, color: S.muted,
                fontSize: 13, fontWeight: 700, cursor: "pointer",
                fontFamily: "'Open Sans',sans-serif", letterSpacing: "0.02em",
                width: "100%",
              }}
            >
              {dismissLabel}
            </button>
          ) : (
            <div style={{ padding: "12px 14px", borderRadius: 5, background: S.offWhite, border: `1px solid ${S.border}` }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: S.dark, marginBottom: 8 }}>
                {isPreConsult ? "Why are you declining this consultation?" : "Why are you archiving this consultation?"}
              </div>
              <select
                value={dismissReason}
                onChange={e => setDismissReason(e.target.value)}
                style={{
                  width: "100%", padding: "8px 10px", fontSize: 12,
                  border: `1px solid ${S.border}`, borderRadius: 4,
                  fontFamily: "'Open Sans',sans-serif", color: S.body,
                  background: S.white, marginBottom: 10,
                }}
              >
                <option value="">Select a reason…</option>
                {(isPreConsult ? ARCHIVE_REASONS_PRE_COMMIT : ARCHIVE_REASONS_POST_COMMIT).map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onClick={() => {
                    if (!dismissReason) return;
                    setConfirmDismiss(false);
                    onDismiss(qpo.id, dismissAction, { reason: dismissReason });
                  }}
                  disabled={!dismissReason || isLoading}
                  style={{
                    flex: 1, padding: "10px 24px", borderRadius: 5, border: "none",
                    background: !dismissReason ? S.borderLight : (isPreConsult ? S.urgentBg : S.border),
                    color: !dismissReason ? S.muted : (isPreConsult ? S.urgent : S.body),
                    fontSize: 13, fontWeight: 700,
                    cursor: !dismissReason ? "default" : "pointer",
                    fontFamily: "'Open Sans',sans-serif",
                  }}
                >
                  {isLoading ? "..." : isPreConsult ? "Yes, Decline" : "Yes, Archive"}
                </button>
                <button
                  onClick={() => { setConfirmDismiss(false); setDismissReason(""); }}
                  style={{
                    flex: 1, padding: "10px 24px", borderRadius: 5,
                    border: `1px solid ${S.border}`, background: S.white,
                    color: S.body, fontSize: 13, fontWeight: 700, cursor: "pointer",
                    fontFamily: "'Open Sans',sans-serif",
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════
// EDITABLE PROFILE
// ══════════════════════════════════════
const PROJECT_TYPE_OPTIONS = [
  { value: "new-builds", label: "New Builds" },
  { value: "additions", label: "Additions" },
  { value: "remodels", label: "Remodels" },
  { value: "renovations", label: "Renovations" },
];

// ── Aspirations ───────────────────────────────────────────────
// The homeowner's 15 goal chips, phrased as what a practice chases
// rather than what it can do. Values MUST match
// contact.scopify_specializations (multi-checkbox, SEMICOLON-delimited)
// and deal.qpo_goal_tags byte for byte — the fit sentence and match
// ranking are the intersection of the two. The property keeps its old
// name; only the label moved.
const SPECIALIZATION_OPTIONS = [
  { value: "old-charm-character",   label: "Timeless material craft and detailing" },
  { value: "historic-preservation", label: "Stewardship of historical preservation" },
  { value: "open-concept-living",   label: "Spatial dynamics, flow, and adjacencies" },
  { value: "ample-natural-light",   label: "Optimal daylighting and view capturing" },
  { value: "built-ins-millwork",    label: "Excellence with carpentry and millwork" },
  { value: "interior-design",       label: "Curating fine finishes and fixtures" },
  { value: "energy-efficiency",     label: "Sustainability" },
  { value: "mobility-access",       label: "Aging in place and accessibility" },
  { value: "growing-family",        label: "Spatial adaptability and innovation" },
  { value: "office-study",          label: "Live-work-study balance" },
  { value: "indoor-outdoor",        label: "Indoor–outdoor osmosis" },
  { value: "gathering-spaces",      label: "Spaces for communing" },
  { value: "working-kitchen",       label: "Kitchen as the family hub" },
  { value: "multigenerational",     label: "Multi-generational living" },
  { value: "sense-of-place",        label: "Sense of place and respect of context" },
];
const SPEC_MAX = 6;
const SPEC_MIN = 3;
// Mirrors update-profile.js. Before this date the dot shows but doesn't gate.
const SPEC_GATE_AT = Date.parse('2026-09-21T00:00:00-04:00');

// ── Scopify Time ──────────────────────────────────────────────
// Values MUST match the HubSpot enumeration options byte for byte
// (contact.scopify_day, contact.scopify_slot_times). Multi-value
// enumerations serialise SEMICOLON-delimited.
//
// Wed/Thu/Fri are STANDING days and count toward the 3-slot floor.
// Tuesday is OVERFLOW: stored in the same property, but never
// counted toward the floor and only surfaced to a homeowner when
// the standing days have nothing bookable inside their window.
// The tier is a property of the VALUE, not a separate field.
const SCOPIFY_DAY_OPTIONS = [
  { value: "Wednesday", label: "Wednesday", tier: "standing" },
  { value: "Thursday",  label: "Thursday",  tier: "standing" },
  { value: "Friday",    label: "Friday",    tier: "standing" },
  { value: "Tuesday",   label: "Tuesday",   tier: "overflow" },
];
const STANDING_DAY_VALUES = SCOPIFY_DAY_OPTIONS
  .filter(d => d.tier === "standing").map(d => d.value);

const SLOT_TIME_OPTIONS = [
  { value: "12:30-1:30", label: "12:30 – 1:30" },
  { value: "2:30-3:30",  label: "2:30 – 3:30"  },
  { value: "4:30-5:30",  label: "4:30 – 5:30"  },
];

// On-site times are a SEPARATE list, not a slice of the one above. Most
// homeowners cannot host a walkthrough mid-workday, so site visits sit at
// the ends of the day: before work and after it. 9:30 is the only AM time
// anywhere in the system.
//
// These MUST stay byte-identical to the scopify_onsite_slot_times options
// in HubSpot and to ONSITE_SLOT_START in get-slots.js. That table is a
// lookup, not a parser — an unrecognised key is filtered out silently, so
// a typo here costs an architect their whole on-site calendar with no error.
const ONSITE_SLOT_TIME_OPTIONS = [
  { value: "9:30-10:30", label: "9:30 – 10:30 AM" },
  { value: "4:30-5:30",  label: "4:30 – 5:30 PM"  },
];

// Floor, not ceiling. Days × slots; the ceiling is 9.
const MIN_BOOKABLE_SLOTS = 3;

// Stages before the consultation has happened. These cards show the
// homeowner's low-end cost band but no architect fee.
const PRE_CONSULT_STAGES = ['scheduling-discovery', 'scheduled-discovery'];

// Section headings inside the profile. Deliberately NOT labelStyle —
// that token is a 10px inline field label used in 20 places, and
// these head a group rather than sitting beside an input. Larger
// than both the 11px description text and the 12px option pills.
const sectionTitleStyle = {
  fontSize: 14, fontWeight: 600, color: S.dark, display: "block",
  marginBottom: 4, fontFamily: "'Roboto Mono',monospace",
};

// The questions on the profile — the ones an architect answers about
// their practice. Body sans, not mono: the mono tokens carry labels,
// counters and meta, so a question set in the body face reads as a
// question rather than a caption. Larger than the 13px description
// beneath it and the 12px option pills below that, which is what
// makes the three tiers legible as tiers.
const questionStyle = {
  fontSize: 17, fontWeight: 600, color: S.dark, display: "block",
  marginBottom: 6, letterSpacing: "-0.01em", textWrap: "balance",
};

// High-visibility state colour for the pause toggle. Bright enough
// to read as "something is switched on" against the green band.
const PAUSE_ON = "#F5C542";

const MIN_BUDGET_TIERS = [
  { value: "0",       label: "$0+"    },
  { value: "100000",  label: "$100k+" },
  { value: "250000",  label: "$250k+" },
  { value: "500000",  label: "$500k+" },
  { value: "1000000", label: "$1M+"   },
];

// The architect's contract language. contract-render.js used to hardcode one
// firm's Parts 3 and 6, so every contract on the platform asserted Sweebe's
// insurance, Sweebe's structural engineering and Sweebe's $2,500 credit.
// Scopify hosts the STRUCTURE — the headings and their order — and the
// architect owns every word inside it.
function ContractTemplateTab({
  included, setIncluded, keyTerms, setKeyTerms, separate, setSeparate,
  excluded, setExcluded,
  conditions, setConditions, additional, setAdditional, onEdit,
}) {
  const sans = "'Open Sans',sans-serif";
  const mono = "'Roboto Mono',monospace";

  const box = {
    width: '100%', minHeight: 150, padding: '10px 12px', fontSize: 12.5,
    fontFamily: sans, lineHeight: 1.55, border: `1px solid ${S.border}`,
    borderRadius: 4, resize: 'vertical', boxSizing: 'border-box', color: S.body,
  };

  const SECTIONS = [
    // Part 3's four blocks sit under one "Part 3 · Scope of Services"
    // heading (29 Sep 2026) — four labels each starting "Part 3 ·" read as
    // a duplication bug. The fifth element marks group membership.
    ['Included in Our Fee', included, setIncluded,
     'What the fee covers. e.g.  **Drawings.** Permit-ready construction documents…', 'part3'],
    ['Key Terms', keyTerms, setKeyTerms,
     'How the work runs — changes, timing, revisions.', 'part3'],
    ['Services Available Under Separate Contract', separate, setSeparate,
     'What you offer that this fee does not cover.', 'part3'],
    // Fourth Part 3 slot. Ordered to match contract-render.js exactly —
    // Included, Key Terms, Separate, Excluded — so the tab reads in the
    // same order as the document a homeowner opens.
    ['Excluded From This Contract', excluded, setExcluded,
     'What sits outside this contract entirely — structural engineering, interior design, third-party consultants.', 'part3'],
    ['Part 6 · General Conditions', conditions, setConditions,
     'Your lettered clauses — termination, disagreements, insurance, ownership.'],
    ['Part 7 · Additional Terms', additional, setAdditional,
     'Your standard clauses, jurisdiction-specific language, anything your attorney wants in every agreement. Sections left blank above point the homeowner here.'],
  ];

  return (
    <div style={{ padding: '14px 0' }}>
      <div style={{ fontSize: 11.5, color: S.muted, fontFamily: sans, lineHeight: 1.6, marginBottom: 16, textWrap: 'balance' }}>
        These print on every draft and final contract you issue, under the headings
        below. Leave a section blank and it is replaced by a pointer to Additional
        Terms. At least one must be filled in before you can receive a QPO.
      </div>

      <div style={{ padding: '8px 10px', marginBottom: 16, borderRadius: 4, background: S.offWhite, border: `1px solid ${S.border}`, fontSize: 10.5, color: S.muted, fontFamily: mono, lineHeight: 1.6 }}>
        Blank line starts a new paragraph. Begin a paragraph with **Label.** to
        set it in bold, the way a clause heading reads.
      </div>

      {SECTIONS.map(([label, val, set, ph, group], i) => (
        <React.Fragment key={i}>
        {group === 'part3' && (i === 0 || SECTIONS[i - 1][4] !== 'part3') && (
          <div style={{ fontSize: 10.5, color: S.body, fontWeight: 700, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 10 }}>
            Part 3 · Scope of Services
          </div>
        )}
        <div style={group === 'part3'
          ? { marginBottom: 18, paddingLeft: 14, borderLeft: `2px solid ${S.border}` }
          : { marginBottom: 18 }}>
          <label style={{ display: 'block', fontSize: 10.5, color: S.muted, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>
            {label}
          </label>
          {/* Part 7 first-run prompt (29 Sep 2026). The one Part Scopify
              never writes, and where a skeptical architect makes the
              document theirs — shown only while it is empty. */}
          {label.startsWith('Part 7') && !String(val || '').trim() && (
            <div style={{ padding: '12px 14px', marginBottom: 8, borderRadius: 6, background: S.greenPale, border: `1px solid ${S.green}33` }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: S.greenDark, fontFamily: sans, marginBottom: 4 }}>
                Bring your own terms
              </div>
              <div style={{ fontSize: 12, color: S.body, fontFamily: sans, lineHeight: 1.6, textWrap: 'pretty' }}>
                Part 7 is optional. Add clauses you require, supplemental to the sections above from. Want your own conditions instead of Part 6?
                Clear Part 6 and it will point here. Don't need Part 7, just leave it blank.
              </div>
            </div>
          )}
          <textarea value={val} placeholder={ph} style={box}
            onChange={e => { set(e.target.value); if (onEdit) onEdit(); }} />
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, marginTop: 3 }}>
            {String(val || '').length.toLocaleString()} characters
          </div>
        </div>
        </React.Fragment>
      ))}
    </div>
  );
}

// ══════════════════════════════════════
// CANCEL ACCOUNT
// ══════════════════════════════════════
// Sits at the bottom of My Practice, visually separated and deliberately
// unstyled as a primary action. Three deliberate points of friction, in
// order — reveal, contract acknowledgement, typed CANCEL — because the
// wipe is irreversible and the button lives on a page architects edit
// routinely.
//
// The zero-active-QPO gate is enforced SERVER-SIDE in cancel-account.js.
// This surfaces the refusal; it does not implement it.
function CancelAccount({ session }) {
  const [open, setOpen] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const mono = "'Roboto Mono',monospace";

  async function handleCancel() {
    setBusy(true); setErr(null); setBlocked(null);
    try {
      const res = await fetch("/.netlify/functions/cancel-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: session.contactId,
          email: session.email,
          confirmText,
          contractsDownloaded: downloaded,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) setBlocked(data);
        else setErr(data.error || "Could not close your account.");
        return;
      }
      // Session is dead the moment the password is blanked. Clear both
      // stores so a stale session cannot render a wiped dashboard.
      sessionStorage.removeItem("scopify-os-session");
      localStorage.removeItem("scopify-os-session");
      window.location.reload();
    } catch (e) {
      setErr("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div style={{ marginTop: 28, paddingTop: 18, borderTop: `1px solid ${S.borderLight}`, textAlign: "center" }}>
        <span onClick={() => setOpen(true)} style={{ fontSize: 11, color: S.muted, fontFamily: mono, cursor: "pointer", textDecoration: "underline" }}>
          Close my account
        </span>
      </div>
    );
  }

  const ready = downloaded && confirmText.trim().toUpperCase() === "CANCEL" && !busy;

  return (
    <div style={{ marginTop: 28, paddingTop: 18, borderTop: `1px solid ${S.borderLight}` }}>
      <div style={{ background: S.urgentBg, border: `1px solid ${S.urgent}22`, borderRadius: 6, padding: "16px 18px" }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: S.urgent, fontFamily: mono, letterSpacing: "0.04em", marginBottom: 10 }}>
          CLOSE MY ACCOUNT
        </div>
        <p style={{ fontSize: 12.5, lineHeight: 1.6, color: S.body, margin: "0 0 10px" }}>
          This ends your membership and any billing, removes you from matching, and
          erases your profile — portfolio, hero image, service area, availability,
          fee rate and contract defaults. It cannot be undone.
        </p>
        <p style={{ fontSize: 12.5, lineHeight: 1.6, color: S.body, margin: "0 0 14px" }}>
          Your name and email stay on file so we recognise you if you come back, and
          executed contracts are retained as described in the{" "}
          <a href={LEGAL.privacy} target="_blank" rel="noopener noreferrer" style={{ color: S.green }}>Privacy Notice</a>.
          Want to stop new matches without closing? Use <strong>Pause</strong> above.
        </p>

        {blocked && (
          <div style={{ background: S.white, border: `1px solid ${S.border}`, borderRadius: 5, padding: "12px 14px", marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: S.urgent, marginBottom: 6 }}>{blocked.error}</div>
            {blocked.activeSample && blocked.activeSample.length > 0 && (
              <ul style={{ margin: "6px 0 0 16px", padding: 0, fontSize: 11.5, color: S.body, lineHeight: 1.7 }}>
                {blocked.activeSample.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            )}
          </div>
        )}

        <label style={{ display: "flex", alignItems: "flex-start", gap: 9, marginBottom: 12, fontSize: 12, lineHeight: 1.55, color: S.body, cursor: "pointer" }}>
          <input type="checkbox" checked={downloaded} onChange={e => { setDownloaded(e.target.checked); setErr(null); }}
                 style={{ marginTop: 2, width: 15, height: 15, flex: "0 0 auto", accentColor: S.green, cursor: "pointer" }} />
          <span>I have saved any contracts I need to keep. Executed contracts
                are in your <strong>Clients</strong> tab — open one and use
                <strong> Print / Save as PDF</strong>.</span>
        </label>

        <label style={{ display: "block", fontSize: 10.5, color: S.muted, fontFamily: mono, letterSpacing: "0.05em", marginBottom: 5 }}>
          TYPE CANCEL TO CONFIRM
        </label>
        <input value={confirmText} onChange={e => { setConfirmText(e.target.value); setErr(null); }}
               placeholder="CANCEL"
               style={{ width: "100%", maxWidth: 220, padding: "9px 10px", borderRadius: 5, border: `1px solid ${S.border}`, fontSize: 13, fontFamily: mono, marginBottom: 14 }} />

        {err && <div style={{ fontSize: 11.5, color: S.urgent, marginBottom: 12 }}>{err}</div>}

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button onClick={handleCancel} disabled={!ready} style={{
            padding: "9px 16px", borderRadius: 5, border: "none",
            background: ready ? S.urgent : S.muted, color: S.white,
            fontSize: 12.5, fontWeight: 700, cursor: ready ? "pointer" : "default",
            fontFamily: "'Open Sans',sans-serif",
          }}>
            {busy ? "Closing..." : "Close my account"}
          </button>
          <span onClick={() => { setOpen(false); setConfirmText(""); setDownloaded(false); setErr(null); setBlocked(null); }}
                style={{ fontSize: 12, color: S.muted, cursor: "pointer", textDecoration: "underline" }}>
            Keep my account
          </span>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════
// CHANGE PASSWORD
// ══════════════════════════════════════
// My Practice → My Account (28 Sep 2026). Its own button and its own
// function (change-password.js), never part of Save Profile: the server
// checks the current password first, and a failed check must not ride
// along with, or block, a routine profile save.
//
// Nothing on the session changes. The password is never carried on it;
// the next sign-in simply needs the new one. Other signed-in browsers
// stay signed in — sessions are client-side, not checked by the server.
//
// PASSWORD_MIN matches change-password.js and the manual (Chapter 2).
const PASSWORD_MIN = 8;

function ChangePassword({ session }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const touch = () => { setErr(""); setDone(false); };
  const tooShort = next !== "" && next.length < PASSWORD_MIN;
  const mismatch = confirm !== "" && next !== confirm;
  const ready = !!current && next.length >= PASSWORD_MIN && next === confirm && !busy;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); touch();
    try {
      const res = await fetch("/.netlify/functions/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: session.contactId,
          email: session.email,
          currentPassword: current,
          newPassword: next,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data.error || "Could not change your password.");
        return;
      }
      setCurrent(""); setNext(""); setConfirm("");
      setDone(true);
    } catch (e2) {
      setErr("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const row = (label, value, set, autoComplete, hint) => (
    <div style={{ padding: "10px 0", borderBottom: `1px solid ${S.borderLight}` }}>
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <div style={{ width: 140, flexShrink: 0, ...labelStyle }}>{label}</div>
        <input type="password" value={value} autoComplete={autoComplete}
          onChange={e => { set(e.target.value); touch(); }}
          style={{ ...inputStyle, flex: 1 }} />
      </div>
      {hint}
    </div>
  );
  const hintStyle = (warn) => ({
    fontSize: 10, color: warn ? S.amber : S.light, marginTop: 4, marginLeft: 156,
    fontFamily: "'Roboto Mono',monospace",
  });

  return (
    <form onSubmit={handleSubmit} style={{ paddingTop: 4 }}>
      {/* Lets a password manager file the new password under the right
          account. Never shown. */}
      <input type="email" name="username" autoComplete="username"
        value={session.email || ""} readOnly hidden />

      <div style={{ ...sectionTitleStyle, marginBottom: 4 }}>Password</div>
      <div style={{ fontSize: 11, color: S.muted, marginBottom: 6, lineHeight: 1.5, textWrap: "balance" }}>
        Replace the temporary password from your welcome email with one of your own.
      </div>

      {row("Current Password", current, setCurrent, "current-password")}
      {row("New Password", next, setNext, "new-password",
        <div style={hintStyle(tooShort)}>{PASSWORD_MIN} characters or more</div>)}
      {row("Confirm New Password", confirm, setConfirm, "new-password",
        mismatch ? <div style={hintStyle(true)}>Doesn't match the new password</div> : null)}

      <div style={{ paddingTop: 16 }}>
        <button type="submit" disabled={!ready} style={{
          padding: "10px 22px", borderRadius: 5, border: "none",
          background: ready ? S.green : S.muted, color: S.white,
          fontSize: 12.5, fontWeight: 700, cursor: ready ? "pointer" : "default",
          fontFamily: "'Open Sans',sans-serif", transition: "background 120ms ease",
        }}>
          {busy ? "Changing..." : "Change password"}
        </button>
        {done && (
          <div style={{ marginTop: 10, fontSize: 11, color: S.green, fontFamily: "'Roboto Mono',monospace" }}>
            Password changed. Use the new one the next time you sign in.
          </div>
        )}
        {err && <div style={{ marginTop: 10, fontSize: 11, color: S.urgent }}>{err}</div>}
      </div>
    </form>
  );
}

// ══════════════════════════════════════
// CARD ON FILE (29 Sep 2026)
// ══════════════════════════════════════
// The card an architect's consultations and subscription bill to. Saved
// through architect-card.js on the Calculator Backend (with the Stripe
// keys), never charged here. The number is typed into Stripe's own iframe
// and never reaches Scopify; HubSpot keeps a display label only.
//
// Two ways in, one form:
//   CardSection     My Practice → My Account. Optional, any time.
//   CardGateModal   Opened by Accept when update-qpo.js answers 402
//                   needsCard: this acceptance would be the architect's
//                   first billable event and there is no card. Saving the
//                   card retries the acceptance automatically.
//
// Plan copy (billing-plan.js is the source of truth for the rules):
//   standard  first consultation free, then $399; $99/mo from the first
//             charged consultation
//   special   N free (scopify_free_consultations), then $399; no monthly
//   free      "Free Consults": never a consultation fee; $99/mo from the
//             second consultation
//   internal  never billed, no card

let _stripeJsPromise = null;
function loadStripeJs() {
  if (window.Stripe) return Promise.resolve();
  if (_stripeJsPromise) return _stripeJsPromise;
  _stripeJsPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js.stripe.com/v3/";
    s.onload = () => resolve();
    s.onerror = () => { _stripeJsPromise = null; reject(new Error("Could not load Stripe")); };
    document.head.appendChild(s);
  });
  return _stripeJsPromise;
}

function planCopy(plan, freeConsultations, billing) {
  // Rules locked 29 Sep 2026 — billing-plan.js is the source of truth.
  // The free-period sentence shows ONLY while billing-plan says it is still
  // running (freeOver === false). Once it ends, or before billing has loaded,
  // the architect sees the standard terms — the same as Architect Terms §8.
  const raw = freeConsultations;
  const cap = Number.isFinite(Number(raw)) && raw !== null && raw !== ""
    ? Number(raw) : (plan === "special" ? 8 : 4);
  const nth = (k) => {
    const t = k % 100;
    return k + ((t >= 11 && t <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th"));
  };
  const cycle = "Everything bills to this card at the close of each 30-day cycle.";
  const standard = `$399 per consultation held and $99 per 30-day cycle, from your first consultation held. ${cycle}`;
  const inFree = billing && billing.freeOver === false;
  switch (plan) {
    case "internal":
      return "Internal account. Never billed. A card saved here is only for testing.";
    case "free":
      return `Your consultations are free. The $99 Scopify OS subscription runs per 30-day cycle from your first consultation held. ${cycle}`;
    case "special":
      return inFree
        ? `Your consultations are free until your second signed contract or your ${nth(cap)} consultation, whichever comes first. After that: ${standard}`
        : standard;
    default:
      return inFree
        ? `Your consultations are free until your first signed contract or your ${nth(cap)} consultation, whichever comes first. After that: ${standard}`
        : standard;
  }
}

function CardForm({ session, submitLabel, onSaved, onCancel, chargesNow }) {
  const mountRef = React.useRef(null);
  const stripeRef = React.useRef(null);
  const cardRef = React.useRef(null);
  const setupRef = React.useRef(null);   // { clientSecret, setupIntentId }
  const [phase, setPhase] = useState("loading");   // loading | ready | saving | failed
  const [err, setErr] = useState("");
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${CALC_API}/architect-card`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "open", contactId: session.contactId, email: session.email }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not open the card form.");
        await loadStripeJs();
        if (!alive) return;
        setupRef.current = { clientSecret: data.clientSecret, setupIntentId: data.setupIntentId };
        const stripe = window.Stripe(data.publishableKey);
        const card = stripe.elements().create("card", {
          hidePostalCode: false,
          style: {
            base: {
              fontFamily: "'Open Sans', sans-serif", fontSize: "14px", color: "#2A2A2A",
              "::placeholder": { color: "#B0AAA0" },
            },
            invalid: { color: "#802926" },
          },
        });
        card.mount(mountRef.current);
        card.on("change", e => { setErr(e.error ? e.error.message : ""); setComplete(!!e.complete); });
        stripeRef.current = stripe;
        cardRef.current = card;
        setPhase("ready");
      } catch (e) {
        if (alive) { setErr(e.message || "Could not open the card form."); setPhase("failed"); }
      }
    })();
    return () => { alive = false; try { cardRef.current && cardRef.current.destroy(); } catch (e) {} };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (phase !== "ready" || !complete) return;
    setPhase("saving"); setErr("");
    try {
      const { error, setupIntent } = await stripeRef.current.confirmCardSetup(
        setupRef.current.clientSecret,
        { payment_method: { card: cardRef.current, billing_details: { name: session.name || undefined, email: session.email } } }
      );
      if (error) throw new Error(error.message);
      const res = await fetch(`${CALC_API}/architect-card`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save", contactId: session.contactId, email: session.email,
          setupIntentId: (setupIntent && setupIntent.id) || setupRef.current.setupIntentId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the card.");
      // data.paidStatements / data.billingStatus: an unpaid statement is
      // charged to the new card on save (architect-card.js, 29 Sep 2026).
      onSaved(data.cardLabel, data);
    } catch (e2) {
      setErr(e2.message || "Could not save the card.");
      setPhase("ready");
    }
  }

  const ready = phase === "ready" && complete;
  return (
    <form onSubmit={handleSubmit}>
      <div ref={mountRef} style={{
        padding: "12px", border: `1px solid ${S.border}`, borderRadius: 4, background: S.white,
        minHeight: 44, opacity: phase === "loading" ? 0.5 : 1,
      }} />
      {phase === "loading" && (
        <div style={{ fontSize: 10.5, color: S.muted, marginTop: 6, fontFamily: "'Roboto Mono',monospace" }}>Opening secure card form…</div>
      )}
      {err && <div style={{ fontSize: 11.5, color: S.urgent, marginTop: 8 }}>{err}</div>}
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
        <button type="submit" disabled={!ready} style={{
          padding: "10px 22px", borderRadius: 5, border: "none",
          background: ready ? S.green : S.muted, color: S.white,
          fontSize: 12.5, fontWeight: 700, cursor: ready ? "pointer" : "default",
          fontFamily: "'Open Sans',sans-serif", transition: "background 120ms ease",
        }}>
          {phase === "saving" ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <span onClick={onCancel} style={{ fontSize: 12, color: S.muted, cursor: "pointer", textDecoration: "underline" }}>Cancel</span>
        )}
      </div>
      <div style={{ fontSize: 10, color: S.light, marginTop: 10, fontFamily: "'Roboto Mono',monospace", lineHeight: 1.5 }}>
        Saved with Stripe. Scopify never sees the full card number. {chargesNow ? "Your unpaid statement is charged to it now." : "Nothing is charged now."}
      </div>
    </form>
  );
}

function CardSection({ session, billing, onCardSaved }) {
  const plan = session.billingPlan || "standard";
  const [editing, setEditing] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const label = (session.cardLabel || "").trim();

  const remainingLine = billing && (plan === "standard" || plan === "special") && billing.remaining != null
    && billing.freeOver === false && billing.remaining > 0
    ? `Up to ${billing.remaining} free consultation${billing.remaining === 1 ? "" : "s"} left.`
    : null;

  return (
    <div style={{ paddingTop: 18, marginTop: 18, borderTop: `1px solid ${S.border}` }}>
      <div style={{ ...sectionTitleStyle, marginBottom: 4 }}>
        {billing && billing.needsCardToAccept && !label && <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: S.urgent, marginRight: 6 }} />}
        Card on file
      </div>
      <div style={{ fontSize: 11, color: S.muted, marginBottom: 12, lineHeight: 1.55, textWrap: "balance" }}>
        {planCopy(plan, session.freeConsultations, billing)}
        {remainingLine && <span style={{ color: S.body, fontWeight: 600 }}> {remainingLine}</span>}
      </div>

      {(label && !editing) ? (
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, color: S.body, fontFamily: "'Open Sans',sans-serif", fontWeight: 600 }}>{label}</div>
          <span onClick={() => { setEditing(true); setJustSaved(false); }}
            style={{ fontSize: 12, color: S.green, cursor: "pointer", textDecoration: "underline" }}>Replace card</span>
          {justSaved && <span style={{ fontSize: 11, color: S.green, fontFamily: "'Roboto Mono',monospace" }}>Saved.</span>}
        </div>
      ) : (
        <CardForm
          session={session}
          submitLabel={label ? "Save new card" : "Save card"}
          chargesNow={!!billing && (billing.billingStatus === "past_due" || billing.billingStatus === "on_hold")}
          onCancel={label ? () => setEditing(false) : null}
          onSaved={(newLabel, result) => { onCardSaved(newLabel, result); setEditing(false); setJustSaved(true); }}
        />
      )}
    </div>
  );
}

// ══════════════════════════════════════
// BILLING STATEMENTS (29 Sep 2026)
// ══════════════════════════════════════
// My Practice → My Account, under the card. Read from architect-statements.js
// on the Calculator Backend, which reads Stripe; nothing here is computed
// in the browser except the formatting.
//
//   This cycle so far  what the next statement would carry if it closed
//                      today: the $99, consultations held after the free
//                      period, fees and credits already recorded, and any
//                      credit carried from an earlier statement.
//   Past statements    Stripe's own pages. View opens the statement (and
//                      takes payment when one is due); PDF downloads it.
//
// refreshKey: bumped by the parent after a card save, which may have paid
// an open statement.
const stmtMoney = (cents) => {
  const n = Number(cents) || 0;
  const s = (Math.abs(n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? "\u2212$" : "$") + s;
};

const STATEMENT_STATUS = {
  paid:       { label: "Paid",      color: S.green },
  due:        { label: "Due",       color: S.amber },
  retrying:   { label: "Retrying",  color: S.amber },
  "past-due": { label: "Past due",  color: S.urgent },
  void:       { label: "Void",      color: S.muted },
};

async function fetchStatements(session) {
  const res = await fetch(`${CALC_API}/architect-statements`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contactId: session.contactId, email: session.email }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not load your statements.");
  return data;
}

// The statement a Pay now button should open: the oldest one still owed.
const unpaidStatement = (data) => ((data && data.statements) || [])
  .filter(st => st.status === "due" || st.status === "retrying" || st.status === "past-due")
  .sort((a, b) => a.date - b.date)[0] || null;

function StatementsSection({ session, refreshKey }) {
  const plan = session.billingPlan || "standard";
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    setErr("");
    fetchStatements(session)
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) setErr(e.message || "Could not load your statements."); });
    return () => { alive = false; };
  }, [session.contactId, refreshKey]);

  const mono = { fontFamily: "'Roboto Mono',monospace" };
  const row = { display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12.5, color: S.body, padding: "5px 0" };

  const cycleLine = !data ? null
    : plan === "internal" ? "Internal account. No statements."
    : data.cycle ? `Your current cycle is ${data.cycle.label}. Its statement closes ${data.cycle.closesOn} and bills to your card on file.`
    : "Your 30-day cycle starts with your first consultation. The first statement closes 30 days after it.";

  const current = data && data.current;
  const hasCurrent = current && (current.lines.length > 0 || data.creditBalance > 0);
  const pay = unpaidStatement(data);

  return (
    <div style={{ paddingTop: 18, marginTop: 18, borderTop: `1px solid ${S.border}` }}>
      <div style={{ ...sectionTitleStyle, marginBottom: 4 }}>
        {pay && <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: S.urgent, marginRight: 6 }} />}
        Billing statements
      </div>
      <div style={{ fontSize: 11, color: S.muted, marginBottom: 12, lineHeight: 1.55, textWrap: "balance" }}>
        {err ? <span style={{ color: S.urgent }}>{err}</span> : (cycleLine || "Loading\u2026")}
      </div>

      {pay && (
        <div style={{ background: S.urgentBg, border: `1px solid ${S.urgent}30`, borderRadius: 6, padding: "10px 12px", marginBottom: 14, fontSize: 12, color: S.body, lineHeight: 1.55 }}>
          Your {pay.period ? `${pay.period} ` : ""}statement of <strong>{stmtMoney(pay.amountRemaining)}</strong> is unpaid.{" "}
          {pay.hostedUrl && <a href={pay.hostedUrl} target="_blank" rel="noopener" style={{ color: S.urgent, fontWeight: 700 }}>Pay it now</a>}
          {pay.hostedUrl ? ", or replace your card above and it is charged right away." : " Replace your card above and it is charged right away."}
        </div>
      )}

      {hasCurrent && (
        <div style={{ background: S.offWhite, border: `1px solid ${S.borderLight}`, borderRadius: 6, padding: "10px 14px", marginBottom: 16 }}>
          <div style={{ ...mono, fontSize: 10, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted, marginBottom: 4 }}>This cycle so far</div>
          {current.lines.map((l, i) => (
            <div key={i} style={row}>
              <span>{l.description}</span>
              <span style={{ ...mono, whiteSpace: "nowrap", color: l.amount < 0 ? S.green : S.body }}>{stmtMoney(l.amount)}</span>
            </div>
          ))}
          {data.creditBalance > 0 && (
            <div style={row}>
              <span>Credit carried forward</span>
              <span style={{ ...mono, whiteSpace: "nowrap", color: S.green }}>{stmtMoney(-data.creditBalance)}</span>
            </div>
          )}
          <div style={{ ...row, borderTop: `1px solid ${S.border}`, marginTop: 4, paddingTop: 8, fontWeight: 700 }}>
            <span>Estimated total</span>
            <span style={{ ...mono, whiteSpace: "nowrap" }}>{stmtMoney(current.estimatedTotal)}</span>
          </div>
          {data.creditBalance > current.subtotal && (
            <div style={{ fontSize: 10.5, color: S.muted, marginTop: 4, lineHeight: 1.5 }}>
              Credit left over after this statement carries to the next one.
            </div>
          )}
        </div>
      )}

      {data && data.statements && data.statements.length > 0 && (
        <div>
          <div style={{ ...mono, fontSize: 10, letterSpacing: "0.06em", textTransform: "uppercase", color: S.muted, marginBottom: 6 }}>Past statements</div>
          {data.statements.map(st => {
            const badge = STATEMENT_STATUS[st.status] || { label: st.status, color: S.muted };
            return (
              <div key={st.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "4px 14px", padding: "8px 0", borderTop: `1px solid ${S.borderLight}`, fontSize: 12.5 }}>
                <span style={{ flex: "1 1 180px", color: S.body }}>
                  {st.period || new Date(st.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </span>
                <span style={{ ...mono, minWidth: 70, textAlign: "right", color: S.body }}>{stmtMoney(st.total)}</span>
                <span style={{ ...mono, fontSize: 10.5, minWidth: 64, color: badge.color, fontWeight: 700 }}>{badge.label}</span>
                <span style={{ display: "flex", gap: 12, fontSize: 12 }}>
                  {st.hostedUrl && <a href={st.hostedUrl} target="_blank" rel="noopener" style={{ color: S.green }}>{st.status === "paid" || st.status === "void" ? "View" : "Pay"}</a>}
                  {st.pdfUrl && <a href={st.pdfUrl} target="_blank" rel="noopener" style={{ color: S.green }}>PDF</a>}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {data && plan !== "internal" && !hasCurrent && !(data.statements || []).length && !err && (
        <div style={{ fontSize: 12, color: S.muted }}>No statements yet.</div>
      )}
    </div>
  );
}

// ══════════════════════════════════════
// UNPAID STATEMENT BANNER (29 Sep 2026)
// ══════════════════════════════════════
// Top of every dashboard tab while billing.billingStatus is past_due or
// on_hold (billing-plan.js, from the contact the Stripe webhook sets).
//   past_due  Stripe is still retrying. Nothing is paused.
//   on_hold   Retries ran out. Accepting new consultations is paused
//             (update-qpo.js answers 402 paymentHold) until it is paid or
//             the card replaced. Consultations already underway carry on.
function BillingBanner({ billing, session, onReplaceCard }) {
  const status = billing && billing.billingStatus;
  const [payUrl, setPayUrl] = useState("");
  const [busy, setBusy] = useState(false);
  if (!billing || billing.plan === "internal" || (status !== "past_due" && status !== "on_hold")) return null;
  const hold = status === "on_hold";

  async function payNow() {
    if (payUrl) { window.open(payUrl, "_blank", "noopener"); return; }
    setBusy(true);
    // Opened before the fetch so the browser treats it as the click's own
    // window rather than a pop-up.
    const w = window.open("", "_blank");
    try {
      const st = unpaidStatement(await fetchStatements(session));
      if (st && st.hostedUrl) {
        setPayUrl(st.hostedUrl);
        if (w) w.location = st.hostedUrl; else window.open(st.hostedUrl, "_blank", "noopener");
      } else {
        if (w) w.close();
        onReplaceCard();
      }
    } catch (e) {
      if (w) w.close();
      onReplaceCard();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ background: hold ? S.urgentBg : S.accentBg, borderBottom: `1px solid ${hold ? S.urgent + "40" : S.amberLight}`, padding: "10px 16px" }}>
      <div style={{ maxWidth: 900, margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px" }}>
        <div style={{ flex: "1 1 320px", fontSize: 12.5, color: S.body, lineHeight: 1.55, textWrap: "pretty" }}>
          {hold
            ? <span><strong>Accepting new consultations is paused.</strong> Your last Scopify statement is unpaid. Consultations already underway carry on.</span>
            : <span><strong>Your last Scopify statement didn't go through.</strong> Stripe will try your card again over the next few days.</span>}
        </div>
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          <button onClick={payNow} disabled={busy} style={{
            padding: "7px 16px", borderRadius: 5, border: "none", cursor: "pointer",
            background: hold ? S.urgent : S.amber, color: S.white, fontSize: 12, fontWeight: 700, fontFamily: "'Open Sans',sans-serif",
          }}>{busy ? "Opening\u2026" : "Pay now"}</button>
          <span onClick={onReplaceCard} style={{ fontSize: 12, color: S.body, cursor: "pointer", textDecoration: "underline" }}>Replace card</span>
        </div>
      </div>
    </div>
  );
}

function CardGateModal({ session, gate, onSaved, onClose }) {
  const plan = session.billingPlan || "standard";
  // Two reasons Accept can stop here:
  //   needsCard    no card yet. The subscription starts with the first
  //                consultation, so a card comes first.
  //   paymentHold  a statement is unpaid and its retries ran out. A new
  //                card pays it on save (architect-card.js), which lifts
  //                the hold, and the acceptance then goes through.
  const hold = !!(gate && gate.paymentHold);
  const why = hold
    ? "Your last Scopify statement is unpaid, so accepting new consultations is paused. Save a card and the statement is charged to it now."
    : "Your $99 monthly Scopify OS subscription begins with your first consultation and bills at the close of each 30-day cycle.";
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1000, background: "rgba(26,26,26,0.45)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
    }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        width: "100%", maxWidth: 460, background: S.white, borderRadius: 8,
        boxShadow: "0 8px 40px rgba(0,0,0,.25)", padding: "22px 24px",
      }}>
        <div style={{ fontFamily: "'Open Sans',sans-serif", fontSize: 17, fontWeight: 700, color: S.dark, marginBottom: 8, textWrap: "balance" }}>
          {hold ? "Settle your statement to accept" : "Add a card to accept this consultation"}
        </div>
        <div style={{ fontSize: 12.5, color: S.body, lineHeight: 1.6, marginBottom: 16, textWrap: "pretty" }}>
          {why} {hold ? "Once it clears, the consultation is accepted right away." : "Save a card and the consultation is accepted right away."}
        </div>
        <CardForm session={session} submitLabel="Save card and accept"
          onSaved={onSaved} onCancel={onClose} chargesNow={hold} />
      </div>
    </div>
  );
}

function ProfileView({ profile, session, onProfileSaved, billing, onCardSaved, jumpTo, statementsKey }) {
  const [scopifyDay, setScopifyDay] = useState([]);
  const [slotTimes, setSlotTimes] = useState([]);
  // The SECOND calendar. Empty is a legitimate saved state meaning "I don't
  // do site visits" — not an incomplete profile, and it carries no floor.
  const [onsiteDay, setOnsiteDay] = useState([]);
  const [onsiteSlots, setOnsiteSlots] = useState([]);
  const [paused, setPaused] = useState(!!session.paused);
  const [img1, setImg1] = useState("");
  const [img2, setImg2] = useState("");
  const [img3, setImg3] = useState("");
  // Hero image for the architect's landing-page carousel. Deliberately NOT
  // part of the completeness gate below — adding it there would flip every
  // onboarded architect to profile-incomplete on deploy and lock every QPO
  // inbox at once, with no notice. Gate it the day the roster is ready.
  const [heroImage, setHeroImage] = useState("");
  // Photo captions (23 Sep 2026). The architect's own description of each
  // photo — used as its alt text wherever the photo appears. Scopify seeds
  // them at upload (upload-image.mjs); the architect overrides them here.
  const CAPTION_SLOTS = ['hero', 'p1', 'p2', 'p3'];
  const CAPTION_MAX = 125;
  const [captions, setCaptions] = useState({ hero: "", p1: "", p2: "", p3: "" });
  const [projectTypes, setProjectTypes] = useState([]);
  const [specializations, setSpecializations] = useState([]);
  const [takesRefinishOnly, setTakesRefinishOnly] = useState(false);
  const [firm, setFirm] = useState(session.firm || "");
  const [serviceZips, setServiceZips] = useState(session.servicePrefixes || "");
  const [minBudget, setMinBudget] = useState(
    session.minBudget != null && session.minBudget !== '' ? String(session.minBudget) : '0'
  );
  // Percentage points. Empty string when unset — NOT '7.5'. Pre-filling a
  // default would have every architect accept a number they never chose,
  // and that number ends up in a contract.
  const [feeRate, setFeeRate] = useState(
    session.feeRate != null && session.feeRate !== '' ? String(session.feeRate) : ''
  );
  // Blank means LEAVE IT ALONE, same as feeRate — update-profile.js omits
  // an empty renewal rather than writing it, so a blank here cannot wipe a
  // stored 12.
  const [renewalMonths, setRenewalMonths] = useState(
    session.renewalMonths != null && session.renewalMonths !== '' ? String(session.renewalMonths) : ''
  );
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [saveError, setSaveError] = useState("");

  // Contract template. These five are the ONLY source of Parts 3, 6 and 7 —
  // contract-render.js used to hardcode one firm's terms, so every
  // architect's contract asserted Sweebe's insurance and Sweebe's credits.
  const [tab, setTab] = useState((jumpTo && jumpTo.tab) || 'firm');
  // The unpaid-statement banner's "Replace card" lands here on My Account.
  // Keyed on n so a second click while already on this view still moves.
  useEffect(() => { if (jumpTo && jumpTo.tab) setTab(jumpTo.tab); }, [jumpTo && jumpTo.n]);
  const [ctIncluded, setCtIncluded] = useState(session.contractIncluded || '');
  const [ctKeyTerms, setCtKeyTerms] = useState(session.contractKeyTerms || '');
  const [ctSeparate, setCtSeparate] = useState(session.contractSeparate || '');
  const [ctExcluded, setCtExcluded] = useState(session.contractExcluded || '');
  const [ctConditions, setCtConditions] = useState(session.contractConditions || '');
  const [ctAdditional, setCtAdditional] = useState(session.contractAdditional || '');
  
  // Dirty tracking for the save pill. One signature string covering every
  // editable field, compared against the last saved state. Doing it this
  // way rather than a setDirty(true) in each onChange means adding a field
  // later only means adding it to sigOf — miss an onChange and the button
  // silently lies about unsaved work.
  const sigOf = (o) => JSON.stringify([
    (o.firm || "").trim(),
    (o.zips || "").trim(),
    !!o.paused,
    [...(o.days || [])].sort(),
    [...(o.slots || [])].sort(),
    // The on-site calendar. Missing until 28 Sep 2026, so a change made
    // only here never marked the page dirty: the button sat on "Saved"
    // and nothing was sent. baseSig and currentSig already passed both.
    [...(o.oDays || [])].sort(),
    [...(o.oSlots || [])].sort(),
    (o.img1 || "").trim(), (o.img2 || "").trim(), (o.img3 || "").trim(),
    (o.hero || "").trim(),
    [...(o.types || [])].sort(),
    [...(o.specs || [])].sort(), !!o.refinishOnly,
    String(o.minBudget ?? ''), String(o.feeRate ?? ''),
    String(o.renewalMonths ?? ''),
    ['hero', 'p1', 'p2', 'p3'].map(k => ((o.caps || {})[k] || '').trim()),
    o.ctIncluded || '', o.ctKeyTerms || '', o.ctSeparate || '',
    o.ctExcluded || '', o.ctConditions || '', o.ctAdditional || '',
  ]);

  const [savedSig, setSavedSig] = useState(null);

  const _sessImgs = (session.portfolioImages || "").split(",").map(s => s.trim()).filter(Boolean);
  const baseSig = sigOf({
    firm: session.firm, zips: session.servicePrefixes, paused: session.paused,
    days:  (session.scopifyDay || "").split(";").map(s => s.trim()).filter(Boolean),
    slots: (session.slotTimes  || "").split(";").map(s => s.trim()).filter(Boolean),
    oDays: (session.onsiteDay  || "").split(";").map(s => s.trim()).filter(Boolean),
    oSlots:(session.onsiteSlotTimes || "").split(";").map(s => s.trim()).filter(Boolean),
    img1: _sessImgs[0], img2: _sessImgs[1], img3: _sessImgs[2],
    hero: session.heroImage,
    types: (session.projectTypes || "").split(",").filter(Boolean),
    specs: (session.specializations || "").split(";").map(s => s.trim()).filter(Boolean),
    refinishOnly: !!session.takesRefinishOnly,
    minBudget: session.minBudget != null && session.minBudget !== '' ? String(session.minBudget) : '0',
    feeRate:   session.feeRate   != null && session.feeRate   !== '' ? String(session.feeRate)   : '',
    renewalMonths: session.renewalMonths != null && session.renewalMonths !== '' ? String(session.renewalMonths) : '',
    caps: session.captions,
    ctIncluded: session.contractIncluded, ctKeyTerms: session.contractKeyTerms,
    ctSeparate: session.contractSeparate, ctExcluded: session.contractExcluded,
    ctConditions: session.contractConditions,
    ctAdditional: session.contractAdditional,
  });

  const currentSig = sigOf({
    firm, zips: serviceZips, paused, days: scopifyDay, slots: slotTimes,
    oDays: onsiteDay, oSlots: onsiteSlots,
    img1, img2, img3, hero: heroImage, types: projectTypes,
    specs: specializations, refinishOnly: takesRefinishOnly,
    minBudget, feeRate, renewalMonths, caps: captions,
    ctIncluded, ctKeyTerms, ctSeparate, ctExcluded, ctConditions, ctAdditional,
  });

  const dirty = currentSig !== (savedSig ?? baseSig);

  useEffect(() => {
    setCtIncluded(session.contractIncluded || '');
    setCtKeyTerms(session.contractKeyTerms || '');
    setCtSeparate(session.contractSeparate || '');
    setCtExcluded(session.contractExcluded || '');
    setCtConditions(session.contractConditions || '');
    setCtAdditional(session.contractAdditional || '');
  }, [session.contractIncluded, session.contractKeyTerms, session.contractSeparate,
      session.contractExcluded, session.contractConditions, session.contractAdditional]);

  // At least ONE section carries the contract. Not Additional Terms
  // specifically — an architect who writes full General Conditions should not
  // be forced to write Part 7 as well.
  const hasContractTerms = [ctIncluded, ctKeyTerms, ctSeparate, ctExcluded, ctConditions, ctAdditional]
    .some(v => String(v || '').trim().length > 0);

  // Parse existing images and project types from session
  useEffect(() => {
    const imgs = (session.portfolioImages || "").split(",").map(s => s.trim()).filter(Boolean);
    setImg1(imgs[0] || "");
    setImg2(imgs[1] || "");
    setImg3(imgs[2] || "");
    setHeroImage(session.heroImage || "");
    setProjectTypes((session.projectTypes || "").split(",").filter(Boolean));
    const c = session.captions || {};
    setCaptions({ hero: c.hero || "", p1: c.p1 || "", p2: c.p2 || "", p3: c.p3 || "" });
  }, [session.portfolioImages, session.heroImage, session.projectTypes, session.captions]);

  // HubSpot multi-value enumerations come back SEMICOLON-delimited,
  // unlike portfolio images and project types which this app stores
  // comma-delimited in plain string properties. Don't unify them —
  // the delimiter is HubSpot's choice, not ours.
  useEffect(() => {
    setScopifyDay((session.scopifyDay || "").split(";").map(s => s.trim()).filter(Boolean));
    setSlotTimes((session.slotTimes || "").split(";").map(s => s.trim()).filter(Boolean));
    setOnsiteDay((session.onsiteDay || "").split(";").map(s => s.trim()).filter(Boolean));
    setOnsiteSlots((session.onsiteSlotTimes || "").split(";").map(s => s.trim()).filter(Boolean));
    setPaused(!!session.paused);
    setSpecializations((session.specializations || "").split(";").map(s => s.trim()).filter(Boolean));
    setTakesRefinishOnly(!!session.takesRefinishOnly);
  }, [session.scopifyDay, session.slotTimes, session.onsiteDay,
      session.onsiteSlotTimes, session.paused,
      session.specializations, session.takesRefinishOnly]);

  function toggleType(val) {
    setProjectTypes(prev =>
      prev.includes(val) ? prev.filter(t => t !== val) : [...prev, val]
    );
    setSaveMsg("");
    setSaveError("");
  }
  function toggleSpec(val) {
    setSpecializations(prev => {
      if (prev.includes(val)) return prev.filter(t => t !== val);
      if (prev.length >= SPEC_MAX) return prev;   // cap; the chip reads disabled
      return [...prev, val];
    });
    setSaveMsg("");
    setSaveError("");
  }

  function toggleDay(val) {
    setScopifyDay(prev =>
      prev.includes(val) ? prev.filter(d => d !== val) : [...prev, val]
    );
    setSaveMsg("");
    setSaveError("");
  }

  function toggleSlot(val) {
    setSlotTimes(prev =>
      prev.includes(val) ? prev.filter(t => t !== val) : [...prev, val]
    );
    setSaveMsg("");
    setSaveError("");
  }

  // Days and slots CROSS-PRODUCT: Wed+Thu with 12:30 and 4:30 is
  // four bookable slots a week. Tuesday is excluded here because
  // overflow is a relief valve, not capacity.
  const standingDays = scopifyDay.filter(d => STANDING_DAY_VALUES.includes(d));
  const bookableSlots = standingDays.length * slotTimes.length;
  const hasAvailability = bookableSlots >= MIN_BOOKABLE_SLOTS;

  // ── Cross-calendar collision ──────────────────────────────
  // Availability is a CROSS-PRODUCT — get-slots.js generates day × time on
  // every call — so a cell is shared exactly when the two calendars overlap
  // on BOTH axes. Overlapping on one is fine and is the normal case.
  //
  // Since the on-site times diverged to 9:30/4:30, the ONLY value present on
  // both calendars is 4:30-5:30, so this can now only fire on a shared day
  // where both take 4:30. Rare, still real: an architect cannot be on a video
  // call and standing in someone's kitchen in the same hour.
  //
  // Every day counts here, overflow included — the overflow tier throttles
  // when a day is OFFERED to a homeowner, not whether it can be booked.
  //
  // update-profile.js enforces the same rule on write; that is the
  // guarantee, this only makes the collision unreachable in the UI.
  const onsiteBookable = onsiteDay.length * onsiteSlots.length;
  const sharesATime = slotTimes.some(t => onsiteSlots.includes(t));
  const sharesADay  = scopifyDay.some(d => onsiteDay.includes(d));
  const dayBlockedForOnsite  = d => scopifyDay.includes(d) && sharesATime;
  const slotBlockedForOnsite = t => slotTimes.includes(t) && sharesADay;

  function toggleOnsiteDay(val) {
    setOnsiteDay(prev => prev.includes(val) ? prev.filter(d => d !== val) : [...prev, val]);
    setSaveMsg("");
  }
  function toggleOnsiteSlot(val) {
    setOnsiteSlots(prev => prev.includes(val) ? prev.filter(t => t !== val) : [...prev, val]);
    setSaveMsg("");
  }
  const images = [img1, img2, img3].filter(s => s.trim().length > 0);
  const hasThreeImages = images.length >= 3;
  const hasHeroImage = heroImage.trim().length > 0;
  const hasAllImages = hasThreeImages && hasHeroImage;
  const hasProjectType = projectTypes.length > 0;
  const hasSpecialization = specializations.length >= SPEC_MIN;
  const specGateOn = Date.now() >= SPEC_GATE_AT;
  // Mirrors update-profile.js's band exactly. Without a rate an architect
  // reaches drafting and the contract refuses to render, so this gates
  // matching rather than surfacing the failure days later.
  const feeRateNum = parseFloat(feeRate);
  const hasFeeRate = Number.isFinite(feeRateNum) && feeRateNum >= 3 && feeRateNum <= 20;
  // Matches update-profile.js's 6-36 band. Neither this nor hasFeeRate gates
  // scopify_profile_complete any more — that flag means presentable, and
  // contract readiness is enforced at draft time. The dot is guidance, not a
  // lock.
  const renewalNum = parseInt(renewalMonths, 10);
  const hasRenewal = Number.isFinite(renewalNum) && renewalNum >= 6 && renewalNum <= 36;
  // A contract cannot be issued without terms, and match-architects never
  // offers an incomplete profile — so an architect without terms never
  // receives a QPO, and the gap surfaces on their own profile page rather
  // than at draft time.
  const isComplete = hasAvailability && hasAllImages && hasProjectType &&
    (!specGateOn || hasSpecialization) &&
    hasFeeRate && hasContractTerms;

  async function handleSave() {
    setSaveMsg("");
    setSaveError("");

    // Service area: one or more 3-digit ZIP prefixes, comma-separated.
    // Only enforce when the field was edited, so existing values
    // (beta entries, legacy "07*") are preserved as-is.
    const originalZips = (session.servicePrefixes || "").trim();
    let zipToSave = serviceZips.trim();
    if (zipToSave !== originalZips) {
      const prefixes = zipToSave.split(',').map(s => s.trim()).filter(Boolean);
      if (prefixes.length && !prefixes.every(p => /^\d{3}$/.test(p))) {
        setSaveError("Each service area must be a 3-digit ZIP prefix (e.g. 070, 071).");
        return;
      }
      zipToSave = prefixes.join(', ');
    }

    setSaving(true);

    try {
      const res = await fetch("/.netlify/functions/update-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: session.contactId,
          // schedulingUrl is deliberately NOT sent. update-profile.js
          // is presence-aware: omitting the key leaves the legacy
          // value intact. Sending '' would blank every architect's
          // external link, which is still the live booking path.
          scopifyDay,
          slotTimes,
          onsiteDay,
          onsiteSlotTimes: onsiteSlots,
          paused,
          // portfolioImages / heroImage are NOT sent from the OS any more —
          // they are placed by the admin upload tool. See the read-only
          // block in the Portfolio tab.
          projectTypes,
          specializations,
          takesRefinishOnly,
          // Always sent, blank included — clearing a caption must be possible.
          captions: Object.fromEntries(CAPTION_SLOTS.map(k =>
            [k, (captions[k] || '').trim().slice(0, CAPTION_MAX)])),
          firm: firm.trim(),
          serviceZips: zipToSave,
          minBudget: minBudget === '' ? null : parseInt(minBudget, 10),
          // Omitted when blank so a partial save can't wipe an existing
          // rate — update-profile.js is presence-aware.
          ...(feeRate.trim() === '' ? {} : { feeRate: parseFloat(feeRate) }),
          // Same blank-means-leave-alone contract as feeRate. Sending ''
          // would be rejected by the 6-36 validation; omitting it preserves
          // whatever is stored.
          ...(renewalMonths.trim() === '' ? {} : { renewalMonths: parseInt(renewalMonths, 10) }),
          // Always sent, including blank — clearing a section has to be
          // possible, unlike feeRate where blank means "leave it alone".
          contractIncluded:   ctIncluded,
          contractKeyTerms:   ctKeyTerms,
          contractSeparate:   ctSeparate,
          contractExcluded:   ctExcluded,
          contractConditions: ctConditions,
          contractAdditional: ctAdditional,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setSaveError(data.error || "Failed to save.");
        return;
      }

      // Update session in storage
      const updatedSession = {
        ...session,
        firm: firm.trim(),
        servicePrefixes: zipToSave,
        scopifyDay: scopifyDay.join(";"),
        slotTimes: slotTimes.join(";"),
        onsiteDay: onsiteDay.join(";"),
        onsiteSlotTimes: onsiteSlots.join(";"),
        paused,
        portfolioImages: session.portfolioImages || "",
        heroImage: session.heroImage || "",
        captions: Object.fromEntries(CAPTION_SLOTS.map(k =>
          [k, (captions[k] || '').trim().slice(0, CAPTION_MAX)])),
        projectTypes: projectTypes.join(","),
        specializations: specializations.join(";"),
        takesRefinishOnly,
        minBudget: minBudget === '' ? null : parseInt(minBudget, 10),
        feeRate: feeRate.trim() === '' ? null : parseFloat(feeRate),
        renewalMonths: renewalMonths.trim() === '' ? null : parseInt(renewalMonths, 10),
        contractIncluded:   ctIncluded,
        contractKeyTerms:   ctKeyTerms,
        contractSeparate:   ctSeparate,
        contractExcluded:   ctExcluded,
        contractConditions: ctConditions,
        contractAdditional: ctAdditional,
        profileComplete: data.profileComplete,
      };
      sessionStorage.setItem("scopify-os-session", JSON.stringify(updatedSession));
      localStorage.setItem("scopify-os-session", JSON.stringify(updatedSession));
            setSavedSig(currentSig);

      if (data.profileComplete) {
        if (onProfileSaved) onProfileSaved(updatedSession);
            } else {
        setSaveMsg("Saved.");
      }
    } catch (err) {
      console.error("Save profile error:", err);
      setSaveError("Unable to save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const reqDot = (met) => (
    <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: met ? S.green : S.urgent, marginRight: 6 }} />
  );

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      {/* Profile incomplete banner */}
      {!session.profileComplete && (
        <div style={{
          padding: "14px 18px", borderRadius: 6, marginBottom: 20,
          background: S.accentBg, border: `1px solid ${S.amber}40`,
          fontSize: 12, color: S.amber, lineHeight: 1.6,
        }}>
          <strong>Complete your profile to start receiving consultation requests.</strong>
          <div style={{ marginTop: 6, fontSize: 11 }}>
            {reqDot(hasAvailability)} 3 consultation slots
            <span style={{ margin: "0 8px", color: S.light }}>·</span>
            {reqDot(hasAllImages)} 3 portfolio images + hero
            <span style={{ margin: "0 8px", color: S.light }}>·</span>
            {reqDot(hasProjectType)} At least 1 project type
            <span style={{ margin: "0 8px", color: S.light }}>·</span>
            {reqDot(hasSpecialization)} At least {SPEC_MIN} aspirations{specGateOn ? '' : ' (required from 21 Sep)'}
            <span style={{ margin: "0 8px", color: S.light }}>·</span>
            {reqDot(hasFeeRate)} Your fee rate
          </div>
        </div>
      )}

      <Section>
        <div className="sc-glass-card" style={{ borderRadius: 8, padding: "20px 24px" }}>

          {/* Groups behind underline tabs (23 Sep 2026), the same language as
              the main nav. Short labels keep all five on one line at 640px;
              the full name and a one-line description sit in the heading
              below the bar. The bar scrolls sideways on a narrow screen
              rather than wrapping. The red dot marks unmet requirements. */}
          {(() => {
            const tabs = [
              ['firm',      'Firm',         true,
                'Firm information', 'Name, firm, and credentials as homeowners see them.'],
              ['avail',     'Availability', hasAvailability,
                'Consultation availability', 'The day and times homeowners can book a video consultation.'],
              ['portfolio', 'Portfolio',    hasAllImages && hasProjectType && hasSpecialization,
                'Portfolio and project preferences', 'Photos, project types, and the aspirations that match a practice to a homeowner\u2019s goals.'],
              ['contract',  'Contract',     hasContractTerms,
                'Contract template', 'Fee rate and the terms carried into every contract issued through Scopify.'],
              // My Account: password and card on file (29 Sep 2026). The red
              // dot shows only when the next acceptance would need a card
              // that isn't there, since a card is optional until then.
              ['account',   'My Account',   !(billing && billing.needsCardToAccept && !(session.cardLabel || '').trim()),
                'My account', session.billingPlan === 'internal'
                  ? 'Your sign-in password, and a test card.'
                  : 'Your sign-in password, the card your Scopify statements bill to, and the statements themselves.'],
            ];
            const active = tabs.find(t => t[0] === tab) || tabs[0];
            return (<React.Fragment>
              <div className="sc-ptabs" role="tablist">
                {tabs.map(([k, label, met]) => (
                  <button key={k} role="tab" aria-selected={tab === k}
                    onClick={() => { setTab(k); setSaveMsg(""); }}
                    className={`sc-ptab${tab === k ? ' on' : ''}`}>
                    {!met && reqDot(false)}{label}
                  </button>
                ))}
              </div>
              <div className="sc-phead">{active[3]}</div>
              <div className="sc-psub">{active[4]}</div>
            </React.Fragment>);
          })()}

          {tab === 'firm' && (<React.Fragment>
          {/* Read-only fields */}
          <div style={{ display: "flex", gap: 16, padding: "10px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ width: 140, flexShrink: 0, ...labelStyle, paddingTop: 8 }}>Name</div>
            <div style={{ flex: 1, fontSize: 13, color: S.body, paddingTop: 6 }}>{session.name || "—"}</div>
          </div>
          <div style={{ display: "flex", gap: 16, padding: "10px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ width: 140, flexShrink: 0, ...labelStyle, paddingTop: 8 }}>Email</div>
            <div style={{ flex: 1, fontSize: 13, color: S.body, paddingTop: 6 }}>{session.email || "—"}</div>
          </div>

          {/* Editable: Firm */}
          <div style={{ display: "flex", gap: 16, padding: "10px 0", borderBottom: `1px solid ${S.borderLight}`, alignItems: "center" }}>
            <div style={{ width: 140, flexShrink: 0, ...labelStyle }}>Firm Name</div>
            <input value={firm} onChange={e => { setFirm(e.target.value); setSaveMsg(""); }} style={{ ...inputStyle, flex: 1 }} placeholder="Your Architecture Firm" />
          </div>

          {/* Editable: Service ZIPs */}
        <div style={{ padding: "10px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <div style={{ width: 140, flexShrink: 0, ...labelStyle }}>Service Area Prefixes</div>
              <input value={serviceZips} onChange={e => { setServiceZips(e.target.value.replace(/[^\d,\s]/g, '')); setSaveMsg(""); }} inputMode="numeric" style={{ ...inputStyle, flex: 1 }} placeholder="070, 071, 073" />
            </div>
            <div style={{ fontSize: 10, color: S.light, marginTop: 4, marginLeft: 156, fontFamily: "'Roboto Mono',monospace" }}>
              First 3 digits of ZIP codes you serve — e.g. 070, 071
            </div>
          </div>


          </React.Fragment>)}

          {tab === 'avail' && (<React.Fragment>
          {/* Editable: Scopify Day (required) */}
          <div style={{ padding: "14px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ ...sectionTitleStyle, marginBottom: 4 }}>
              {reqDot(hasAvailability)} Your Consultation Afternoons
            </div>
            <div style={{ fontSize: 11, color: S.muted, marginBottom: 10, lineHeight: 1.5, textWrap: "balance" }}>
              Homeowners book 60-minute consultations only on these afternoons. Pick the days and times that work every week.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {SCOPIFY_DAY_OPTIONS.filter(d => d.tier === "standing").map(opt => {
                const selected = scopifyDay.includes(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => toggleDay(opt.value)}
                    style={{
                      padding: "8px 16px", borderRadius: 20, cursor: "pointer",
                      fontSize: 12, fontWeight: 600, transition: "all 0.15s",
                      background: selected ? S.green : S.offWhite,
                      color: selected ? S.white : S.body,
                      border: `1px solid ${selected ? S.green : S.border}`,
                    }}
                  >
                    {selected && "✓ "}{opt.label}
                  </div>
                );
              })}
            </div>

            {/* Slot times */}
            <div style={{ ...sectionTitleStyle, marginTop: 16, marginBottom: 8 }}>Times</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {SLOT_TIME_OPTIONS.map(opt => {
                const selected = slotTimes.includes(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => toggleSlot(opt.value)}
                    style={{
                      padding: "8px 16px", borderRadius: 20, cursor: "pointer",
                      fontSize: 12, fontWeight: 600, transition: "all 0.15s",
                      fontFamily: "'Roboto Mono',monospace",
                      background: selected ? S.green : S.offWhite,
                      color: selected ? S.white : S.body,
                      border: `1px solid ${selected ? S.green : S.border}`,
                    }}
                  >
                    {selected && "✓ "}{opt.label}
                  </div>
                );
              })}
            </div>

            {/* Live count — the same arithmetic the backend gates on,
                so the architect never gets a surprise at save time. */}
            <div style={{
              marginTop: 12, fontSize: 11,
              fontFamily: "'Roboto Mono',monospace",
              color: hasAvailability ? S.green : S.amber,
            }}>
              {bookableSlots === 0
                ? "Select at least one day and one time — 3 slots a week minimum."
                : `${bookableSlots} slot${bookableSlots === 1 ? "" : "s"} a week` +
                  (hasAvailability ? "" : ` — ${MIN_BOOKABLE_SLOTS} is the minimum`)}
            </div>

            {/* Overflow day. Presented as a relief valve, not capacity:
                it is only offered to a homeowner when the standing days
                have nothing bookable inside their window. */}
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px dashed ${S.borderLight}` }}>
              <div style={{ ...sectionTitleStyle, marginBottom: 4 }}>Overflow Day</div>
              <div style={{ fontSize: 11, color: S.muted, marginBottom: 10, lineHeight: 1.5, textWrap: "balance" }}>
                Offered only when a homeowner can't find a time on your regular afternoons. Same times apply.
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {SCOPIFY_DAY_OPTIONS.filter(d => d.tier === "overflow").map(opt => {
                  const selected = scopifyDay.includes(opt.value);
                  return (
                    <div
                      key={opt.value}
                      onClick={() => toggleDay(opt.value)}
                      style={{
                        padding: "8px 16px", borderRadius: 20, cursor: "pointer",
                        fontSize: 12, fontWeight: 600, transition: "all 0.15s",
                        background: selected ? S.accent : S.offWhite,
                        color: selected ? S.white : S.body,
                        border: `1px solid ${selected ? S.accent : S.border}`,
                      }}
                    >
                      {selected && "✓ "}{opt.label}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── On-Site Consult Times ──────────────────────────────
              A SEPARATE calendar, not a mode of the one above. A site visit
              is travel plus a walkthrough at the house, so it cannot share
              an hour with a video call — any cell the video grid already
              claims renders unpickable here rather than being refused at
              save. The times are deliberately the ends of the day: most
              homeowners can't host a walkthrough mid-workday.

              Empty is a real answer. An architect who doesn't do site visits
              leaves this blank, no floor applies, and their homeowners are
              never asked to hold one. */}
          <div style={{ padding: "14px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ ...sectionTitleStyle, marginBottom: 4 }}>
              On-Site Consult Times
            </div>
            <div style={{ fontSize: 11, color: S.muted, marginBottom: 10, lineHeight: 1.5, textWrap: "balance" }}>
              When you can walk a house — Wednesday through Friday, the same standing
              days as your consultations. Homeowners hold one of these when they book
              a video consultation, and you release it at the end of the call if you
              don't need the visit. Leave blank if you don't do site visits.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {/* STANDING days only. Overflow is a throttle on virtual capacity —
                  it withholds Tuesday until the standing days come back empty —
                  and a site-visit grid has nothing to throttle. Mapping all four
                  put Tuesday on the row purely because the tier ordering lists it
                  last, which is an accident of the data, not a decision. Filtering
                  here also restores weekday order. */}
              {SCOPIFY_DAY_OPTIONS.filter(d => d.tier === "standing").map(opt => {
                const selected = onsiteDay.includes(opt.value);
                const blocked = !selected && dayBlockedForOnsite(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => { if (!blocked) toggleOnsiteDay(opt.value); }}
                    title={blocked
                      ? `${opt.label} is a video day at a time you've picked here. Change the time on one calendar first.`
                      : undefined}
                    style={{
                      padding: "8px 16px", borderRadius: 20,
                      cursor: blocked ? "not-allowed" : "pointer",
                      fontSize: 12, fontWeight: 600, transition: "all 0.15s",
                      background: selected ? S.accent : S.offWhite,
                      color: selected ? S.white : (blocked ? S.light : S.body),
                      border: `1px solid ${selected ? S.accent : S.border}`,
                      opacity: blocked ? 0.45 : 1,
                      textDecoration: blocked ? "line-through" : "none",
                    }}
                  >
                    {selected && "✓ "}{opt.label}
                  </div>
                );
              })}
            </div>

            <div style={{ ...sectionTitleStyle, marginTop: 16, marginBottom: 8 }}>Times</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {ONSITE_SLOT_TIME_OPTIONS.map(opt => {
                const selected = onsiteSlots.includes(opt.value);
                const blocked = !selected && slotBlockedForOnsite(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => { if (!blocked) toggleOnsiteSlot(opt.value); }}
                    title={blocked
                      ? `You take video calls at this time on a day you've picked here. Change the days on one calendar first.`
                      : undefined}
                    style={{
                      padding: "8px 16px", borderRadius: 20,
                      cursor: blocked ? "not-allowed" : "pointer",
                      fontSize: 12, fontWeight: 600, transition: "all 0.15s",
                      fontFamily: "'Roboto Mono',monospace",
                      background: selected ? S.accent : S.offWhite,
                      color: selected ? S.white : (blocked ? S.light : S.body),
                      border: `1px solid ${selected ? S.accent : S.border}`,
                      opacity: blocked ? 0.45 : 1,
                      textDecoration: blocked ? "line-through" : "none",
                    }}
                  >
                    {selected && "✓ "}{opt.label}
                  </div>
                );
              })}
            </div>

            <div style={{
              marginTop: 12, fontSize: 11,
              fontFamily: "'Roboto Mono',monospace",
              color: onsiteBookable ? S.green : S.muted,
            }}>
              {onsiteBookable === 0
                ? "No site-visit times set — homeowners won't be asked to hold one."
                : `${onsiteBookable} site visit${onsiteBookable === 1 ? "" : "s"} a week`}
            </div>
          </div>

          {/* Editable: Pause */}
          {/* Roster-level. Removes the architect from MATCHING only —
              QPOs already in the Inbox are untouched and are resolved
              by declining them ("Too Many Active Projects").
              Given a green band rather than a plain row because it was
              invisible sitting below four rows of neutral fields. */}
          <div style={{
            margin: "18px 0 4px", padding: "16px 20px", borderRadius: 6,
            background: paused ? S.greenDark : S.green,
            transition: "background 0.15s",
          }}>
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
              <div style={{ flex: 1 }}>
                <div style={{ ...sectionTitleStyle, color: S.white, marginBottom: 4 }}>
                  Pause New Requests
                </div>
                <div style={{
                  fontSize: 11, lineHeight: 1.5, textWrap: "balance",
                  color: paused ? PAUSE_ON : "rgba(255,255,255,0.78)",
                }}>
                  {paused
                    ? "You're paused. No new QPOs will be routed to you. Anything already in your Inbox still needs a decision."
                    : "Booked solid? Pause to stop new QPOs while you clear the work. Turn it back on any time."}
                </div>
              </div>
              <div
                onClick={() => { setPaused(p => !p); setSaveMsg(""); setSaveError(""); }}
                style={{
                  flexShrink: 0, marginTop: 2,
                  width: 44, height: 24, borderRadius: 12, cursor: "pointer",
                  background: paused ? PAUSE_ON : "rgba(255,255,255,0.28)",
                  border: `1px solid ${paused ? PAUSE_ON : "rgba(255,255,255,0.35)"}`,
                  transition: "background 0.15s, border-color 0.15s",
                  position: "relative",
                }}
              >
                <div style={{
                  position: "absolute", top: 2, left: paused ? 22 : 2,
                  width: 18, height: 18, borderRadius: 9,
                  background: paused ? S.greenDark : S.white,
                  transition: "left 0.15s, background 0.15s",
                }} />
              </div>
            </div>
            {paused && (
              <div style={{
                marginTop: 12, padding: "8px 12px", borderRadius: 4,
                background: "rgba(0,0,0,0.22)",
                fontSize: 11, fontWeight: 700, color: PAUSE_ON,
                fontFamily: "'Roboto Mono',monospace",
              }}>
                PAUSED — you're out of matching until you switch this off.
              </div>
            )}
          </div>

          </React.Fragment>)}

          {tab === 'portfolio' && (<React.Fragment>
          {/* Editable: Aspirations (3 to 6). The homeowner's goal chips seen
              from the practice side; the overlap is what ranks this practice
              for a QPO. Not competence — every architect can do all of it —
              but what this practice chases. First block on the tab. */}
          <div style={{ padding: "14px 0" }}>
            <div style={{ ...questionStyle, marginBottom: 4, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span>{reqDot(hasSpecialization)} What does your architecture aspire to?</span>
              <span style={{ fontSize: 11, color: S.muted, fontWeight: 400, fontFamily: "'Roboto Mono',monospace", letterSpacing: 0 }}>{specializations.length} of {SPEC_MAX}</span>
            </div>
            <div style={{ fontSize: 12, color: S.muted, marginBottom: 10, lineHeight: 1.45 }}>
              Don't tell us about your skills, your deliverables, your process — as architects, we can all do it. Instead, tell us what you chase. Great residential architecture finds success where homeowners' goals and your aspirations converge. Select {SPEC_MIN} to {SPEC_MAX} below that reflect what you pursue — your gut, your principles. We'll bring you the homeowners who need what you want.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {SPECIALIZATION_OPTIONS.map(opt => {
                const selected = specializations.includes(opt.value);
                const full = !selected && specializations.length >= SPEC_MAX;
                return (
                  <div
                    key={opt.value}
                    onClick={() => !full && toggleSpec(opt.value)}
                    title={full ? `Up to ${SPEC_MAX} — remove one to pick another` : undefined}
                    style={{
                      padding: "8px 16px", borderRadius: 20, cursor: full ? "not-allowed" : "pointer",
                      fontSize: 13, fontWeight: 600, transition: "all 0.15s",
                      background: selected ? S.green : S.offWhite,
                      color: selected ? S.white : S.body,
                      border: `1px solid ${selected ? S.green : S.border}`,
                      opacity: full ? 0.45 : 1,
                    }}
                  >
                    {selected && "✓ "}{opt.label}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Portfolio images and hero: READ-ONLY here (14 Sep 2026).
              Scopify places these through the admin upload tool at
              img.scopifyapp.com/img/<contactId>/… — a typed URL would fight
              that path (and a bad one 400s at the CDN and silently flips the
              profile incomplete). The OS no longer sends these fields;
              update-profile.js is presence-aware, so they are left alone.
              Architect self-upload is the post-launch version. */}
          <div style={{ padding: "14px 0", borderTop: `1px solid ${S.border}` }}>
            <div style={{ ...questionStyle, marginBottom: 6 }}>
              {reqDot(hasAllImages)} Portfolio Images (3 required) and Hero Image
            </div>
            <div style={{ fontSize: 10, color: S.light, marginBottom: 10, fontFamily: "'Roboto Mono',monospace", lineHeight: 1.6 }}>
              Three portfolio images and one hero image are required — your profile
              is incomplete until all four are placed. The hero is the banner
              homeowners in your service area see on the Scopify landing page,
              with your firm named beneath it. Send all four to{' '}
              <a href="mailto:support@scopifyapp.com" style={{ color: S.green }}>support@scopifyapp.com</a>
              {' '}— landscape, 1600px wide or more — and we place them for you.
            </div>
            {/* Each placed photo with its caption beneath. The caption is the
                photo's alt text everywhere it appears (hero reel, match
                cards). Scopify seeds a default at upload; the architect knows
                whether a kitchen was a renovation or a new build, so theirs
                wins. Empty slots show nothing — the photos themselves are
                still placed by Scopify. */}
            {(() => {
              const placed = [
                ['hero', heroImage, 'Hero — landing page'],
                ['p1', img1, 'Portfolio 1'],
                ['p2', img2, 'Portfolio 2'],
                ['p3', img3, 'Portfolio 3'],
              ].filter(([, url]) => (url || '').trim());
              if (!placed.length) {
                return <div style={{ fontSize: 11, color: S.muted }}>No images placed yet.</div>;
              }
              return (<React.Fragment>
                <div style={{ fontSize: 12, color: S.body, margin: "4px 0 10px", lineHeight: 1.5, textWrap: "balance" }}>
                  <strong>Describe each photo.</strong> A few words on what it is and where
                  — “Kitchen renovation, Montclair NJ.” This is what screen readers
                  announce and what search engines read.
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
                  {placed.map(([slot, url, label]) => (
                    <div key={slot}>
                      <div style={{ aspectRatio: "3 / 2", borderRadius: 4, overflow: "hidden", border: `1px solid ${S.border}`, background: S.offWhite }}>
                        <img src={url.trim()} alt={captions[slot] || label}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          onError={e => { e.target.style.display = "none"; }} />
                      </div>
                      <div style={{ fontSize: 10, color: S.muted, margin: "6px 0 4px", fontFamily: "'Roboto Mono',monospace" }}>{label}</div>
                      <input
                        value={captions[slot]}
                        maxLength={CAPTION_MAX}
                        placeholder="Kitchen renovation, Montclair NJ"
                        onChange={e => { const v = e.target.value; setCaptions(c => ({ ...c, [slot]: v })); setSaveMsg(""); }}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", fontSize: 12,
                                 border: `1px solid ${S.border}`, borderRadius: 4, fontFamily: "'Open Sans',sans-serif", color: S.body }}
                      />
                    </div>
                  ))}
                </div>
              </React.Fragment>);
            })()}
          </div>

          {/* Editable: Project Types (at least 1 required) */}
          <div style={{ padding: "14px 0" }}>
            <div style={{ ...questionStyle, marginBottom: 10 }}>
              {reqDot(hasProjectType)} Preferred Project Types (select at least 1)
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {PROJECT_TYPE_OPTIONS.map(opt => {
                const selected = projectTypes.includes(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => toggleType(opt.value)}
                    style={{
                      padding: "8px 16px", borderRadius: 20, cursor: "pointer",
                      fontSize: 12, fontWeight: 600, transition: "all 0.15s",
                      background: selected ? S.green : S.offWhite,
                      color: selected ? S.white : S.body,
                      border: `1px solid ${selected ? S.green : S.border}`,
                    }}
                  >
                    {selected && "✓ "}{opt.label}
                  </div>
                );
              })}
            </div>
          </div>



          {/* Refinish-only projects: a yes/no, default No. Feeds a hard filter
              in match-architects — a QPO where every room is Replace / Refinish
              only is offered only to practices that said Yes. */}
          <div style={{ padding: "14px 0", borderTop: `1px solid ${S.border}` }}>
            <div style={{ ...questionStyle, marginBottom: 8 }}>
              Would you take on a project consisting of multiple-space refinishing only?
            </div>
            <div style={{ fontSize: 12, color: S.muted, marginBottom: 10, lineHeight: 1.45 }}>
              New finishes, fixtures and cabinetry in several rooms, no change to the plan or the volume. Some practices take this work; many don't. We only send it to those that do.
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {[[true, 'Yes, send me these'], [false, 'No, skip these']].map(([v, label]) => {
                const selected = takesRefinishOnly === v;
                return (
                  <div key={String(v)} onClick={() => { setTakesRefinishOnly(v); setSaveMsg(""); setSaveError(""); }}
                    style={{
                      padding: "8px 16px", borderRadius: 20, cursor: "pointer",
                      fontSize: 13, fontWeight: 600, transition: "all 0.15s",
                      background: selected ? S.green : S.offWhite,
                      color: selected ? S.white : S.body,
                      border: `1px solid ${selected ? S.green : S.border}`,
                    }}>
                    {selected && "✓ "}{label}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Editable: Preferred Minimum Project Construction Budget. Last
              block on the tab — a filter, not an aspiration. */}
          <div style={{ padding: "14px 0", borderTop: `1px solid ${S.border}` }}>
            <div style={{ ...questionStyle, marginBottom: 6 }}>
              Preferred minimum project construction budget
            </div>
            <div style={{ fontSize: 12, color: S.muted, marginBottom: 10, lineHeight: 1.45 }}>
              Your construction budget floor. QPOs below it won't be routed to you.
            </div>
            <select
              value={minBudget}
              onChange={e => { setMinBudget(e.target.value); setSaveMsg(""); }}
              style={{ ...inputStyle, maxWidth: 360, cursor: "pointer" }}
            >
              {MIN_BUDGET_TIERS.map(t => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          </React.Fragment>)}

          {tab === 'contract' && (<React.Fragment>
          {/* Top-of-tab framing (29 Sep 2026). The seeded text is a starting
              template, not the architect's agreement; every section is theirs
              to adapt. Stated once, here, rather than inside Part 7. */}
          <div style={{ padding: '14px 16px', marginBottom: 14, borderRadius: 6, background: S.greenPale, border: `1px solid ${S.green}33` }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: S.greenDark, fontFamily: "'Open Sans',sans-serif", marginBottom: 4 }}>
              Make this contract yours
            </div>
            <div style={{ fontSize: 12, color: S.body, fontFamily: "'Open Sans',sans-serif", lineHeight: 1.6, textWrap: 'pretty' }}>
              Every section below is a generic starting point. Edit each section as needed so you can use this template as your own standard contract agreement. Scopify fills in the homeowner's goals, the scope, the fee and the
              timeline from each outline.
            </div>
          </div>
          <div style={{ padding: "10px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <div style={{ width: 140, flexShrink: 0, ...labelStyle }}>{reqDot(hasFeeRate)} Your Fee Rate</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1 }}>
                <input
                  value={feeRate}
                  onChange={e => { setFeeRate(e.target.value.replace(/[^\d.]/g, '')); setSaveMsg(""); }}
                  inputMode="decimal"
                  placeholder="7.5"
                  style={{ ...inputStyle, width: 90 }}
                />
                <span style={{ ...labelStyle, marginBottom: 0 }}>% of construction cost</span>
              </div>
            </div>
            <div style={{ fontSize: 10, color: S.light, marginTop: 4, marginLeft: 156, fontFamily: "'Roboto Mono',monospace", lineHeight: 1.5, textWrap: "balance" }}>
              Enter a percentage between 3 and 20 — type 7.5 for 7.5%, not 0.075. This is your
              usual rate. You can set a different one for a single project when you send that
              draft, without changing this.
            </div>
          </div>

          <div style={{ padding: "10px 0", borderBottom: `1px solid ${S.borderLight}` }}>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
              <div style={{ width: 140, flexShrink: 0, ...labelStyle }}>{reqDot(hasRenewal)} Renewal Period</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1 }}>
                <input
                  value={renewalMonths}
                  onChange={e => { setRenewalMonths(e.target.value.replace(/[^\d]/g, '')); setSaveMsg(""); }}
                  inputMode="numeric"
                  placeholder="12"
                  style={{ ...inputStyle, width: 90 }}
                />
                <span style={{ ...labelStyle, marginBottom: 0 }}>months</span>
              </div>
            </div>
            <div style={{ fontSize: 10, color: S.light, marginTop: 4, marginLeft: 156, fontFamily: "'Roboto Mono',monospace", lineHeight: 1.5, textWrap: "balance" }}>
              Between 6 and 36. Prints as a Part 6 clause: if the work is still in progress this
              many months after signing, it continues only under a renewed agreement. Leave blank
              and the clause is omitted rather than invented.
            </div>
          </div>

            <ContractTemplateTab
              included={ctIncluded}       setIncluded={setCtIncluded}
              keyTerms={ctKeyTerms}       setKeyTerms={setCtKeyTerms}
              separate={ctSeparate}       setSeparate={setCtSeparate}
              excluded={ctExcluded}       setExcluded={setCtExcluded}
              conditions={ctConditions}   setConditions={setCtConditions}
              additional={ctAdditional}   setAdditional={setCtAdditional}
              onEdit={() => setSaveMsg("")}
            />
          </React.Fragment>)}

          {tab === 'account' && (<React.Fragment>
            <ChangePassword session={session} />
            <CardSection session={session} billing={billing} onCardSaved={onCardSaved} />
            <StatementsSection session={session} refreshKey={statementsKey} />
          </React.Fragment>)}

        </div>
      </Section>

      {/* Save button + messages */}
      <div style={{ textAlign: "center", marginTop: 8, display: (tab === 'account' && !dirty) ? "none" : "block" }}>
        <button
          onClick={handleSave}
          disabled={saving || !dirty}
          style={{
            padding: "12px 40px", borderRadius: 5, border: "none",
            background: (saving || !dirty) ? S.muted : S.green, color: S.white,
            fontSize: 13, fontWeight: 700,
            cursor: (saving || !dirty) ? "default" : "pointer",
            fontFamily: "'Open Sans',sans-serif",
            transition: "background 120ms ease",
          }}
        >
          {saving ? "Saving..." : (dirty ? "Save Profile" : "Saved")}
        </button>
        {saveMsg && (
          <div style={{ marginTop: 10, fontSize: 11, color: isComplete ? S.green : S.amber, fontFamily: "'Roboto Mono',monospace" }}>
            {saveMsg}
          </div>
        )}
        {saveError && (
          <div style={{ marginTop: 10, fontSize: 11, color: S.urgent }}>{saveError}</div>
        )}
      </div>

      <div style={{ fontSize: 11, color: S.muted, textAlign: "center", fontFamily: "'Roboto Mono',monospace", marginTop: 16 }}>
        Need help? Contact support@scopifyapp.com
      </div>

      <CancelAccount session={session} />
    </div>
  );
}

// The draft discussion thread. One array, both parties, one order — the
// same shape and the same ordering contract.html renders.
//
// TRAP: writability keys off `canComment`, which the server derives from
// the stage. It must NEVER key off ContractOverlay's `readOnly`, which
// describes the DOCUMENT. DraftStatusPanel opens the overlay readOnly at
// draft-under-review — precisely the one stage where the thread is open
// and the architect needs to reply — so keying the composer off readOnly
// would lock the architect out of their own thread at the only moment it
// exists.
function CommentThread({ dealId, comments, canComment, closedReason, rounds, onPosted }) {
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [err, setErr] = useState(null);
  const mono = "'Roboto Mono',monospace";
  const sans = "'Open Sans',sans-serif";

  const when = ms => {
    const d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  };

  async function post() {
    const body = draft.trim();
    if (!body) return;
    setPosting(true);
    setErr(null);
    try {
      const res = await fetch('/.netlify/functions/update-qpo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dealId,
          action: 'post-comment',
          role: 'architect',
          architectEmail: window.__scopifyArchitectEmail || '',
          body,
        }),
      });
      const j = await res.json();
      if (!j || !j.success) {
        setErr((j && j.error) || 'Could not send your comment.');
      } else {
        setDraft('');
        // The server returns the whole thread, so this pane never has to
        // guess what the homeowner added while it was open.
        onPosted(Array.isArray(j.comments) ? j.comments : [], j.draftRounds);
      }
    } catch (e) {
      setErr('Could not reach the server.');
    }
    setPosting(false);
  }

  const idle = posting || !draft.trim();

  return (
    <div>
      <div style={{ fontSize: 12, color: S.muted, fontFamily: sans, lineHeight: 1.6, marginBottom: 16, textWrap: 'balance' }}>
        One thread, shared with the homeowner. Discussion only — nothing here changes the scope, and
        nothing here is rendered onto the contract. You disposition comments when you issue the final.
      </div>

            {/* A review is a TURN, not a message, and it is the HOMEOWNER's — your
          replies do not spend one. There is no cap: the review window is what
          closes the thread. This is a read on how hard the draft is being
          worked, not a budget. */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', gap: 12,
        padding: '7px 10px', marginBottom: 14, borderRadius: 4,
        background: S.offWhite, border: `1px solid ${S.border}`,
        fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase',
      }}>
        <span>Homeowner reviews</span>
        <span style={{ fontWeight: 700, color: S.dark }}>
          {rounds.used} so far
        </span>
      </div>

      {comments.length === 0 && (
        <div style={{ fontSize: 13, color: S.muted, fontFamily: sans, textAlign: 'center', padding: '18px 0 22px' }}>
          No comments yet.
        </div>
      )}

      {comments.map((c, i) => {
        const mine = c.author === 'architect';
        // costAtPost is stamped server-side on every entry. Printed only
        // when it differs from the entry before it, so the thread points at
        // the moment a number moved instead of repeating it on every row.
        const prev = i > 0 ? comments[i - 1].costAtPost : null;
        const moved = i > 0 && c.costAtPost != null && prev != null &&
          Number(c.costAtPost) !== Number(prev);
        return (
          <div key={c.id || i} style={{
            padding: '12px 14px', borderRadius: 6, marginBottom: 10,
            border: `1px solid ${mine ? S.green : S.border}`,
            background: mine ? S.offWhite : S.white,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: S.dark, fontFamily: sans }}>
                {mine ? 'You' : (c.authorName || 'Homeowner')}
              </span>
              <span style={{ fontSize: 10, color: S.muted, fontFamily: mono, whiteSpace: 'nowrap' }}>
                {when(c.at)}
              </span>
            </div>
            <div style={{ fontSize: 13, color: S.body, fontFamily: sans, whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
              {c.body}
            </div>
            {moved && (
              <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, marginTop: 7 }}>
                Low end at this point: {money(c.costAtPost)}
              </div>
            )}
          </div>
        );
      })}

      {canComment ? (
        <div style={{ marginTop: 14 }}>
          <textarea value={draft} maxLength={4000} onChange={e => setDraft(e.target.value)}
            placeholder="Reply to the homeowner, or explain a judgment call behind a line item."
            style={{
              width: '100%', minHeight: 110, padding: '10px 12px', fontSize: 13,
              fontFamily: sans, border: `1px solid ${S.border}`, borderRadius: 4,
              resize: 'vertical', lineHeight: 1.5, boxSizing: 'border-box', color: S.body,
            }} />
          {err && <div style={{ color: '#a33', fontSize: 12, fontFamily: sans, marginTop: 6 }}>{err}</div>}
          <button onClick={post} disabled={idle} style={{
            marginTop: 8, padding: '9px 16px', borderRadius: 4, border: 'none',
            background: idle ? S.borderLight : S.green,
            color: idle ? S.muted : S.white,
            fontSize: 12, fontWeight: 700, fontFamily: sans,
            cursor: idle ? 'default' : 'pointer',
          }}>{posting ? 'Sending…' : 'Send Comment'}</button>
        </div>
      ) : (
        <div style={{
          marginTop: 14, padding: '11px 13px', borderRadius: 4,
          background: S.offWhite, border: `1px solid ${S.border}`,
          fontSize: 11, color: S.muted, fontFamily: mono, lineHeight: 1.5, textWrap: 'balance',
        }}>
          {closedReason === 'window'
            ? 'The review window for this draft has closed.'
            : 'Thread closed. Comments are open while the draft is under review.'}
        </div>
      )}
    </div>
  );
}

// Full-screen contract preview. Same render module and endpoint the
// homeowner hits, so what the architect approves is byte-identical to
// what gets sent. Sending happens from inside the document.
function ContractOverlay({ p, currentStage, onClose, onSend, sending, readOnly }) {
  // ── The issuance gate ─────────────────────────────────────
  // update-qpo.js refuses send-draft and issue-final-contract without
  // confirmTerms: true, on EVERY issuance. Not a one-time onboarding step:
  // the document changes between drafts, a homeowner comment may have moved
  // the fee, and this is the last look before it leaves. The affirmative
  // wording only appears the first time — after that the architect is
  // confirming a document, not re-agreeing to their own boilerplate.
  const [confirmed, setConfirmed] = useState(false);
  // Per-deal rate. Seeded from the deal if one is already stamped, otherwise
  // from the architect's usual rate. Editing here never touches the profile,
  // so 5.5% for one homeowner leaves the next draft at 7.5%.
  const everConfirmed = !!window.__scopifyTermsConfirmedAt;
  const usualRate = window.__scopifyFeeRate;
  const [rate, setRate] = useState(
    p.feeRate != null ? String(p.feeRate)
      : (usualRate != null && usualRate !== '' ? String(usualRate) : '')
  );
  const rateNum = parseFloat(rate);
  const rateValid = Number.isFinite(rateNum) && rateNum >= 3 && rateNum <= 20;
  const rateChanged = String(p.feeRate == null ? '' : p.feeRate) !== rate;

  // ── Cover note (5 Nov 2026) ───────────────────────────────
  // Optional. Rides on send-draft / issue-final-contract, is quoted in the
  // one email that action sends, and lands on the Comments thread. Never
  // rendered onto the contract — draft or final. 700 matches the server cap
  // and the email quote limit, so the homeowner always reads it whole.
  const [note, setNote] = useState('');
  const noteFirst = (capName(p.homeownerName) || '').split(' ')[0] || 'the homeowner';

  // ── Retainer 1 invoice link ───────────────────────────────
  // Required at issue, and update-qpo.js refuses without it there. Seeded
  // from the deal so a re-issue after a revision round does not make the
  // architect retype a link already on file.
  //
  // SHOWN ON THE DRAFT TOO, as of Aug 2026 — optional there, not gated.
  // It never reaches the homeowner's draft and it is not theirs to review;
  // it is here so the architect checks it alongside the scope and the fee
  // schedule, as one of the things that has to be right before a document
  // goes out. The auto-issue path no longer requires a link, so a blank
  // one costs nothing — but the architect who fills it in at draft is the
  // architect whose contract issues itself cleanly when the window closes.
  const [payUrl, setPayUrl] = useState(p.paymentUrl || '');
  const payUrlValid = /^https:\/\/\S+$/i.test(payUrl.trim());
  const payUrlChanged = (p.paymentUrl || '').trim() !== payUrl.trim();

  // Retainer 1, recomputed off the rate INPUT rather than the stored rate,
  // so an architect who edits the rate here sees the invoice amount move
  // before they go build the invoice against it.
  const r1 = (() => {
    const Q = window.QpoCost;
    if (!Q || !rateValid) return null;
    const b = Q.computeFeeBundle(Number(p.lowEndCost) || 0, rateNum);
    return b.retainers ? b.retainers[0] : null;
  })();
  const [html, setHtml] = useState(null);
  const [error, setError] = useState(null);
  const [comments, setComments] = useState([]);
  const [canComment, setCanComment] = useState(false);
  const [closedReason, setClosedReason] = useState(null);
  const [rounds, setRounds] = useState({ used: 0, max: 2 });
  const [tab, setTab] = useState('doc');
  // Firm name for the PRINTED document and the browser tab. Scopify's name
  // must not appear on either: Terms §2 turns on Scopify not being a party
  // to the architect–homeowner agreement, and a printout headed "Scopify
  // Contract" — sitting in a homeowner's file, or in front of a court —
  // says otherwise. The document belongs to the firm that issued it.
  const [firmName, setFirmName] = useState('');
  const isFinal = currentStage === 'issuing-final-contract';

  useEffect(() => {
    let alive = true;
    fetch('/.netlify/functions/get-contract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealId: p.id,
        mode: 'architect',
        architectEmail: window.__scopifyArchitectEmail || '',
      }),
    })
      .then(r => r.json())
      .then(res => {
        if (!alive) return;
        if (!res || !res.success) return setError(res && res.error || 'Could not load the contract.');
        // get-contract returns the thread beside the document; the stage
        // check that decides whether it is writable lives there too.
        setComments(Array.isArray(res.comments) ? res.comments : []);
        setCanComment(!!res.canComment);
        setClosedReason(res.commentsClosedReason || null);
        if (res.draftRounds) setRounds(res.draftRounds);
        try {
          const a = res.architect || {};
          setFirmName(
            String(a.company || '').trim() ||
            [a.firstname, a.lastname].filter(Boolean).join(' ').trim()
          );
          setHtml(window.ContractRender.build(res.deal, res.architect, {
            role: 'architect', frozen: !!res.frozen,
            // Distinguishes "final, about to be issued" from "draft". Without
            // it the renderer sees only frozen=false and labels the document
            // a draft on the very screen carrying the Issue button.
            finalPreview: currentStage === 'issuing-final-contract',
          }));
        } catch (e) {
          setError('The contract loaded but could not be rendered.');
        }
      })
      .catch(() => { if (alive) setError('Could not reach the server.'); });
    return () => { alive = false; };
  // currentStage is read inside — it decides finalPreview. Omitting it
  // would leave a stale draft notice if the stage changed under an open
  // overlay.
  }, [p.id, currentStage]);

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const sans = "'Open Sans',sans-serif";
  const mono = "'Roboto Mono',monospace";

  // PORTALLED TO document.body, and it must stay that way.
  //
  // This overlay renders inside ConsultationRow, and that card now carries
  // backdrop-filter for the glass. An element with backdrop-filter (or
  // filter, or transform) becomes the CONTAINING BLOCK for position:fixed
  // descendants — so `inset: 0` stopped meaning "the viewport" and started
  // meaning "this card". The overlay collapsed to card size, sat in the
  // card's stacking context, and later siblings painted over it.
  //
  // z-index cannot fix that; 9999 inside a clamped context is still clamped.
  // The only reliable fix is to leave the subtree.
  return ReactDOM.createPortal(
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(20,30,24,.55)',
      zIndex: 9999, display: 'flex', flexDirection: 'column',
      alignItems: 'center', padding: '24px 16px', overflowY: 'auto',
    }}>
      {/* Bounded to the viewport and laid out as a column, so the footer —
          which carries the fee rate, the confirmation checkbox, the payment
          link and the ISSUE BUTTON — is always on screen.

          Before this the card had no max-height. It grew past the viewport
          and the outer overlay scrolled instead, but the document pane
          scrolls internally at flex:1, so a cursor over the contract moved
          the document rather than revealing the footer. On a laptop the
          Issue button was simply unreachable: present in the DOM, below the
          fold, with no scroll gesture that would bring it up. */}
      <div onClick={e => e.stopPropagation()} style={{
        background: S.white, borderRadius: 8, width: '100%', maxWidth: 900,
        boxShadow: '0 8px 40px rgba(0,0,0,.3)', overflow: 'hidden',
        maxHeight: 'calc(100vh - 48px)', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '12px 18px', borderBottom: `1px solid ${S.border}`, background: S.offWhite,
          flexShrink: 0,
        }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: S.dark, fontFamily: sans }}>
            {readOnly ? 'Draft Contract — As Sent' : (isFinal ? 'Final Contract — Preview' : 'Draft Contract — Preview')}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {/* Prints into a NEW WINDOW rather than calling window.print() here.
                This overlay is a modal inside a single-page app: printing in
                place would need a stylesheet hiding the nav, the card list and
                the modal chrome, and would break again every time the layout
                moved. Writing the already-rendered HTML into a blank document
                sidesteps all of it, and what comes out is the contract alone —
                the same result contract.html gets on the homeowner's side.
                The browser's own dialog supplies Save as PDF. */}
            {html && (
              <button onClick={() => {
                const w = window.open('', '_blank');
                if (!w) return;   // popup blocked; nothing to clean up
                w.document.write(
                  '<!DOCTYPE html><html><head><meta charset="utf-8">' +
                  // Becomes the tab title AND the default filename when the
                  // browser's dialog saves to PDF, so it is the one string
                  // that follows the document out of the app.
                  '<title>' + ((firmName ? firmName + ' — ' : '') + 'Contract')
                    .replace(/[<>&]/g, '') + '</title>' +
                  '<style>' +
                    'body{margin:0;padding:36px 42px;' +
                      "font-family:'Open Sans',-apple-system,system-ui,sans-serif;" +
                      'font-size:12.5px;line-height:1.6;color:#1a1a18}' +
                    '@page{margin:18mm}' +
                  '</style></head><body>' + html + '</body></html>'
                );
                w.document.close();
                // Fonts and any images must settle before the dialog opens or
                // the first page can render mid-layout.
                w.onload = () => { w.focus(); w.print(); };
              }} style={{
                background: 'none', border: `1px solid ${S.border}`, borderRadius: 4,
                padding: '4px 10px', fontSize: 11, fontFamily: sans, fontWeight: 600,
                color: S.body, cursor: 'pointer',
              }}>Print / Save as PDF</button>
            )}
            <button onClick={onClose} style={{
              background: 'none', border: 'none', fontSize: 20, lineHeight: 1,
              color: S.muted, cursor: 'pointer', padding: '0 4px',
            }}>×</button>
          </div>
        </div>

        <div style={{ display: 'flex', padding: '0 18px', borderBottom: `1px solid ${S.border}`, background: S.offWhite, flexShrink: 0 }}>
          {[['doc', 'Document'], ['comments', `Comments${comments.length ? ` (${comments.length})` : ''}`]].map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              appearance: 'none', background: 'none', border: 'none',
              borderBottom: `2px solid ${tab === k ? S.green : 'transparent'}`,
              marginBottom: -1, padding: '9px 14px', fontFamily: sans, fontSize: 12,
              fontWeight: tab === k ? 700 : 600,
              color: tab === k ? S.dark : S.muted, cursor: 'pointer',
            }}>{label}</button>
          ))}
        </div>

        {/* flex:1 + minHeight:0 — the pair that lets a flex child actually
            shrink. Without minHeight a flex item refuses to go below its
            content size and pushes the footer off again. */}
        <div style={{ padding: '28px 32px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {tab === 'doc' && (
            <React.Fragment>
              {error && <div style={{ color: '#a33', fontSize: 13, fontFamily: sans }}>{error}</div>}
              {!error && !html && <div style={{ color: S.muted, fontSize: 13, fontFamily: sans }}>Loading…</div>}
              {html && <div dangerouslySetInnerHTML={{ __html: html }} />}
            </React.Fragment>
          )}
          {tab === 'comments' && (
            <CommentThread dealId={p.id} comments={comments} canComment={canComment}
              closedReason={closedReason} rounds={rounds}
              onPosted={(list, r) => { setComments(list); if (r) setRounds(r); }} />
          )}
        </div>

        {!readOnly && (
          <div style={{ padding: '14px 18px 0', background: S.offWhite, borderTop: `1px solid ${S.border}`,
            flexShrink: 0, maxHeight: '52vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span style={{ fontSize: 10.5, color: S.muted, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em' }}>
                Fee rate for this project
              </span>
              <input value={rate} inputMode="decimal"
                onChange={e => setRate(e.target.value.replace(/[^\d.]/g, ''))}
                style={{ width: 74, padding: '6px 8px', fontSize: 12.5, fontFamily: mono,
                  border: `1px solid ${rateValid ? S.border : '#a33'}`, borderRadius: 4,
                  boxSizing: 'border-box', color: S.body }} />
              <span style={{ fontSize: 11.5, color: S.muted, fontFamily: sans }}>%</span>
              {rateChanged && usualRate != null && String(usualRate) !== rate && (
                <button onClick={() => setRate(String(usualRate))} style={{
                  appearance: 'none', background: 'none', border: 'none', padding: 0,
                  fontSize: 10.5, color: S.green, fontFamily: mono, cursor: 'pointer',
                  textDecoration: 'underline',
                }}>reset to {usualRate}%</button>
              )}
            </div>
            {!rateValid && (
              <div style={{ fontSize: 10.5, color: '#a33', fontFamily: mono, marginBottom: 8 }}>
                Enter a rate between 3 and 20.
              </div>
            )}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 10.5, color: S.muted, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>
                Note to {noteFirst}
              </div>
              <textarea value={note} maxLength={700} rows={3}
                onChange={e => setNote(e.target.value)}
                placeholder={`Hey ${noteFirst}, heads up on something…`}
                style={{ width: '100%', padding: '7px 9px', fontSize: 12.5, fontFamily: sans,
                  border: `1px solid ${S.border}`, borderRadius: 4, boxSizing: 'border-box',
                  color: S.body, lineHeight: 1.5, resize: 'vertical' }} />
              <div style={{ fontSize: 10.5, color: S.muted, fontFamily: mono, lineHeight: 1.6, marginTop: 4, textWrap: 'balance' }}>
                Optional. Goes in the email with the {isFinal ? 'contract' : 'draft'} and on the Comments tab. Never printed on the contract.
              </div>
            </div>
            {/* A bare text node beside a checkbox inside a flex row with a
                gap becomes its own flex item and gets pushed away from the
                box. The label is wrapped so it reads as one phrase. */}
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', paddingBottom: 4 }}>
              <input type="checkbox" checked={confirmed}
                onChange={e => setConfirmed(e.target.checked)}
                style={{ marginTop: 2, flexShrink: 0, cursor: 'pointer' }} />
              <span style={{ fontSize: 11.5, color: S.body, fontFamily: sans, lineHeight: 1.5, textWrap: 'balance' }}>
                {everConfirmed
                  ? 'I have read this document and it is ready to go to the homeowner.'
                  : 'These are my contract terms. I have read them and they are what I am offering.'}
              </span>
            </label>
            {(
              <div style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 10.5, color: S.muted, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em' }}>
                    Retainer payment link
                  </span>
                  {r1 != null && (
                    <span style={{ fontSize: 11.5, color: S.dark, fontFamily: mono, fontWeight: 700 }}>
                      invoice for {money(r1)}
                    </span>
                  )}
                </div>
                <input value={payUrl} inputMode="url"
                  onChange={e => setPayUrl(e.target.value)}
                  placeholder="https://…"
                  style={{ width: '100%', padding: '7px 9px', fontSize: 12, fontFamily: sans,
                    border: `1px solid ${payUrlValid || !payUrl.trim() ? S.border : '#a33'}`,
                    borderRadius: 4, boxSizing: 'border-box', color: S.body }} />
                <div style={{ fontSize: 10.5, color: (payUrlValid || (!isFinal && !payUrl.trim())) ? S.muted : '#a33', fontFamily: mono, lineHeight: 1.6, marginTop: 6, textWrap: 'balance' }}>
                  {payUrlValid
                    ? 'The homeowner pays this straight from the signed contract. It does not appear on the draft.'
                    : isFinal
                      ? 'Required. Build the invoice for retainer 1 on your side, then paste its https:// link here.'
                      : payUrl.trim()
                        ? 'Must be a full https:// link.'
                        : 'Optional now, required to issue. Adding it here means the contract can issue itself if the review window closes while you are heads-down.'}
                </div>
              </div>
            )}
            {/* Where revisions actually happen. Three different places
                depending on what is wrong, and none of them is this footer:
                the rate is the input above, scope is Revise Scope on the
                card behind this overlay, and the prose sections are the
                architect's profile. Without this line the only exit from a
                document you are not happy with is a button labelled Close,
                sitting beside a green Send — which reads like discard. */}
            <div style={{
              fontSize: 10.5, color: S.muted, fontFamily: mono,
              lineHeight: 1.6, paddingBottom: 12, textWrap: 'balance',
            }}>
              Nothing leaves until you click {isFinal ? 'Issue' : 'Send'}. To change scope,
              close and use Revise Scope on this card. To change contract language,
              edit My Practice.
            </div>
          </div>
        )}

        <div style={{
          display: 'flex', gap: 12, padding: '14px 18px',
          borderTop: readOnly ? `1px solid ${S.border}` : 'none', background: S.offWhite,
        }}>
          <button onClick={onClose} style={{
            flex: 1, padding: '10px 16px', borderRadius: 4,
            border: `1px solid ${S.border}`, background: S.white, color: S.body,
            fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: sans,
          }}>{readOnly ? 'Close' : 'Close Without Sending'}</button>
          {!readOnly && (() => {
            // The link gate applies to the FINAL issue only. A draft is
            // non-binding and nobody pays against it, so requiring an invoice
            // link there would block the beat it does not belong to.
            // The link is REQUIRED to issue and OPTIONAL on the draft — but a
            // malformed one blocks either way. Saving garbage into
            // qpo_payment_url would hand the homeowner a dead pay button
            // later, and set-payment-url would 400 on it anyway.
            const blocked = !html || sending || !confirmed || !rateValid ||
              (isFinal ? !payUrlValid : (!!payUrl.trim() && !payUrlValid));
            return <button
            onClick={() => onSend({
              confirmTerms: true, feeRate: rateNum, rateChanged,
              paymentUrl: payUrl.trim(), payUrlChanged,
              note: note.trim(),
            })}
            disabled={blocked} style={{
            flex: 2, padding: '10px 16px', borderRadius: 4, border: 'none',
            background: blocked ? S.borderLight : S.green,
            color: blocked ? S.muted : S.white,
            fontSize: 13, fontWeight: 700,
            cursor: blocked ? 'default' : 'pointer', fontFamily: sans,
          }}>
            {sending ? 'Sending…' : (isFinal ? 'Issue Final Contract' : 'Send Draft to Homeowner')}
          </button>;
          })()}
        </div>
      </div>
    </div>,
    document.body
  );
}

function ScopeEditor({ p, currentStage, onAction, isLoading }) {
  const Q = window.QpoCost;
  const [opening, setOpening] = useState(false);

  let obj;
  try { obj = typeof p.lineItems === 'string' ? JSON.parse(p.lineItems) : (p.lineItems || {}); }
  catch (e) { obj = {}; }
  if (Array.isArray(obj)) obj = {};
  const norm = arr => (Array.isArray(arr) ? arr : []).map(i => ({
    label: i.label || '',
    value: Number(String(i.value).replace(/[$,]/g, '')) || 0,
  }));
  const numeric = {
    renovations: norm(obj.renovations),
    additions:   norm(obj.additions),
    upgrades:    norm(obj.upgrades),
  };

  const totals = Q.computeTotals(numeric);
  const lowEnd = totals.directCostsTotal;
  // p.feeRate is qpo_fee_rate, which as of 22 Aug is NOT stamped at send —
  // it is set at draft prep and frozen at issue-final-contract. So it is
  // null on every QPO before drafting, and this card would have shown an em
  // dash where it used to show a figure. Falls back to the architect's own
  // usual rate, which is what the draft-prep modal will open with anyway.
  // Still no house rate: absent both, the fee prints an em dash, never $0.
  // money() coerces null to 0, so the guard has to happen HERE.
  const usualRate = window.__scopifyFeeRate;
  const effectiveRate = p.feeRate != null ? p.feeRate
    : (usualRate != null && usualRate !== '' ? usualRate : null);
  const feeBundle = Q.computeFeeBundle(lowEnd, effectiveRate);

  const isFinal = currentStage === 'issuing-final-contract';
  const ctaLabel = isFinal ? 'Issue Final Contract' : 'Send Draft';
  const mono = "'Roboto Mono',monospace";
  const sans = "'Open Sans',sans-serif";

  // Scope editing will live here in OS alongside this card, on the shared
  // pricing module — no cross-domain hop, no token. Until the configurator
  // ships, this button drives the stage transition directly.
  const stageAction = isFinal ? 'issue-final-contract' : 'send-draft';

  const [preview, setPreview] = useState(false);

  async function advance(opts) {
    // Issuing IS the architect's signature — the overlay says so before the
    // click. The homeowner receives a contract already executed by one party.
    const o = opts || {};
    setOpening(true);

    // The rate goes FIRST, as its own action, and the issuance only runs if
    // it lands. Two reasons it is not folded into the transition: update-qpo
    // validates a rate against QpoCost's band on its own action and refuses
    // rather than coercing, and the rate has to be ON the deal before
    // issue-final-contract reads it to compute the frozen fee. Sequencing
    // them surfaces a bad rate as a rate error instead of a failed issuance.
    if (o.rateChanged && Number.isFinite(o.feeRate)) {
      const r = await onAction(p.id, 'set-fee-rate', { feeRate: o.feeRate });
      if (!r || !r.success) {
        setOpening(false);
        alert((r && r.error) || 'Could not save the fee rate for this project.');
        return;
      }
    }

    // The link goes SECOND, same pattern as the rate and for the same
    // reason: send-draft does not read data.paymentUrl — only
    // issue-final-contract does — so on the draft path a link handed to the
    // transition would be silently dropped. set-payment-url is its own
    // action and is editable from preparing-draft onward, so it persists
    // the value to qpo_payment_url where the consultation card, the
    // auto-issue fallback and the final issuance all read it.
    //
    // Only on the draft path. On a final issue the link rides along in the
    // payload below and issue-final-contract writes it, so calling both
    // would be one redundant round-trip against the same property.
    if (!isFinal && o.payUrlChanged && (o.paymentUrl || '').trim()) {
      const u = await onAction(p.id, 'set-payment-url', { paymentUrl: (o.paymentUrl || '').trim() });
      if (!u || !u.success) {
        setOpening(false);
        alert((u && u.error) || 'Could not save the retainer payment link.');
        return;
      }
    }

    const result = await onAction(p.id, stageAction, {
      // Required by update-qpo.js on every issuance. Without it the server
      // returns 409 needsTermsConfirmation and nothing reaches the homeowner.
      confirmTerms: o.confirmTerms === true,
      // Also required, on the final issue only. The overlay collects it and
      // hands it back here; it refuses to enable Issue without a valid one,
      // so the 409 needsPaymentUrl is a backstop rather than the gate.
      ...(isFinal ? { paymentUrl: (o.paymentUrl || '').trim() } : {}),
      // Optional cover note, both paths. Empty string sends nothing.
      ...((o.note || '').trim() ? { note: o.note.trim() } : {}),
    });
    setOpening(false);
    if (result && result.success) setPreview(false);
    else alert((result && result.error) || 'Could not send. Try again.');
  }

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${S.borderLight}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: 'rgba(255,255,255,0.42)', borderRadius: 4, border: '1px solid rgba(255,255,255,0.7)', marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase' }}>Low-End Cost</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: S.dark, fontFamily: mono }}>{money(lowEnd)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase' }}>Architect Fee</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: feeBundle.fee == null ? S.muted : S.green, fontFamily: mono }}>
            {feeBundle.fee == null ? '\u2014' : money(feeBundle.fee)}
          </div>
        </div>
      </div>

      {feeBundle.fee == null && (
        <div style={{ padding: '8px 10px', marginBottom: 10, borderRadius: 4, background: S.offWhite, border: `1px solid ${S.border}`, fontSize: 11, color: S.muted, fontFamily: mono, lineHeight: 1.5, textWrap: 'balance' }}>
          No fee rate set. Add one on your Profile, or set a rate for this project when you send the draft — a contract cannot be issued without one.
        </div>
      )}

      {preview && (
        <ContractOverlay p={p} currentStage={currentStage} sending={opening}
          onClose={() => setPreview(false)} onSend={advance} />
      )}

      {isFinal && (
        <div style={{ padding: '10px 12px', marginBottom: 10, borderRadius: 4, background: S.offWhite, border: `1px solid ${S.border}` }}>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase', marginBottom: 5 }}>
            First retainer
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: S.dark, fontFamily: mono }}>
            {feeBundle.retainers ? money(feeBundle.retainers[0]) : '\u2014'}
          </div>
          {/* The link input itself lives in the review overlay, beside the
              fee rate and the confirmation — the one place that is already
              "the last look before it leaves". Two inputs for one value, one
              on the card and one behind a button, is how they disagree. */}
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, lineHeight: 1.6, marginTop: 7, textWrap: 'balance' }}>
            Build the invoice for this amount, then paste its link when you review.
            Issuing signs this contract in your name and sends it to the homeowner.
          </div>
        </div>
      )}

      {/* Scope first, contract second. The architect revises on the clone;
          contract-render.js renders whatever that revision leaves behind.
          Same origin, so the OS session carries — no token, no re-login. */}
      <a href={`/revisions.html?dealId=${p.id}`}
        style={{ display: 'block', width: '100%', padding: '10px 16px', marginBottom: 8, borderRadius: 4, border: `1px solid ${S.green}`, background: S.white, color: S.green, fontSize: 13, fontWeight: 700, textAlign: 'center', textDecoration: 'none', fontFamily: sans, boxSizing: 'border-box' }}>
        Revise Scope
      </a>

      <button onClick={() => setPreview(true)} disabled={opening || isLoading}
        style={{ width: '100%', padding: '10px 16px', borderRadius: 4, border: 'none', background: (opening || isLoading) ? S.borderLight : S.green, color: (opening || isLoading) ? S.muted : S.white, fontSize: 13, fontWeight: 700, cursor: (opening || isLoading) ? 'default' : 'pointer', fontFamily: sans }}>
        {opening ? 'Sending…' : (isFinal ? 'Review Final Contract' : 'Review Draft Contract')}
      </button>
    </div>
  );
}

// Read-only card section for draft-under-review: the pen is with the
// homeowner, so there is nothing to edit and nothing to send — but the
// architect should still see the numbers on the table and be able to
// re-open the draft exactly as the homeowner sees it (same render module,
// same clone, role: 'architect', no send button).
// ══════════════════════════════════════
// RETAINER PAYMENT LINK — editable after issue
// ══════════════════════════════════════
// The link is required at issue-final-contract, but until Aug 2026 that was
// the ONLY path that wrote it. The natural order of work is the other way
// round — issue the executed contract, then raise the invoice against it —
// which left an architect with no way to add the link afterwards, or to fix
// a typo, short of re-issuing and burning a round against MAX_FINAL_ISSUES.
//
// Editing here is safe and takes effect immediately: contract.html reads
// qpo_payment_url on every load, both in the post-signature modal and
// permanently on the client-converted page. A link saved after signing
// simply appears for the homeowner. No re-issue, no revision round.
// ── Homeowner lights (3 Nov 2026) ─────────────────────────────
// After the consultation the homeowner says how likely they are to hire
// you. You never see the number: only the light, and on yellow or red the
// reason they picked. Green: draft as usual. Yellow: Pursue or Pass. Red:
// no charge, with "Pursue anyway" if you think it's still worth a draft.
// Pursue bills the consultation like any other and restarts the drafting
// window from that click; Pass closes it with no charge and tells the
// homeowner. Rules: update-qpo.js (light-decision) and set-light.js.
const LIGHT_DOT = { green: '#2E9E5B', yellow: '#D9A520', red: '#802926' };
// The box behind the reason: light green, yellow, rose. Mirrored in the
// architect-light email (send-notification.js).
const LIGHT_TINT = { green: '#effafc', yellow: '#FDF3D0', red: '#FBE4E6' };

function LightPanel({ p, onAction, isLoading }) {
  const sans = "'Open Sans',sans-serif";
  const mono = "'Roboto Mono',monospace";
  const [confirm, setConfirm] = React.useState(null);   // 'pursue' | 'pass' | null
  const full = capName(p.homeownerName) || 'The homeowner';
  const first = full.split(' ')[0];
  const light = p.light;
  const decided = p.lightDecision;

  const dot = (c) => (
    <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 999, background: LIGHT_DOT[c] || S.light, marginRight: 8, flex: '0 0 auto', marginTop: 4 }} />
  );
  const box = {
    marginTop: 10, padding: '10px 12px', borderRadius: 4,
    background: S.white, border: `1px solid ${light ? (LIGHT_DOT[light] || S.border) : S.border}`,
    textAlign: 'left',
  };

  // Pass is always open (Mike, 4 Nov 2026): whatever the light, an
  // architect who sees trouble ahead can step away, with no charge.
  async function decide(decision) {
    await onAction(p.id, 'light-decision', { decision });
    setConfirm(null);
  }
  const passConfirm = (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 11.5, lineHeight: 1.5, color: S.body, fontFamily: sans, marginBottom: 8 }}>
        {`Pass on this project? There's no charge, and ${first} is told you won't prepare a draft.`}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => setConfirm(null)} disabled={isLoading} className="sc-jolly" style={{ flex: '1 1 0' }}><span>Cancel</span></button>
        <button onClick={() => decide('pass')} disabled={isLoading} className="sc-jolly" style={{ flex: '1 1 0', background: S.green, color: S.white, borderColor: S.green }}><span>Yes, pass</span></button>
      </div>
    </div>
  );
  // Mike's wording, 4 Nov 2026.
  const passLink = (
    <div style={{ marginTop: 8, fontSize: 11.5, lineHeight: 1.55, color: S.muted, fontFamily: sans }}>
      If you already believe this isn't the right project for you, you can{' '}
      <button onClick={() => setConfirm('pass')} disabled={isLoading} style={{
        background: 'none', border: 'none', padding: 0, color: S.green, fontSize: 11.5,
        fontFamily: sans, textDecoration: 'underline', cursor: 'pointer',
      }}>pass</button>
      {' '}and we won't charge you $399 for the consultation.*
      <div style={{ marginTop: 4, fontSize: 10.5, color: S.muted, fontFamily: mono }}>
        *Limit of 2 free green passes per month.
      </div>
    </div>
  );

  // Pursued before the homeowner answered (5 Nov 2026). Without this the
  // card would keep saying "Waiting on …" after the choice was made.
  if (!light && decided === 'pursue') {
    return (
      <div style={box}>
        <div style={{ display: 'flex', alignItems: 'flex-start', fontSize: 12.5, fontWeight: 700, color: S.dark, fontFamily: sans }}>
          {dot(null)}<span>You're pursuing this one</span>
        </div>
        <div style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.55, color: S.muted, fontFamily: sans }}>
          {first} hadn't sent a signal when you chose to go ahead. Revise the scope and send the draft whenever you're ready.
        </div>
      </div>
    );
  }

  if (!light) {
    // Don't-wait path (5 Nov 2026): the architect can go ahead on a
    // silent homeowner rather than sit out the 24 hours.
    const pursueEarly = confirm === 'pursue' ? (
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: 11.5, lineHeight: 1.5, color: S.body, fontFamily: sans, marginBottom: 8 }}>
          {`Go ahead without ${first}'s signal? The consultation is billed like any other, and your drafting window restarts now.`}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setConfirm(null)} disabled={isLoading} className="sc-jolly" style={{ flex: '1 1 0' }}><span>Cancel</span></button>
          <button onClick={() => decide('pursue')} disabled={isLoading} className="sc-jolly" style={{ flex: '1 1 0', background: S.green, color: S.white, borderColor: S.green }}><span>Yes, pursue</span></button>
        </div>
      </div>
    ) : (
      <div style={{ marginTop: 8, fontSize: 11.5, lineHeight: 1.55, color: S.muted, fontFamily: sans }}>
        Don't want to wait?{' '}
        <button onClick={() => setConfirm('pursue')} disabled={isLoading} style={{
          background: 'none', border: 'none', padding: 0, color: S.green, fontSize: 11.5,
          fontFamily: sans, textDecoration: 'underline', cursor: 'pointer',
        }}>Pursue now</button>
        {' '}and start the draft.
      </div>
    );
    return (
      <div style={box}>
        <div style={{ display: 'flex', alignItems: 'flex-start', fontSize: 12.5, fontWeight: 700, color: S.dark, fontFamily: sans }}>
          {dot(null)}<span>Waiting on {first}'s signal to move forward</span>
        </div>
        <div style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.55, color: S.muted, fontFamily: sans }}>
          We've asked {first} how the consultation went. Their answer shows here within 24 hours of the call. If they give you the green light, you can start revising the scope and the draft contract.
        </div>
        {confirm === 'pass' ? passConfirm : (confirm === 'pursue' ? null : passLink)}
        {confirm === 'pass' ? null : pursueEarly}
      </div>
    );
  }

  const title = `${full} is ${light}-lighting you to prepare a draft contract`;
  // lightReason is already written for you (set-light.js ARCHITECT_LINES),
  // not the homeowner's option wording. Their own note shows apart.
  const quote = light !== 'green' && (p.lightReason || p.lightNote) ? (
    <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 6, background: LIGHT_TINT[light] }}>
      {p.lightReason && (
        <div style={{ fontSize: 12, lineHeight: 1.5, color: S.body, fontFamily: sans, fontStyle: 'italic' }}>
          &ldquo;{p.lightReason}&rdquo;
        </div>
      )}
      {p.lightNote && (
        <div style={{ marginTop: p.lightReason ? 4 : 0, fontSize: 11.5, lineHeight: 1.5, color: S.muted, fontFamily: sans }}>
          In their words: {p.lightNote}
        </div>
      )}
    </div>
  ) : null;

  const btn = (label, onClick, solid) => (
    <button onClick={onClick} disabled={isLoading} className="sc-jolly" style={{
      flex: '1 1 0', ...(solid ? { background: S.green, color: S.white, borderColor: S.green } : {}),
    }}><span>{label}</span></button>
  );

  let actions = null;
  if (light === 'green' && !decided) {
    actions = confirm === 'pass' ? passConfirm : passLink;
  } else if (light !== 'green' && !decided) {
    if (confirm) {
      actions = (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11.5, lineHeight: 1.5, color: S.body, fontFamily: sans, marginBottom: 8 }}>
            {confirm === 'pass'
              ? `Close this consultation? There's no charge, and ${first} is told you won't prepare a draft.`
              : `Pursue this one? The consultation is billed like any other, and your drafting window restarts now.`}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {btn('Cancel', () => setConfirm(null))}
            {btn(confirm === 'pass' ? 'Yes, pass' : 'Yes, pursue', () => decide(confirm), true)}
          </div>
        </div>
      );
    } else if (light === 'yellow') {
      actions = (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {btn('Pass', () => setConfirm('pass'))}
            {btn('Pursue', () => setConfirm('pursue'), true)}
          </div>
          <div style={{ marginTop: 6, fontSize: 10.5, lineHeight: 1.5, color: S.muted, fontFamily: mono }}>
            No choice before the drafting window closes counts as a pass.
          </div>
        </div>
      );
    } else {
      actions = (
        <div style={{ marginTop: 8, fontSize: 11.5, lineHeight: 1.5, color: S.muted, fontFamily: sans }}>
          No charge for this consultation. It closes when your drafting window does.{' '}
          <button onClick={() => setConfirm('pursue')} disabled={isLoading} style={{
            background: 'none', border: 'none', padding: 0, color: S.green, fontSize: 11.5,
            fontFamily: sans, textDecoration: 'underline', cursor: 'pointer',
          }}>Pursue anyway</button>
        </div>
      );
    }
  }

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'flex-start', fontSize: 12.5, fontWeight: 700, color: S.dark, fontFamily: sans, lineHeight: 1.4 }}>
        {dot(light)}<span>{title}</span>
      </div>
      {quote}
      {decided === 'pursue' && (
        <div style={{ marginTop: 6, fontSize: 11, color: S.green, fontFamily: mono }}>You're pursuing this one.</div>
      )}
      {actions}
    </div>
  );
}

function PaymentLinkEditor({ p, onAction, isLoading }) {
  const mono = "'Roboto Mono',monospace";
  const sans = "'Open Sans',sans-serif";
  const [url, setUrl] = useState(p.paymentUrl || '');
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const trimmed = url.trim();
  const valid = /^https:\/\/\S+$/i.test(trimmed);
  // Null, never '', from get-qpos.js — so "no link on file" is
  // distinguishable from "link present".
  const onFile = (p.paymentUrl || '').trim();
  const dirty = trimmed !== onFile;

  async function save() {
    setBusy(true); setErr(null); setSaved(false);
    try {
      const r = await onAction(p.id, 'set-payment-url', { paymentUrl: trimmed });
      if (r && r.success) { setSaved(true); }
      else { setErr((r && r.error) || 'Could not save the link.'); }
    } catch (e) {
      setErr('Could not save the link.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${S.borderLight}` }}>
      <div style={{ fontSize: 10.5, color: S.muted, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 6 }}>
        Retainer payment link
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <input
          value={url}
          inputMode="url"
          onChange={e => { setUrl(e.target.value); setSaved(false); setErr(null); }}
          placeholder="https://…"
          style={{ flex: 1, padding: '7px 9px', fontSize: 12, fontFamily: sans,
            border: `1px solid ${valid || !trimmed ? S.border : '#a33'}`,
            borderRadius: 4, boxSizing: 'border-box', color: S.body }} />
        <button
          onClick={save}
          disabled={!valid || !dirty || busy || isLoading}
          style={{ padding: '7px 13px', borderRadius: 4, border: 'none',
            background: (!valid || !dirty || busy || isLoading) ? S.muted : S.green,
            color: S.white, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
            cursor: (!valid || !dirty || busy || isLoading) ? 'default' : 'pointer',
            fontFamily: sans }}>
          {busy ? 'Saving…' : (onFile ? 'Replace' : 'Save link')}
        </button>
      </div>

      <div style={{ fontSize: 10.5, fontFamily: mono, lineHeight: 1.6, marginTop: 6, textWrap: 'balance',
        color: err ? '#a33' : (saved ? S.green : S.muted) }}>
        {err
          ? err
          : saved
            ? 'Saved. The homeowner sees it on their contract straight away.'
            : (trimmed && !valid)
              ? 'Must be a full https:// link.'
              : onFile
                ? 'On file. Replace it here if the invoice changes — no re-issue needed.'
                : 'The homeowner pays the first retainer from their signed contract.'}
      </div>
    </div>
  );
}

// awaiting-signature. The contract is frozen and executed on the architect's
// side; the homeowner holds the pen. Nothing to do here but read it, so this
// panel carries one control.
//
// Deliberately prints no figures: the card's cost band is live, while the
// document is frozen at issue. Scope is not editable at this stage so they
// cannot currently disagree — but restating a number next to a frozen
// contract invites the question of which one governs.
function IssuedStatusPanel({ p, onAction, isLoading }) {
  const mono = "'Roboto Mono',monospace";
  const sans = "'Open Sans',sans-serif";
  const [viewing, setViewing] = useState(false);

  // THE FROZEN PAIR, read and never recomputed.
  //
  // This panel showed no figures at all until 1 Sep 2026, on the reasoning
  // that the card's numbers are live while the document is fixed, so putting
  // them side by side invites "which one governs?". The reasoning was sound
  // and the conclusion was wrong: the answer was to stop showing LIVE
  // numbers here, not to stop showing numbers. An architect looking at a
  // contract out for signature needs to know what it says without opening it.
  //
  // So these come from the snapshots written at issue — qpo_low_end_cost_snapshot
  // and architect_fee_total_snapshot — NOT from computeTotals() over current
  // line items the way DraftStatusPanel does. Revise the scope after issue
  // and these do not move, because the signed document does not move.
  //
  // Falls back to the live values only when a snapshot is absent, which
  // happens on deals issued before snapshots existed (Kent Bania among
  // them). Labelled "as issued" either way, because on those older deals it
  // is the best available answer rather than a guaranteed one.
  const issuedLow = p.lowEndCostSnapshot != null
    ? p.lowEndCostSnapshot
    : (Number(p.lowEndCost) || null);
  const issuedFee = p.feeTotal != null ? Number(p.feeTotal) : null;

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${S.borderLight}` }}>
      {(issuedLow != null || issuedFee != null) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: 'rgba(255,255,255,0.42)', borderRadius: 4, border: '1px solid rgba(255,255,255,0.7)', marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase' }}>Low-End Cost</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: S.dark, fontFamily: mono }}>
              {issuedLow == null ? '\u2014' : money(issuedLow)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase' }}>Architect Fee</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: issuedFee == null ? S.muted : S.green, fontFamily: mono }}>
              {issuedFee == null ? '\u2014' : money(issuedFee)}
            </div>
          </div>
        </div>
      )}

      {/* Says what these numbers ARE. Without it an architect who revises
          scope after issue would reasonably read a stale-looking figure as a
          bug rather than as the contract holding still. */}
      <div style={{ fontSize: 9.5, color: S.light, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.04em', marginTop: -6, marginBottom: 10, textAlign: 'right' }}>
        As issued &middot; frozen at signature request
      </div>

      <div style={{ fontSize: 11, color: S.muted, fontFamily: mono, lineHeight: 1.55, marginBottom: 10, textWrap: 'balance' }}>
        Signed and issued. {p.homeownerName || 'The homeowner'} has it now — you'll be
        notified the moment they return it.
      </div>

      <button onClick={() => setViewing(true)}
        style={{ width: '100%', padding: '10px 16px', borderRadius: 4, border: `1px solid ${S.green}`, background: S.white, color: S.green, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: sans }}>
        View Final Contract
      </button>

      <PaymentLinkEditor p={p} onAction={onAction} isLoading={isLoading} />

      {viewing && (
        <ContractOverlay p={p} currentStage="awaiting-signature" readOnly
          onClose={() => setViewing(false)} onSend={() => {}} sending={false} />
      )}
    </div>
  );
}

function DraftStatusPanel({ p, onAction, isLoading }) {
  const Q = window.QpoCost;
  let obj;
  try { obj = typeof p.lineItems === 'string' ? JSON.parse(p.lineItems) : (p.lineItems || {}); }
  catch (e) { obj = {}; }
  if (Array.isArray(obj)) obj = {};
  const norm = arr => (Array.isArray(arr) ? arr : []).map(i => ({
    label: i.label || '',
    value: Number(String(i.value).replace(/[$,]/g, '')) || 0,
  }));
  const totals = Q.computeTotals({
    renovations: norm(obj.renovations),
    additions:   norm(obj.additions),
    upgrades:    norm(obj.upgrades),
  });
  const lowEnd = totals.directCostsTotal;
  const feeBundle = Q.computeFeeBundle(lowEnd, p.feeRate);
  const mono = "'Roboto Mono',monospace";
  const sans = "'Open Sans',sans-serif";
  const [viewing, setViewing] = useState(false);

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${S.borderLight}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', background: 'rgba(255,255,255,0.42)', borderRadius: 4, border: '1px solid rgba(255,255,255,0.7)', marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase' }}>Low-End Cost</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: S.dark, fontFamily: mono }}>{money(lowEnd)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: mono, textTransform: 'uppercase' }}>Architect Fee</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: feeBundle.fee == null ? S.muted : S.green, fontFamily: mono }}>
            {feeBundle.fee == null ? '\u2014' : money(feeBundle.fee)}
          </div>
        </div>
      </div>

      {viewing && (
        <ContractOverlay p={p} currentStage="draft-under-review" readOnly
          onClose={() => setViewing(false)} onSend={() => {}} sending={false} />
      )}

      {/* NOT a send. The homeowner's contract page renders live values until
          the contract freezes, so it already shows the revision — this only
          tells them to go and look. draftDirty is set by update-scope and
          cleared here, so the button appears exactly when there is something
          to announce and disappears once it is. Does NOT restart the review
          window. */}
      {p.draftDirty && (
        <button onClick={() => onAction(p.id, 'notify-revision', {
            architectEmail: window.__scopifyArchitectEmail || '',
          })} disabled={isLoading}
          style={{ width: '100%', marginBottom: 8, padding: '10px 16px', borderRadius: 4, border: 'none', background: isLoading ? S.borderLight : S.green, color: isLoading ? S.muted : S.white, fontSize: 13, fontWeight: 700, cursor: isLoading ? 'default' : 'pointer', fontFamily: sans }}>
          {isLoading ? 'Notifying\u2026' : 'Tell Homeowner You\u2019ve Revised the Draft'}
        </button>
      )}

      {/* The homeowner holds the pen on the STAGE, but a comment asking for
          a change has to be answerable. Same target and styling as
          ScopeEditor's, so the architect learns one control. Revising here
          does not touch the review clock. */}
      <a href={`/revisions.html?dealId=${p.id}`}
        style={{ display: 'block', width: '100%', padding: '10px 16px', marginBottom: 8, borderRadius: 4, border: 'none', background: S.green, color: S.white, fontSize: 13, fontWeight: 700, textAlign: 'center', textDecoration: 'none', fontFamily: sans, boxSizing: 'border-box' }}>
        Revise Scope
      </a>

      <button onClick={() => setViewing(true)}
        style={{ width: '100%', padding: '10px 16px', borderRadius: 4, border: `1px solid ${S.green}`, background: S.white, color: S.green, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: sans }}>
        View Draft Contract Sent to Homeowner
      </button>
    </div>
  );
}

// Calendar body text. Built with String.fromCharCode(10) rather than a
// newline escape for the same paste-safety reason as googleCalUrl.
function consultCalendarDetails(p) {
  var NL = String.fromCharCode(10, 10);
  var lines = ["Free 60-minute Scopify consultation."];
  if (p.scope) lines.push("Scope: " + p.scope);
  lines.push(p.architectRoomLink
    ? "Join: " + p.architectRoomLink
    : "Join link opens on your dashboard 15 minutes before.");
  lines.push("Dashboard: https://os.scopifyapp.com");
  return lines.join(NL);
}

function ConsultationRow({ p, onAction, onDismiss, actionLoading, onHome }) {
  const [archiving, setArchiving] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  // Booking is confirmed on the inbox card (where scheduling deals live);
  // ConsultationRow only DISPLAYS an already-scheduled consult, so it no
  // longer needs editable date/time/type state.
  const consultDateObj = parseCalendarDate(p.consultDate);
  const displayDate = consultDateObj
    ? consultDateObj.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : p.status === "scheduling"
      // Scheduling week (14 Oct 2026): none of the first week's times
      // worked, so the homeowner moved to a later week (next-week.js).
      ? (p.schedWeekOffset >= 2
          ? `Last chance: homeowner scheduling week of ${p.schedWeekLabel || 'the week after next'}`
          : p.schedWeekOffset === 1
            ? "Homeowner scheduling next week"
            : "Awaiting homeowner to schedule")
      : "—";
  // Resolve first: a deal still on a retired stage must map to a current
  // option or the <select> renders empty.
  const currentStage = resolveStage(p.consultationStage)
    || (p.status === 'confirmed' ? 'scheduled-discovery'
        : p.status === 'scheduling' ? 'scheduling-discovery'
        : '');
  // Accepted, not yet booked (2 Nov 2026). These moved here from the QPO
  // inbox: the inbox holds decisions only, Consultations holds everyone the
  // architect has said yes to. No stage select while unbooked — there is no
  // consultation to advance yet, and a mis-set stage would skip the booking.
  const unbooked = (p.status === 'purchased' || p.status === 'scheduling') && !p.slotStartAt;
  const canSelectStage = !unbooked && (p.status === 'confirmed' || p.status === 'scheduling' || p.consultationStage);
  const isLoading = actionLoading === p.id;

  return (
    <div id={`consult-${p.id}`} className="sc-glass-card" style={{
      padding: "12px 16px", borderRadius: 8, marginBottom: 10,
      opacity: isLoading ? 0.6 : 1,
    }}>
      {/* Wraps on narrow screens (6 Nov 2026). The status column used to be
          flexShrink 0 with a 170px floor, and its countdown pill doesn't
          wrap, so on a phone it took the row and squeezed the text column
          to one word per line. Now the text column asks for 260px; when
          both can't fit, the status column drops below it. */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: S.dark }}>{capName(p.homeownerName)}</div>
          {(p.address || p.city || p.zip) && (
            <div style={{ fontSize: 11, color: S.body, marginTop: 2, fontFamily: "'Roboto Mono',monospace" }}>
              {(() => {
                // Homeowners type addresses in every case ("216 WATCHUNG AVE").
                // Reuse the renderer's normalizer so the card and the contract
                // show the same string.
                const cw = (window.ContractRender && window.ContractRender.capWords)
                  ? window.ContractRender.capWords
                  : (v => v || '');
                return [cw(p.address), cw(p.city), p.zip].filter(Boolean).join(', ');
              })()}
            </div>
          )}
          {/* Scope list intentionally absent — by Consultations the architect
              has read the QPO and met the homeowner. Full scope is one click
              away on View QPO. */}
          {p.idRequested && (
            <div style={{ display: 'inline-block', marginTop: 4, padding: '2px 7px', fontSize: 10, fontWeight: 600, color: S.green, background: S.offWhite, border: `1px solid ${S.border}`, borderRadius: 4, fontFamily: "'Roboto Mono',monospace" }}>✦ Interior design requested</div>
          )}
          <ReturningChip r={p.returning} small />
          {p.cornerLot && (
            <div style={{ display: 'block', width: 'fit-content', marginTop: 4, padding: '2px 7px', fontSize: 10, fontWeight: 600, color: p.frontYardRooms && p.frontYardRooms.length ? S.amber : S.green, background: S.offWhite, border: `1px solid ${p.frontYardRooms && p.frontYardRooms.length ? S.amberLight : S.border}`, borderRadius: 4, fontFamily: "'Roboto Mono',monospace" }}>
              {p.frontYardRooms && p.frontYardRooms.length
                ? `⚠ Zoning alert: project includes ${p.frontYardRooms.length > 1 ? 'additions' : 'addition'} in front yard`
                : 'Corner lot'}
            </div>
          )}
          <div style={{ fontSize: 10, color: S.light, fontFamily: "'Roboto Mono',monospace", marginTop: 4 }}>
            {displayDate}
          </div>
          {unbooked && (
            <div style={{ marginTop: 8 }}>
              {p.status === 'scheduling' && p.schedWeekOffset > 0 && (
                <div style={{ fontSize: 12, color: p.schedWeekOffset >= 2 ? S.amber : S.body, lineHeight: 1.6, marginBottom: 6 }}>
                  {p.schedWeekOffset >= 2
                    ? <><strong>{capName(p.homeownerName)}</strong> couldn't make any of your times in the first two weeks. This is their last week to book{p.schedWeekLabel ? ` (week of ${p.schedWeekLabel})` : ''}; if they don't, this request closes.</>
                    : <><strong>{capName(p.homeownerName)}</strong> couldn't make any of your times in the first week, so they're choosing from the following week{p.schedWeekLabel ? ` (week of ${p.schedWeekLabel})` : ''}.</>}
                </div>
              )}
              <div style={{ fontSize: 12, color: S.body, lineHeight: 1.6 }}>
                <strong>{capName(p.homeownerName)}</strong> is picking a time from your availability. You'll be notified the moment they book — nothing to confirm on your end.
              </div>
            </div>
          )}
        </div>
        <div style={{ textAlign: "right", flex: "0 1 auto", minWidth: 170, maxWidth: "100%", marginLeft: "auto" }}>
          {canSelectStage ? (
            <>
              <div style={{ fontSize: 10, color: S.muted, marginBottom: 3, fontFamily: "'Roboto Mono',monospace" }}>
                Consultation Status
              </div>
              {/* Read-only for every architect (2 Nov 2026). The dropdown was a
                  development convenience: it let anyone jump a deal to any
                  stage, including "held", which the attendance model says no
                  architect may self-report (daily-webhook.js). Every stage now
                  moves on its own — booking, the room emptying, Send Draft,
                  Issue Final Contract, the homeowner's signature. A stuck deal
                  is a Scopify fix in HubSpot, not an architect control. */}
              <div style={{
                padding: "6px 10px", fontSize: 12,
                border: `1px solid ${S.borderLight}`, borderRadius: 4,
                fontFamily: "'Open Sans',sans-serif",
                color: S.muted, background: S.offWhite, width: "100%",
                textAlign: "left", boxSizing: "border-box",
              }}>
                {(CONSULTATION_STAGES.find(s => s.value === currentStage) || {}).label || currentStage}
              </div>
              {/* Stage clock, directly under the control that changes it.
                  The Home dashboard already surfaces this, but an architect
                  working the Consultations tab never sees Home — and the
                  clock is what decides whether a deal auto-archives out
                  from under them.

                  ABSOLUTE date/time, not "3 hours left". A deadline you can
                  put in a calendar beats a number that was true when the
                  page loaded and silently isn't any more. Under 24 hours it
                  turns amber and gains a relative suffix, because at that
                  range the countdown IS the useful part.

                  Hidden at terminal stages: client-converted has no clock,
                  and an expired one reads as a warning about nothing. */}
              {p.stageExpiresAt && currentStage !== 'client-converted' && (() => {
                const t = Date.parse(p.stageExpiresAt);
                if (!isFinite(t)) return null;
                const ms = t - Date.now();
                const expired = ms <= 0;
                const urgent = !expired && ms < 24 * 36e5;
                const d = new Date(t);
                const when = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
                  + ' · ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
                const hrs = Math.max(0, Math.round(ms / 36e5));
                return (
                  <div style={{
                    marginTop: 6, fontSize: 10.5, lineHeight: 1.5,
                    fontFamily: "'Roboto Mono',monospace", textAlign: 'left',
                    color: expired ? S.urgent : (urgent ? S.amber : S.muted),
                  }}>
                    {expired
                      ? 'Stage ended ' + when
                      : 'Stage ends ' + when + (urgent ? ` · ${hrs}h left` : '')}
                  </div>
                );
              })()}

              {/* Booked time sits directly under the stage control.
                  Auto-confirm means there is nothing for the architect
                  to approve — the read-only date/time/format inputs
                  that used to live below the card were asking for a
                  decision the model no longer has. slotStartAt is the
                  Scopify Time booking; consultDate/consultTime is the
                  legacy pair from the retired external link, kept so
                  deals booked that way still render. */}
              {currentStage === 'scheduled-discovery' && (p.slotDateLabel || p.consultDate) && (
                <div style={{
                  marginTop: 6, padding: "5px 10px", borderRadius: 999,
                  background: S.greenPale, border: `1px solid ${S.green}`,
                  fontSize: 11, fontWeight: 700, color: S.green,
                  fontFamily: "'Roboto Mono',monospace",
                  textAlign: "center", boxSizing: "border-box", width: "100%",
                }}>
                  {p.slotDateLabel
                    ? `${p.slotDateLabel} · ${p.slotTimeLabel}`
                    : `${fmtShortDate(p.consultDate)}${p.consultTime ? ' · ' + p.consultTime : ''}`}
                </div>
              )}
              {/* Scopify Time bookings only. Legacy consultDate deals
                  have no room, so there is nothing to join. */}
              {currentStage === 'scheduled-discovery' && p.slotStartAt && (
                <JoinPill startAt={p.slotStartAt} endAt={p.slotEndAt} link={p.architectRoomLink} />
              )}
              {/* Calendar entry carries exactly what the card already
                  shows — no more. Where the name is still masked, the
                  masked form is what lands on the calendar. */}
              {/* Calendar entry carries exactly what the card already
                  shows — no more. Where the name is still masked, the
                  masked form is what lands on the calendar. */}
              {currentStage === 'scheduled-discovery' && p.slotStartAt && (
                <AddToCalendarPill
                  startAt={p.slotStartAt}
                  endAt={p.slotEndAt}
                  title={"Scopify Consultation — " + (capName(p.homeownerName) || "Homeowner")}
                  location={p.architectRoomLink || "Online — Scopify"}
                  details={consultCalendarDetails(p)}
                />
              )}
              {/* The honest exit (22 Sep 2026). Not attending a booked
                  consultation carries a $199 missed-consultation fee, so
                  there has to be a way to bow out that costs nothing —
                  otherwise a real conflict is punished and the architect
                  either sits through a meeting they have written off or
                  leaves. 24 hours or more ahead only: inside that the
                  homeowner cannot fill the day either, and the endpoint
                  refuses regardless of what this button shows. */}
              {currentStage === 'scheduled-discovery' && p.slotStartAt && (
                <ReleaseConsultation p={p} />
              )}
              {/* A homeowner no-show reopened this for ONE more booking
                  with you (22 Sep 2026). Default yes, because the
                  homeowner's 36-hour clock starts at the missed
                  consultation and waiting on an inbox would spend it.
                  The opt-out is here for the architect who has decided
                  this one isn't worth a second hour. */}
              {p.secondChance && !p.slotStartAt && (
                <SecondChanceNotice p={p} />
              )}
            </>
          ) : (
            unbooked ? (
              <div>
                <div style={{
                  display: 'inline-block', padding: '4px 10px', borderRadius: 999,
                  background: S.greenPale, border: `1px solid ${S.greenLight}`,
                  fontSize: 11, fontWeight: 700, color: S.green,
                  fontFamily: "'Roboto Mono',monospace",
                }}>Scheduling</div>
                {p.stageExpiresAt && (
                  <div style={{ marginTop: 8 }}>
                    <CountdownBadge
                      expiresAt={p.stageExpiresAt}
                      label={`left for ${capName(p.homeownerName)} to schedule`}
                      expiredText="Scheduling window closed"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 10, color: S.muted, fontFamily: "'Roboto Mono',monospace" }}>
                {p.status === "scheduling" ? "Awaiting schedule" : ""}
              </div>
            )
          )}
        </div>
      </div>

      {/* Pre-consultation cost band. Low-end ONLY — the architect fee is
          a function of a scope that hasn't been agreed yet. That is what
          the consultation is for, so quoting a fee here would put a
          number ahead of the conversation meant to produce it. */}
      {PRE_CONSULT_STAGES.includes(currentStage) && p.lowEndCost > 0 && (
        <div style={{
          marginTop: 10, padding: '8px 10px', background: 'rgba(255,255,255,0.42)',
          borderRadius: 4, border: '1px solid rgba(255,255,255,0.7)',
        }}>
          <div style={{ fontSize: 10, color: S.muted, fontFamily: "'Roboto Mono',monospace", textTransform: 'uppercase' }}>
            Low-End Cost
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: S.dark, fontFamily: "'Roboto Mono',monospace" }}>
            {money(p.lowEndCost)}
          </div>
        </div>
      )}

      {/* Homeowner light — above the scope editor, because it decides
          whether there is a draft to write at all (3 Nov 2026). */}
      {currentStage === 'preparing-draft' && p.lightsOn && (
        <LightPanel p={p} onAction={onAction} isLoading={isLoading} />
      )}

      {/* Scope editor — architect adapts the QPO on the clone (pen-holding stages) */}
      {(currentStage === 'preparing-draft' || currentStage === 'issuing-final-contract') && (
        <ScopeEditor p={p} currentStage={currentStage} onAction={onAction} isLoading={isLoading} />
      )}

      {/* Draft status — homeowner has the pen; architect sees the numbers and the sent draft */}
      {currentStage === 'draft-under-review' && (
        <DraftStatusPanel p={p} onAction={onAction} isLoading={isLoading} />
      )}

      {/* Issued — frozen, signed by the architect, waiting on the homeowner */}
      {currentStage === 'awaiting-signature' && (
        <IssuedStatusPanel p={p} onAction={onAction} isLoading={isLoading} />
      )}

      {/* BEFORE the window closes, not only after issue.
          When draft-under-review expires, stage-expiry-sweep.js auto-issues
          the final contract rather than archiving — and that path runs the
          same payment-link gate. Without a link on the deal the gate
          refuses, the deal stalls at draft-under-review, and the sweep
          re-sends architect-final-blocked on every pass. Setting it here
          means the quiet architect the auto-issue exists for still lands a
          contract. */}
      {(currentStage === 'preparing-draft' || currentStage === 'draft-under-review') && (
        <PaymentLinkEditor p={p} onAction={onAction} isLoading={isLoading} />
      )}

      {/* Converted — the homeowner has signed and may not have paid yet.
          contract.html keeps the pay button on their page permanently, so a
          link corrected here still reaches them. */}
      {currentStage === 'client-converted' && (
        <PaymentLinkEditor p={p} onAction={onAction} isLoading={isLoading} />
      )}

      {/* Archive controls — post-commit reasons only (consultation has already been accepted) */}
      <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${S.borderLight}` }}>
        {!archiving ? (
          // Three equal pills. Archive carries the same weight as the other
          // two on purpose — it opens a reason picker rather than firing, so
          // equal prominence costs nothing, and an odd pill out would read as
          // a warning the action does not warrant.
          <div style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
            <button onClick={onHome} className="sc-jolly" style={{ flex: "1 1 0" }}>
              <span>← Back to Home</span>
            </button>
            <a
              href={`/qpo-detail.html?dealId=${p.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="sc-jolly"
              style={{ flex: "1 1 0", textDecoration: "none" }}
            >
              <span>View QPO →</span>
            </a>
            <button
              onClick={() => setArchiving(true)}
              className="sc-jolly"
              style={{ flex: "1 1 0" }}
            >
              <span>Archive this consultation</span>
            </button>
          </div>
        ) : (
          <div style={{ padding: "10px 12px", borderRadius: 4, background: S.offWhite, border: `1px solid ${S.border}` }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: S.dark, marginBottom: 6 }}>
              Why are you archiving this consultation?
            </div>
            <select
              value={archiveReason}
              onChange={e => setArchiveReason(e.target.value)}
              style={{
                width: "100%", padding: "8px 10px", fontSize: 12,
                border: `1px solid ${S.border}`, borderRadius: 4,
                fontFamily: "'Open Sans',sans-serif", color: S.body,
                background: S.white, marginBottom: 10,
              }}
            >
              <option value="">Select a reason…</option>
              {ARCHIVE_REASONS_POST_COMMIT.map(r => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={() => {
                  if (!archiveReason) return;
                  setArchiving(false);
                  onDismiss(p.id, "archive-qpo", { reason: archiveReason });
                }}
                disabled={!archiveReason || isLoading}
                style={{
                  flex: 1, padding: "8px 16px", borderRadius: 4, border: "none",
                  background: !archiveReason ? S.borderLight : S.border,
                  color: !archiveReason ? S.muted : S.body,
                  fontSize: 12, fontWeight: 700,
                  cursor: !archiveReason ? "default" : "pointer",
                  fontFamily: "'Open Sans',sans-serif",
                }}
              >
                {isLoading ? "..." : "Yes, Archive"}
              </button>
              <button
                onClick={() => { setArchiving(false); setArchiveReason(""); }}
                style={{
                  flex: 1, padding: "8px 16px", borderRadius: 4,
                  border: `1px solid ${S.border}`, background: S.white,
                  color: S.body, fontSize: 12, fontWeight: 700, cursor: "pointer",
                  fontFamily: "'Open Sans',sans-serif",
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PaymentHistory({ payments, onAction, onDismiss, actionLoading, onHome }) {
  // ── Pipeline totals ──────────────────────────────────────────────
  // Every row on this tab is at or past the consultation: `consultations`
  // is filtered to STATUS.step >= 3 (confirmed) and not yet converted.
  // So "post-consultation only" needs no extra filter here — just don't
  // widen the input beyond `payments`.
  const totals = React.useMemo(() => {
    const Q = window.QpoCost;
    let low = 0, high = 0, fees = 0, unpriced = 0;
    for (const p of payments) {
      low  += Number(p.lowEndCost) || 0;
      high += Number(p.totalCost)  || 0;
      // The fee is computed on the LOW END, never the grand total —
      // contract-render.js line 522 picks qpo_low_end_cost and hands that
      // to computeFeeBundle. Using totalCost here would inflate the tally
      // by the premium add-ons and disagree with the contract the
      // architect is about to issue.
      const rate = Number(p.feeRate);
      if (Q && typeof Q.computeFeeBundle === 'function' && isFinite(rate) && rate > 0) {
        const b = Q.computeFeeBundle(Number(p.lowEndCost) || 0, rate);
        if (b && b.fee != null) fees += b.fee; else unpriced += 1;
      } else {
        // No rate, or the engine isn't loaded. Never substitute a default —
        // a stored or assumed rate reaching a money figure is the bug this
        // codebase keeps guarding against. Count it and say so instead.
        unpriced += 1;
      }
    }
    // Nearest $10, never cents. House style.
    const r10 = n => Math.round(n / 10) * 10;
    return { low: r10(low), high: r10(high), fees: r10(fees), unpriced };
  }, [payments]);

  const hasTotals = payments.length > 0;

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      {/* Mirrors the inbox tally band. No period toggle — a consultation is
          either in progress or it isn't, so a time window would only confuse. */}
      <div style={{
        marginBottom: 16, padding: "14px 18px", borderRadius: 8,
        background: S.greenDark,
      }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <div style={{ fontSize: 30, fontWeight: 700, color: "#7CCB92", lineHeight: 1 }}>
            {payments.length}
          </div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", letterSpacing: "0.02em" }}>
            {payments.length === 1 ? "consultation in progress" : "consultations in progress"}
          </div>
        </div>
        {/* One number, broken down (2 Nov 2026): accepted-but-unbooked
            requests now live on this tab too. */}
        {(() => {
          const sched = payments.filter(p => (p.status === 'purchased' || p.status === 'scheduling') && !p.slotStartAt).length;
          if (!sched) return null;
          return (
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", marginTop: 6, fontFamily: "'Roboto Mono',monospace" }}>
              {payments.length - sched} booked · {sched} scheduling
            </div>
          );
        })()}

        {hasTotals && (
          <div style={{
            display: "flex", flexWrap: "wrap", gap: "14px 28px",
            justifyContent: "space-between", alignItems: "flex-start",
            marginTop: 14, paddingTop: 13,
            borderTop: "1px solid rgba(255,255,255,0.14)",
          }}>
            <div>
              <div style={{
                fontSize: 10, fontWeight: 600, letterSpacing: "0.09em",
                textTransform: "uppercase", color: "rgba(255,255,255,0.55)",
              }}>
                Construction cost
              </div>
              {/* A range, not a single number: the delta IS the contractor
                  caliber, which is what the homeowner is told on qpo.html.
                  Picking one end would make this band disagree with the
                  page the figures came from. */}
              <div style={{ fontSize: 16, fontWeight: 700, color: "#fff", marginTop: 3 }}>
                {money(totals.low)} <span style={{ opacity: 0.5, fontWeight: 400 }}>–</span> {money(totals.high)}
              </div>
            </div>

            <div style={{ textAlign: "right", marginLeft: "auto" }}>
              <div style={{
                fontSize: 10, fontWeight: 600, letterSpacing: "0.09em",
                textTransform: "uppercase", color: "rgba(255,255,255,0.55)",
              }}>
                Running fee conversion
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#7CCB92", marginTop: 3 }}>
                {money(totals.fees)}
              </div>
              {/* A total that quietly omits rows is worse than a smaller one
                  with a note. */}
              {totals.unpriced > 0 && (
                <div style={{ fontSize: 10.5, color: "rgba(255,255,255,0.55)", marginTop: 3 }}>
                  {totals.unpriced === 1
                    ? "1 QPO has no fee rate and isn't counted"
                    : `${totals.unpriced} QPOs have no fee rate and aren't counted`}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <Section
        subtitle={undefined}
      >
        {payments.length === 0 ? (
          <div style={{ padding: "40px 20px", textAlign: "center", color: S.muted, fontSize: 12, background: S.white, borderRadius: 6, border: `1px solid ${S.border}` }}>
            No consultations accepted yet. When you accept a consultation from the QPO Inbox, it will appear here.
          </div>
        ) : (
          payments.map(p => {
            // Two branches were removed here. The lost-to-another card became
            // unreachable when archived deals stopped entering the active
            // array, and the converted card when hires moved to the Clients
            // tab. Every row reaching this point is a live consultation.
            return (
              <ConsultationRow
                key={p.id}
                p={p}
                onAction={onAction}
                onDismiss={onDismiss}
                actionLoading={actionLoading}
                onHome={onHome}
              />
            );
          })
        )}
      </Section>
    </div>
  );
}

// ══════════════════════════════════════
// TAB ALERTS — badges + sounds (15 Oct 2026)
// ══════════════════════════════════════
// Each tab carries a count, and a short sound plays when something new
// lands on it:
//   Qualified Project Outlines — new requests awaiting accept (the badge
//     that already existed). Soft doorbell.
//   Consultations — a newly booked consultation, a moved time, or a new
//     homeowner comment, since the architect last opened the tab. Marimba.
//   Clients — a newly signed contract since the tab was last opened.
//     Cash register.
// When several tabs have news at once, every sound plays, one after the
// other about 1.5s apart: register, then doorbell, then marimba
// (15 Oct 2026). On opening the OS the same sequence plays for whatever
// arrived while it was closed — new requests not yet heard, plus anything
// behind the Consultations and Clients badges. The very first open in a
// browser stays silent and treats everything as already seen.
//
// "Seen" is remembered per architect in THIS browser (localStorage).
// Nothing is written to HubSpot: a badge is a reading aid, not a record.
//
// Sounds are synthesized with Web Audio (picked on the preview page,
// 15 Oct). Browsers only allow audio after the person has clicked or
// typed on the page, so a dashboard restored by a refresh stays silent
// until the first click anywhere. Muting is per browser.
const OSSounds = (() => {
  let ctx = null, master = null;
  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function strike(t, freq, dur, partials, peak) {
    partials.forEach(([ratio, g], i) => {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq * ratio;
      const d = dur / (1 + i * 0.6);
      v.gain.setValueAtTime(0.0001, t);
      v.gain.exponentialRampToValueAtTime(peak * g, t + 0.004);
      v.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(v); v.connect(master);
      o.start(t); o.stop(t + d + 0.05);
    });
  }
  function noise(t, dur, freq, q, peak) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const v = ctx.createGain(); v.gain.value = peak;
    src.connect(f); f.connect(v); v.connect(master);
    src.start(t);
  }
  const SOFT = [[1, 1], [2, 0.12]];
  const WOOD = [[1, 1], [3.9, 0.25], [9.2, 0.06]];
  const BELL = [[1, 1], [2.4, 0.5], [3.9, 0.3], [5.4, 0.15], [6.8, 0.08]];
  const SOUNDS = {
    doorbell(t) { strike(t, 659.25, 1.2, SOFT, 0.3); strike(t + 0.6, 523.25, 1.6, SOFT, 0.3); },
    marimba(t)  { strike(t, 783.99, 0.55, WOOD, 0.5); strike(t + 0.13, 1046.5, 0.7, WOOD, 0.5); },
    register(t) {
      noise(t, 0.05, 2500, 1.2, 0.9);
      noise(t + 0.06, 0.04, 1200, 2, 0.7);
      strike(t + 0.12, 2093.0, 1.3, BELL, 0.32);
      strike(t + 0.125, 2637.0, 1.0, BELL, 0.16);
    },
  };
  const GAP = 1.5;            // seconds between sounds in a sequence
  let pending = null;         // a sequence waiting for the first click
  function playSeq(names) {
    const list = (names || []).filter(n => SOUNDS[n]);
    if (!list.length) return;
    try {
      if (!ac()) return;
      if (ctx.state !== 'running') { pending = list; return; }
      const t0 = ctx.currentTime + 0.03;
      list.forEach((n, i) => SOUNDS[n](t0 + i * GAP));
    } catch (e) { /* a missed chime is never an error */ }
  }
  return {
    // Arming also plays anything that arrived before audio was allowed —
    // the "while you were away" sounds on a dashboard restored by refresh.
    unlock() {
      try {
        if (!ac()) return;
        if (pending) {
          const list = pending; pending = null;
          ctx.resume().then(() => playSeq(list)).catch(() => {});
        }
      } catch (e) {}
    },
    play(name) { playSeq([name]); },
    playSeq,
  };
})();

function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, val); } catch (e) {} }

function useTabAlerts({ email, inboxIds, consultations, clients, tab, ready }) {
  const storeKey = 'scopify-os-seen:' + String(email || '').toLowerCase();
  const [muted, setMuted] = useState(() => lsGet('scopify-os-muted') === '1');
  const mutedRef = React.useRef(muted);
  mutedRef.current = muted;
  const [, setSeenVer] = useState(0);
  const prevRef = React.useRef(null);
  const seenRef = React.useRef(undefined);
  if (seenRef.current === undefined) {
    try { seenRef.current = JSON.parse(lsGet(storeKey) || 'null'); } catch (e) { seenRef.current = null; }
  }

  // Browsers hold audio until a gesture; the first click anywhere arms it.
  useEffect(() => {
    const arm = () => OSSounds.unlock();
    document.addEventListener('pointerdown', arm);
    document.addEventListener('keydown', arm);
    return () => {
      document.removeEventListener('pointerdown', arm);
      document.removeEventListener('keydown', arm);
    };
  }, []);

  // What each card looks like for alert purposes. A consultation counts as
  // new when it first appears (booked), when its time moves, or when the
  // homeowner has left comments the architect hasn't answered. Status is
  // left out on purpose: most status changes are the architect's own.
  const cur = {
    inbox: inboxIds.map(String),
    consult: {},
    clients: clients.map(c => String(c.id)),
  };
  consultations.forEach(c => {
    // Accepted but unbooked (2 Nov 2026) is the architect's own doing, not
    // news. It enters the alert set when it books, which is the marimba.
    if ((c.status === 'purchased' || c.status === 'scheduling') && !c.slotStartAt) return;
    cur.consult[String(c.id)] = {
      slot: c.slotStartAt || '',
      comments: c.awaitingArchitectReply ? (c.commentCount || 0) : 0,
    };
  });
  const sig = JSON.stringify(cur);

  const consultIsNew = (id, c, base) => {
    const b = base && base[id];
    return !b || b.slot !== c.slot || c.comments > b.comments;
  };

  useEffect(() => {
    if (!ready) return;
    let seen = seenRef.current;
    const firstEver = !seen || typeof seen !== 'object';
    // First time in this browser: everything already here counts as seen.
    if (firstEver) {
      seen = { consult: Object.assign({}, cur.consult), clients: cur.clients.slice(), inbox: cur.inbox.slice() };
    }
    seen.consult = seen.consult || {};
    seen.clients = Array.isArray(seen.clients) ? seen.clients : [];
    // Requests already announced. A browser that predates this field
    // starts with today's inbox rather than ringing for all of it.
    seen.inbox = Array.isArray(seen.inbox) ? seen.inbox : cur.inbox.slice();

    // What's news on this pass. Against the last pass while the OS is
    // open; on the first pass of a visit, against what was last HEARD.
    // Heard is kept apart from seen: a badge stays until the tab is
    // opened, but its sound plays once, not on every visit.
    const prev = prevRef.current;
    const base = prev || {
      inbox: seen.inbox,
      clients: Array.isArray(seen.heardClients) ? seen.heardClients : seen.clients,
      consult: seen.heardConsult || seen.consult,
    };
    const baseInbox = new Set(base.inbox), baseClients = new Set(base.clients);
    const seq = [];
    if (!firstEver) {
      if (cur.clients.some(id => !baseClients.has(id))) seq.push('register');
      if (cur.inbox.some(id => !baseInbox.has(id))) seq.push('doorbell');
      if (Object.keys(cur.consult).some(id => consultIsNew(id, cur.consult[id], base.consult))) seq.push('marimba');
    }
    if (seq.length && !mutedRef.current) OSSounds.playSeq(seq);

    // Then record what this browser has now seen.
    seen.inbox = cur.inbox.slice();
    seen.heardClients = cur.clients.slice();
    seen.heardConsult = Object.assign({}, cur.consult);
    if (tab === 'payments') seen.consult = Object.assign({}, cur.consult);
    if (tab === 'clients') seen.clients = Array.from(new Set(seen.clients.concat(cur.clients)));
    seenRef.current = seen;
    lsSet(storeKey, JSON.stringify(seen));
    setSeenVer(v => v + 1);
    prevRef.current = cur;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ready, tab, storeKey]);

  const seen = seenRef.current;
  const consultBadge = seen && seen.consult
    ? Object.keys(cur.consult).filter(id => consultIsNew(id, cur.consult[id], seen.consult)).length
    : 0;
  const seenClients = new Set((seen && seen.clients) || []);
  const clientsBadge = seen ? cur.clients.filter(id => !seenClients.has(id)).length : 0;

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    lsSet('scopify-os-muted', next ? '1' : '0');
    if (!next) { OSSounds.unlock(); setTimeout(() => OSSounds.play('marimba'), 60); }
  }

  return { consultBadge, clientsBadge, muted, toggleMute };
}

function NavPill({ item, open, locked, badge, onToggle }) {
  const sans = "'Open Sans',sans-serif";
  return (
    <div onClick={locked ? undefined : onToggle} style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '15px 18px', margin: '10px 14px 0',
      // Inverted 22 Aug. Unselected pills are dark green — they read as the
      // menu, one solid stack. The open one goes white with a light-green
      // outline so it reads as a surface the panel below belongs to, rather
      // than as the loudest thing on screen.
      background: open ? S.white : S.greenDark,
      border: `1px solid ${open ? "#7CCB92" : S.greenDark}`,
      borderRadius: 6, cursor: locked ? 'default' : 'pointer',
      // Sticky so the open panel always has a one-tap way back to the
      // stack. Without it, switching sections from the bottom of a long
      // QPO list means scrolling past everything to find the next pill.
      position: open ? 'sticky' : 'static', top: open ? 0 : 'auto', zIndex: open ? 60 : 'auto',
    }}>
      <span style={{
        flex: 1, fontSize: 14, fontWeight: open ? 700 : 600, fontFamily: sans,
        color: open ? S.greenDark : (locked ? "rgba(255,255,255,0.35)" : S.white),
      }}>{item.label}</span>
      {locked && <span style={{ fontSize: 11, color: S.amber, fontFamily: sans }}>Not visible yet</span>}
      {!locked && badge > 0 && (
        <span style={{
          background: S.amber, color: S.white, fontSize: 10, fontWeight: 700,
          padding: '2px 7px', borderRadius: 9,
        }}>{badge}</span>
      )}
      <span style={{ fontSize: 13, color: open ? S.greenDark : "rgba(255,255,255,0.6)", transform: open ? 'rotate(180deg)' : 'none' }}>⌄</span>
    </div>
  );
}

// The primary nav, in funnel order: outlines arrive, consultations happen,
// clients convert. My Practice is the bookend — it was buried under the
// avatar, which framed the architect's own portfolio, rate and contract
// terms as settings rather than as the thing that makes them matchable.
//
// "Qualified Project Outlines" is spelled out rather than abbreviated. It
// is the product's coined term and the tab is the only place it gets
// taught; the panel inside is still the inbox.
const NAV_ITEMS = [
  { id: "home",     label: "Overview" },
  { id: "inbox",    label: "Qualified Project Outlines" },
  { id: "payments", label: "Consultations" },
  { id: "clients",  label: "Clients" },
  { id: "profile",  label: "My Practice" },
  // Promoted out of the overflow menu 28 Aug. It stopped being a graveyard
  // the moment archived deals became resurrectable — a place you go back to
  // is a step, not a bin.
  { id: "archive",  label: "Archive" },
];

// ══════════════════════════════════════
// HOME
// ══════════════════════════════════════
// The welcome mat, and the answer to the only question an architect opens
// this app with: what has a clock running on me.
//
// The organising split is COURT, read from window.StageConfig via
// isArchitectCourt / isHomeownerCourt — the same predicates update-qpo.js
// uses, so this page cannot drift from the server's idea of whose move it
// is. Every band is projected from `qpos`, which the dashboard has already
// loaded; Home adds no fetch of its own.
//
// Bands render only when they have contents, so an architect with nothing
// outstanding sees a short page rather than four empty headings.

function fmtRemaining(iso) {
  // Wall-clock remaining, not business hours. The business-hours arithmetic
  // lives in stage-config.js and is the server's job; restating it here
  // would be a second implementation of addBusinessHours, which is exactly
  // what that module exists to prevent. So this reads "by Thursday 4pm",
  // never "41 business hours" — a date an architect can act on rather than
  // a number they would have to convert.
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const now = Date.now();
  const ms = t - now;
  if (ms <= 0) return { text: 'overdue', urgent: true };

  // CALENDAR DAYS, not elapsed hours. This is the whole fix.
  //
  // The buckets used to be `hrs < 24 → today` and `hrs < 48 → tomorrow`,
  // which is not what either word means. At 6:20pm on Tuesday a Wednesday
  // 3:00pm deadline is 20.7 hours away, so it read "by 3:00 PM today" while
  // the consultation card for the same deal correctly read "Wed, Sep 2".
  // The same error one bucket up: 38.7 hours out read "tomorrow" when the
  // card said Thursday.
  //
  // Both surfaces read the identical qpo_stage_expires_at. The data was
  // never wrong; only this arithmetic was. Anchoring on midnight asks the
  // question the words actually pose — what DATE is it — instead of how
  // much time is left.
  const midnight = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const d = new Date(t);
  const days = Math.round((midnight(d) - midnight(new Date(now))) / 864e5);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  // Urgency now matches the card's amber threshold too. Home flagged
  // anything under 48 hours; the card flags under 24. Two surfaces
  // disagreeing about what counts as urgent is the same class of bug as
  // disagreeing about the date.
  const urgent = ms < 24 * 36e5;

  if (days === 0) return { text: `by ${time} today`, urgent: true };
  if (days === 1) return { text: `by ${time} tomorrow`, urgent };

  // Beyond tomorrow, the CARD'S EXACT FORMAT — 'Thu, Sep 3 · 9:00 AM'.
  // A bare weekday was also ambiguous past seven days: "by Thursday" could
  // be either one. Printing what the card prints removes both the ambiguity
  // and any chance of the two drifting again.
  const date = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return { text: `by ${date} \u00b7 ${time}`, urgent };
}

// What the architect is expected to DO in each of their stages. The stage
// label alone ("Preparing Draft") names a state; this names a next action.
const COURT_ACTION = {
  'scheduling-discovery':    'Offer consultation times',
  'preparing-draft':         'Prepare and send the draft',
  'issuing-final-contract':  'Issue the final contract',
};
const WAITING_ON = {
  'scheduled-discovery':     'Consultation booked',
  'draft-under-review':      'Reviewing your draft',
  'awaiting-signature':      'Signing your contract',
};

function HomeCard({ children, onClick, urgent }) {
  return (
    <div onClick={onClick} className="sc-glass-row" style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
      borderLeft: urgent ? `3px solid ${S.amber}` : undefined,
      borderRadius: 8, marginBottom: 8, cursor: onClick ? 'pointer' : 'default',
    }}>{children}</div>
  );
}

// FunnelBar replaced the axonometric pie on 1 Sep. The pie showed three
// numbers the cards already state precisely, cost most of a phone screen
// before a single KPI was visible, and its card-to-layer link could not
// work on touch — you could never see the pie and the third card at once.
// Pipeline Summary. Widths stay at 0 until the card scrolls into view, then
// the three bars run out in sequence. IntersectionObserver rather than a
// scroll listener: it fires once, off the main thread, and needs no
// measuring on every frame.
function PipelineBars({ funnel }) {
  const ref = React.useRef(null);
  const [grown, setGrown] = useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // No IntersectionObserver (or reduced motion): show the bars at once
    // rather than leaving them at zero, which would read as no pipeline.
    if (typeof IntersectionObserver === 'undefined') { setGrown(true); return; }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setGrown(true); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const received = funnel?.received || 0;
  // Stages are counted by their own dates now, so on a short window the
  // three need not nest. Scale to the largest of them; an empty window
  // keeps the card and shows three zero bars at their minimum width.
  const top = Math.max(received, funnel?.consults || 0, funnel?.clients || 0);
  // Floor of 13% so a very small count still has room for its own number.
  const w = n => `${Math.max(13, top > 0 ? (n / top) * 100 : 0)}%`;

  return (
    <div ref={ref} className="sc-pane sc-bars">
      <div className="sc-khd" style={{ marginBottom: 10 }}>Pipeline Summary</div>
      <div className="sc-bwrap">
        <div className="sc-bar sc-b1" style={{ width: grown ? '100%' : 0 }}>
          <span className="sc-btick">{received}</span>
        </div>
        <div className="sc-bar sc-b2" style={{ width: grown ? w(funnel.consults) : 0 }}>
          <div className="sc-fill"><span className="sc-btick">{funnel.consults}</span></div>
        </div>
        <div className="sc-bar sc-b3" style={{ width: grown ? w(funnel.clients) : 0 }}>
          <div className="sc-fill"><span className="sc-btick">{funnel.clients}</span></div>
        </div>
      </div>
      <div className="sc-blegend">
        {/* Reversed to read left-to-right the way the bars stack: brass sits
            on top and starts at the left edge, so the key now runs in the
            same order the eye meets the colours. */}
        <span><i style={{ background: '#C6A466' }} />Clients Converted</span>
        <span><i style={{ background: '#579A74' }} />Consultations Completed</span>
        <span><i style={{ background: '#1D4D33' }} />Consultations Requested</span>
      </div>
    </div>
  );
}

function HomeView({ session, qpos, engagements, clients, newCount, onGo, funnel }) {
  const sans = "'Open Sans',sans-serif";
  const mono = "'Roboto Mono',monospace";
  const SCw = (typeof window !== 'undefined' && window.StageConfig) || null;

  const stageOf = (q) => resolveStage(q.consultationStage);
  const inArchitectCourt = (k) =>
    SCw && typeof SCw.isArchitectCourt === 'function'
      ? SCw.isArchitectCourt(k) : !!COURT_ACTION[k];
  const inHomeownerCourt = (k) =>
    SCw && typeof SCw.isHomeownerCourt === 'function'
      ? SCw.isHomeownerCourt(k) : !!WAITING_ON[k];

  // NEW QPOs are their own band. They sit at consultation-requested with a
  // routing window, not a stage clock, and they are the only item here that
  // can be lost to another architect rather than merely go stale.
  const fresh = qpos.filter(q => q.status === 'consultation-requested');

  const mine = qpos
    .filter(q => q.status !== 'consultation-requested' && inArchitectCourt(stageOf(q)))
    .sort((a, b) => (Date.parse(a.stageExpiresAt || 0) || 8e15) - (Date.parse(b.stageExpiresAt || 0) || 8e15));

  const theirs = qpos
    .filter(q => inHomeownerCourt(stageOf(q)))
    .sort((a, b) => (Date.parse(a.stageExpiresAt || 0) || 8e15) - (Date.parse(b.stageExpiresAt || 0) || 8e15));

  // Setup gaps. profileComplete now means PRESENTABLE — images, availability,
  // project types — and is what decides whether a homeowner can be shown
  // this architect at all. The contract items do not block matching; they
  // block drafting, so they are listed as forewarning rather than alarm.
  const gaps = [];
  if (session.profileComplete === false) {
    gaps.push({ k: 'presentable', urgent: true,
      text: 'Your practice is not yet visible to homeowners.',
      sub: 'Availability, three portfolio images and project types are what make you matchable.' });
  }
  if (session.feeRate == null || session.feeRate === '') {
    gaps.push({ k: 'fee', urgent: false,
      text: 'No usual fee rate set.',
      sub: 'You can still receive QPOs and hold consultations. You will need a rate before you can issue a contract.' });
  }
  const noTerms = !String(session.contractIncluded || '').trim();
  if (noTerms) {
    gaps.push({ k: 'terms', urgent: false,
      text: 'Your contract has no scope of services.',
      sub: 'We seeded a starting point you can edit. Read it before your first draft — you will be asked to confirm it.' });
  }

  const firstName = String(session.firstName || session.name || '').trim().split(/\s+/)[0] || '';
  const nothingYet = qpos.length === 0;
  // First <H> after a section title sits tighter — the title already
  // supplies the space above it.
  const H = ({ children }) => (
    <div style={{ fontSize: 10.5, color: S.muted, fontFamily: sans, fontWeight: 600,
      textTransform: 'uppercase', letterSpacing: '.12em', margin: '22px 0 9px' }}>{children}</div>
  );

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '4px 0 28px' }}>

      <div className="sc-pagetitle">
        Sales and Marketing Pipeline Events{session.firm ? ` at ${session.firm}` : ''}
      </div>

          {/* Card one — the door. Only what Scopify delivered. Hidden until a
              request exists; a $0 door on week one reads as a verdict. */}
          <div className="sc-kpihd">What Scopify has brought to your door</div>

          {/* Pills scope everything below them: the door, the funnel, the
              KPI cards. Always rendered — an empty month must never hide
              the way back to Year to Date. */}
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            {(funnel?.timeframes || []).map(t => (
              <div key={t.id} onClick={() => funnel.onTimeframe(t.id)}
                className={`sc-tf${funnel.timeframe === t.id ? ' on' : ''}`}>
                {t.label}
              </div>
            ))}
          </div>

          {/* Card one — the door. Only what Scopify delivered. Zero is a fine
              number on a quiet month; the card stays, the copy changes. */}
          {funnel?.received > 0 ? (
            <div className="sc-pane sc-door good">
              <div className="sc-kicker">{(funnel.timeframes || []).find(t => t.id === funnel.timeframe)?.label || 'Year to Date'}</div>
              <div className="sc-hrow">
                <span className="sc-score sc-brass-lg">{shortMoney(funnel.build)}</span>
                <span className="sc-cap">
                  <b>in construction budgets</b> — {funnel.received} {funnel.received === 1 ? 'homeowner' : 'homeowners'} asked to meet you,
                  each with a scoped outline and a market-based estimate of what their home renovation and new build projects will cost to build.
                </span>
              </div>
              {funnel.knocked > 0 && (
                <div className="sc-delta">
                  <i className="sc-up" /> +{funnel.knocked} knocked this week
                  <small> — {money(funnel.knockedBuild)} in construction budget{funnel.knocked > 1 ? 's' : ''}</small>
                </div>
              )}
            </div>
          ) : (
            <div className="sc-pane sc-door">
              <div className="sc-kicker">{(funnel?.timeframes || []).find(t => t.id === funnel?.timeframe)?.label || 'Year to Date'}</div>
              <div className="sc-hrow">
                <span className="sc-score sc-brass-lg">$0</span>
                <span className="sc-cap">No one has knocked in this window yet. A quiet month is still a month — Year to Date has the whole picture.</span>
              </div>
            </div>
          )}

      {/* The honest empty state. A new architect has no clocks, and the worst
          thing this page could do is look broken or imply they should sit
          here refreshing. */}
      {nothingYet && (
        <div className="sc-glass-card" style={{ marginTop: 12, padding: '16px 18px', borderRadius: 8 }}>
          <div style={{ fontSize: 13.5, color: S.body, fontFamily: sans, lineHeight: 1.65, textWrap: 'balance' }}>
            No Qualified Project Outlines yet. When a homeowner in your service area
            finishes one and picks you, it lands here and we email you — you do not
            need to watch this page.
          </div>
          <div style={{ fontSize: 12.5, color: S.muted, fontFamily: sans, lineHeight: 1.65, marginTop: 10, textWrap: 'balance' }}>
            A QPO arrives already scoped and priced against your local market. You
            decide whether to offer a consultation; the homeowner books a time; the
            contract is drafted here.
          </div>
        </div>
      )}

      {/* One title over the whole action stack. The four sections beneath
          are all the same kind of thing — something that happened, or is
          about to — and each was announcing itself independently. */}

      {gaps.length > 0 && (
        <React.Fragment>
          <H>Needs setting up</H>
          {gaps.map(g => (
            <HomeCard key={g.k} urgent={g.urgent} onClick={() => onGo('profile')}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: S.dark, fontFamily: sans, textWrap: 'balance' }}>{g.text}</div>
                <div style={{ fontSize: 11.5, color: S.muted, fontFamily: sans, lineHeight: 1.5, marginTop: 3, textWrap: 'balance' }}>{g.sub}</div>
              </div>
              <div style={{ fontSize: 11.5, color: S.green, fontFamily: sans, fontWeight: 600, whiteSpace: 'nowrap' }}>My Practice →</div>
            </HomeCard>
          ))}
        </React.Fragment>
      )}

      {fresh.length > 0 && (
        <React.Fragment>
          <H>New — decide before the window closes</H>
          {fresh.map(q => {
            const r = fmtRemaining(q.expiresAt);
            return (
              <HomeCard key={q.id} urgent onClick={() => onGo('inbox')}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: S.dark, fontFamily: sans }}>{maskName(q.homeownerName, q.status)}</div>
                  <div style={{ fontSize: 11.5, color: S.muted, fontFamily: sans, marginTop: 2 }}>
                    Offer a consultation{r ? ` — ${r.text}` : ''}
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: S.green, fontFamily: sans, fontWeight: 600, whiteSpace: 'nowrap' }}>Open →</div>
              </HomeCard>
            );
          })}
        </React.Fragment>
      )}

      {mine.length > 0 && (
        <React.Fragment>
          <H>Your move</H>
          {mine.map(q => {
            const k = stageOf(q);
            const r = fmtRemaining(q.stageExpiresAt);
            return (
              <HomeCard key={q.id} urgent={!!(r && r.urgent)} onClick={() => onGo('payments')}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: S.dark, fontFamily: sans }}>{maskName(q.homeownerName, q.status)}</div>
                  <div style={{ fontSize: 11.5, color: S.muted, fontFamily: sans, marginTop: 2 }}>
                    {COURT_ACTION[k] || 'Needs you'}{r ? ` — ${r.text}` : ''}
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: S.green, fontFamily: sans, fontWeight: 600, whiteSpace: 'nowrap' }}>Open →</div>
              </HomeCard>
            );
          })}
        </React.Fragment>
      )}

      {/* Read-only. Nothing to do, but it explains the silence — which is
          what makes a marketplace feel dead when it is simply someone
          else's turn. */}
      {theirs.length > 0 && (
        <React.Fragment>
          <H>Homeowner's move</H>
          {/* Glass on a LIGHT page is a different problem than glass on the
              sign-in. backdrop-filter still needs something behind it to
              refract, and a flat cream field blurs to itself — the rows would
              read as plain white pills. So a barely-there green wash sits
              under the group: enough structure for the blur to bend, far too
              faint to darken the page. Background stays light. */}
          <div style={{ position: 'relative' }}>
            <div aria-hidden="true" style={{
              position: 'absolute', inset: '-10px -6px', pointerEvents: 'none',
              background:
                'radial-gradient(46% 60% at 14% 22%, rgba(45,110,72,0.13) 0%, rgba(45,110,72,0) 70%),' +
                'radial-gradient(40% 55% at 82% 74%, rgba(45,110,72,0.10) 0%, rgba(45,110,72,0) 72%)',
              filter: 'blur(14px)', borderRadius: 16,
            }} />

            <div style={{ position: 'relative' }}>
              {theirs.map(q => {
                const k = stageOf(q);
                const r = fmtRemaining(q.stageExpiresAt);
                const needsReply = q.awaitingArchitectReply === true;
                return (
                  <div key={q.id}
                    onClick={() => onGo('payments', q.id)}
                    className="sc-glass-row"
                    style={{ display: 'flex', alignItems: 'center', gap: 12,
                      padding: '11px 14px', marginBottom: 6, borderRadius: 10,
                      cursor: 'pointer' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 12.5, color: S.body, fontFamily: sans, fontWeight: 600 }}>{maskName(q.homeownerName, q.status)}</div>
                      {/* Deadline is set right, not run on after an em dash.
                          The action and the clock are two different facts;
                          reading down a column of times is how you find the
                          one that is closest. */}
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10,
                        fontSize: 11, color: S.muted, fontFamily: sans, marginTop: 2 }}>
                        <span style={{ flex: 1, minWidth: 0 }}>{WAITING_ON[k] || 'Waiting on the homeowner'}</span>
                        {r && <span style={{ whiteSpace: 'nowrap', color: r.urgent ? S.amber : S.muted,
                          fontWeight: r.urgent ? 600 : 400 }}>{r.text}</span>}
                      </div>
                    </div>
                    {/* The homeowner spoke last, so the ball is quietly back
                        with the architect even though the STAGE still reads as
                        theirs. Without this a comment posted this morning goes
                        unseen until the architect happens to open that QPO. */}
                    {needsReply && (
                      <div style={{ fontSize: 11.5, color: S.green, fontFamily: sans,
                        fontWeight: 600, whiteSpace: 'nowrap' }}>
                        See comments{q.commentCount ? ` (${q.commentCount})` : ''} →
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </React.Fragment>
      )}

      {!nothingYet && (
        <React.Fragment>
          {/* "Where things stand" retired 1 Sep — the two headings below name
              their own sections, and a third label above them was a lid on
              a box that did not need one. */}

          {/* One track = every consultation requested. Each shorter bar is
              superimposed and left-aligned, so the three read as nested
              portions of one whole rather than three separate measures. */}
          {/* key forces a remount on every timeframe switch, so grown resets
              to false and the three bars replay from zero rather than
              sliding between values. */}
          <PipelineBars key={funnel?.timeframe} funnel={funnel} />


          {/* Touch handlers removed: on a phone the pie is already scrolled
              off by the time a card is tapped, so lighting a layer nobody
              can see is motion without information. Hover only. */}
          <div className="sc-kpihd">Key Performance Indicators</div>
          <div className="sc-kpis">
            <div className="sc-pane sc-kpi">
              <div className="sc-kbody">
                <div className="sc-kleft">
                  {/* "Completed", not "Held". Held reads as a state a
                      consultation is IN — held up, held back, on hold — and
                      leaves open whether it went anywhere. It didn't mean
                      that, but a word that has to be explained is the wrong
                      word on a card meant to be read at a glance. */}
                  <div className="sc-khd">Consultations Completed</div>
                  <div className="sc-kbig sc-brass-lg">{funnel?.consults ?? 0}</div>
                  {funnel?.buildHeld > 0 && (
                    <div className="sc-klrw"><span className="sc-kn sc-brass">{shortMoney(funnel.buildHeld)}</span>
                      <span className="sc-kw">In Construction Budgets Across Those {funnel.consults}</span></div>
                  )}
                </div>
                <div className="sc-krows">
                  {/* Facts only. The old "net business gain" was the modeled
                      hours figure minus spend — the same estimate card two now
                      carries, so it went. */}
                  {funnel?.consultsRate != null && (
                    <div className="sc-krw"><span className="sc-kn sc-brass">{funnel.consultsRate}%</span>
                      <span className="sc-kw">of Homeowners Who Asked, You Met</span></div>
                  )}
                  <div className="sc-krw"><span className="sc-kn sc-brass">{money(funnel?.spend)}</span>
                    <span className="sc-kw">Spent · {money(funnel?.consultPrice)} per Consultation</span></div>
                  {funnel?.consults > 0 && funnel?.buildHeld > 0 && (
                    <div className="sc-krw"><span className="sc-kn sc-brass">{money(Math.round(funnel.buildHeld / funnel.consults))}</span>
                      <span className="sc-kw">Average Project You Sat Down For</span></div>
                  )}
                </div>
              </div>
            </div>

            <div className="sc-pane sc-kpi">
              <div className="sc-kbody">
                <div className="sc-kleft">
                  <div className="sc-khd">Clients Converted</div>
                  <div className="sc-kbig sc-brass-lg">{funnel?.clients ?? 0}</div>
                  {/* Fee capture moves UP, directly under the count it comes
                      from — four clients, this much fee. The two belong
                      together and reading them apart invited the question of
                      which clients the money was from. */}
                  {funnel?.fees > 0 && (
                    <div className="sc-kurw"><span className="sc-kn sc-brass">{money(funnel.fees)}</span>
                      <span className="sc-kw">Running Fee Capture</span></div>
                  )}
                  {/* And construction value takes the foot of the column, where
                      the other two cards already carry theirs. The three then
                      line up across the row: $9.8M requested, $6.1M consulted,
                      this signed. */}
                  {funnel?.buildWon > 0 && (
                    <div className="sc-klrw"><span className="sc-kn sc-brass">{shortMoney(funnel.buildWon)}</span>
                      <span className="sc-kw">Estimated Construction Costs</span></div>
                  )}
                </div>
                <div className="sc-krows">
                  {funnel?.clientsStep != null && (
                    <div className="sc-krw"><span className="sc-kn sc-brass">{funnel.clientsStep}%</span>
                      <span className="sc-kw">Conversion Rate From Completed Consultations</span></div>
                  )}
                  {funnel?.cac != null && (
                    <div className="sc-krw"><span className="sc-kn sc-brass">{money(Math.round(funnel.cac))}</span>
                      <span className="sc-kw">Acquisition Cost per Client</span></div>
                  )}
                  {funnel?.valuePerClient != null && (
                    <div className="sc-krw"><span className="sc-kn sc-brass">{money(Math.round(funnel.valuePerClient))}</span>
                      <span className="sc-kw">Value per Client</span></div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card two — the filter. Who Scopify kept off the calendar. ALL
              TIME: the pills don't touch it, and the kicker says so. Rows
              appear only once get-qpos returns the count. */}
          {funnel?.paused != null && funnel.paused > 0 && (
            <React.Fragment>
              <div className="sc-kpihd sc-highlight-hd">Who Scopify spared you from</div>
              <div className="sc-pane sc-door sc-highlight">
                <div className="sc-kicker">All time</div>
                <div className="sc-facts">
                  <div>
                    <b>{funnel.paused}<u>area homeowners</u></b>
                    <span>
                      chose not to meet with an architect after scoping and pricing their projects.
                      {/* Design fees saved moved off this card (2 Nov 2026): it is the
                          homeowner's saving, and on the architect's dashboard it read as
                          fees the architect didn't earn. It belongs on the homeowner side. */}
                    </span>
                  </div>
                  <div>
                    <b>{funnel.hoursSaved}<u>hours</u></b>
                    <span>you didn't spend booking, prepping and holding consultations, or writing proposals that went nowhere.</span>
                  </div>
                  <div>
                    <b>{money(funnel.hoursSavedValue)}</b>
                    <span>estimated profit saved. <em>Set your billing rate/hour in My Practice.</em></span>
                  </div>
                </div>
              </div>
            </React.Fragment>
          )}

        </React.Fragment>
      )}
    </div>
  );
}

// ══════════════════════════════════════
// MAIN DASHBOARD
// ══════════════════════════════════════
function ScopifyOS({ session: initialSession }) {
  const [session, setSession] = useState(initialSession);
  // Shortcut: ScopeEditor is three levels down and needs only this one
  // string for get-contract's architect-mode check. Replace with proper
  // prop threading if more session data is ever needed down there.
  window.__scopifyArchitectEmail = session.email || '';
  // Same shortcut, same reason: ScopeEditor and ContractOverlay are three
  // levels down and need exactly these two values — the architect's usual
  // rate, to seed the per-deal rate and to keep the inbox from showing an em
  // dash before a draft exists, and whether they have ever confirmed terms,
  // which only decides the wording of the confirmation. Replace with proper
  // prop threading if more session data is ever needed down there.
  window.__scopifyFeeRate = session.feeRate != null ? session.feeRate : null;
  window.__scopifyTermsConfirmedAt = session.termsConfirmedAt || null;
  // Tab survives a refresh. sessionStorage, not localStorage: it should
  // last a working session and reset on a fresh one, and it is per-tab so
  // two windows don't fight. An incomplete profile always wins — that gate
  // exists to stop work starting before the profile can support it.
  const [tab, setTab] = useState(() => {
    // Everyone lands on Home, new and established alike. An incomplete
    // profile used to force the Profile form — being dropped into a form
    // before you have seen what the product is, is the opposite of a
    // welcome. Home's "Needs setting up" band carries that job now, and it
    // links straight through.
    // Deep link from qpo-detail.html after Accept / Decline (2 Nov 2026):
    // /?tab=payments&focus=<dealId> or /?tab=archive&focus=<dealId>.
    try {
      const q = new URLSearchParams(location.search).get("tab");
      if (q && ["home", "inbox", "payments", "clients", "profile", "archive"].includes(q)) return q;
    } catch (e) {}
    try {
      const saved = sessionStorage.getItem("scopify-os-tab");
      // Only trust a value that is still a real tab.
      // Must list every reachable tab, including the two in the overflow
      // menu. A tab missing here silently drops the architect to the inbox
      // on refresh, which is the exact bug this is fixing.
      if (saved && ["home", "inbox", "payments", "clients", "profile", "archive"].includes(saved)) return saved;
    } catch (e) { /* storage unavailable */ }
    return "home";
  });

  useEffect(() => {
    try { sessionStorage.setItem("scopify-os-tab", tab); } catch (e) {}
  }, [tab]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [timeframe, setTimeframe] = useState("ytd");   // wtd/t12 retired
  // Home rows deep-link to the card they describe. Storing the id rather
  // than scrolling straight away because the Consultations list has not
  // mounted yet at the moment the tab flips.
  const [focusDeal, setFocusDeal] = useState(() => {
    try {
      const sp = new URLSearchParams(location.search);
      const f = sp.get("focus");
      // One-shot: strip the query so a refresh doesn't re-jump.
      if (sp.get("tab") || f) history.replaceState(null, "", location.pathname);
      return f && /^\d+$/.test(f) ? f : null;
    } catch (e) { return null; }
  });
  useEffect(() => {
    if (!focusDeal) return;
    // Two frames: one for the tab swap to commit, one for the list to lay
    // out. scrollIntoView on an element that has not been positioned yet
    // silently does nothing.
    // Retries for a few seconds: on a deep link the list has not loaded
    // yet when this first runs (2 Nov 2026).
    let tries = 0, t;
    const attempt = () => {
      const el = document.getElementById(`consult-${focusDeal}`)
        || document.getElementById(`archive-${focusDeal}`);
      if (!el && tries++ < 40) { t = setTimeout(attempt, 150); return; }
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Brass ring so the eye lands on the right card in a long list.
        // A CLASS, not an inline box-shadow: a gradient cannot be expressed
        // as a shadow, so the ring is a masked pseudo-element.
        el.classList.add('sc-focus');
        setTimeout(() => { el.classList.remove('sc-focus'); }, 2000);
      }
      setFocusDeal(null);
    };
    t = setTimeout(attempt, 90);
    return () => clearTimeout(t);
  }, [focusDeal, tab]);
  const [qpos, setQpos] = useState([]);
  // Homeowners who priced a project in this architect's area and stopped.
  // null until get-qpos answers — a zero would read as "nobody was filtered
  // out", which is the opposite of what it means.
  const [selfVetted, setSelfVetted] = useState(null);
  const [selfVettedBuild, setSelfVettedBuild] = useState(null);
  const [archive, setArchive] = useState([]);
  // Asked to meet, never met — scheduling window expired or "Not right
  // now" (3 Oct 2026). Counted on the Overview, never listed.
  const [pausedRequests, setPausedRequests] = useState([]);
  // Which client's executed contract is open. Held here rather than per-row
  // so only one can be open at a time.
  const [contractFor, setContractFor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionLoading, setActionLoading] = useState(null);
  // Plan, free consultations left, card on file — from get-qpos. null until
  // it answers, and on failure: labels fall back to plain.
  const [billing, setBilling] = useState(null);
  // Set when update-qpo.js answers 402 needsCard. Holds the acceptance to
  // retry once the card is saved.
  const [cardGate, setCardGate] = useState(null);
  // Sends My Practice to a sub-tab (the banner's "Replace card"), and
  // reloads the statements after a card save that may have paid one.
  const [profileJump, setProfileJump] = useState(null);
  const [statementsKey, setStatementsKey] = useState(0);

  const profile = {
    name: session.name,
    firm: session.firm,
    email: session.email,
    serviceZips: session.serviceZips,
  };

  useEffect(() => {
    async function fetchQPOs(opts) {
      const quiet = !!(opts && opts.quiet);
      try {
        const res = await fetch(`/.netlify/functions/get-qpos?email=${encodeURIComponent(session.email)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load");
        setQpos(data.qpos || []);
        setArchive(data.archive || []);
        setPausedRequests(data.pausedRequests || []);
        setSelfVetted(typeof data.selfVetted === 'number' ? data.selfVetted : null);
        setSelfVettedBuild(typeof data.selfVettedBuild === 'number' ? data.selfVettedBuild : null);
        setBilling(data.billing || null);
        setLoadError("");   // a good pass clears a stale banner
      } catch (err) {
        console.error("Failed to fetch QPOs:", err);
        // On a background pass, keep the last good data and stay silent.
        // A transient network blip should not replace a working screen
        // with an error the architect did nothing to cause.
        if (!quiet) {
          setLoadError("Unable to load QPOs. Please refresh or contact support@scopifyapp.com.");
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    }
    fetchQPOs();

    // Quiet auto-refresh. A consultation request can land at any time and
    // the architect has a clock running on it, so a dashboard left open all
    // day should not be showing yesterday's inbox.
    //
    // Deliberately NOT setLoading(true) on these passes — flipping the
    // spinner every 10 minutes would blank the tab under whatever the
    // architect was reading. Silent success, silent failure: a refresh that
    // fails leaves the last good data on screen rather than throwing an
    // error banner over work in progress.
    //
    // Every 2 minutes, hidden or not (15 Oct 2026, was 10 and paused when
    // hidden). The tab alerts exist to reach an architect working in
    // another window, which a paused poll never would. Browsers slow
    // timers in background tabs to about once a minute, which is fine.
    const REFRESH_MS = 2 * 60 * 1000;
    const timer = setInterval(() => {
      fetchQPOs({ quiet: true });
    }, REFRESH_MS);

    // Coming back to the tab after a while is exactly when the data is
    // most stale, so refresh on focus too.
    const onVisible = () => { if (!document.hidden) fetchQPOs({ quiet: true }); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session.email]);

  function handleLogout() {
    sessionStorage.removeItem("scopify-os-session");
    localStorage.removeItem("scopify-os-session");
    window.location.reload();
  }

  // Session change that must survive a refresh — same two stores login writes.
  function updateSession(patch) {
    setSession(prev => {
      const next = { ...prev, ...patch };
      try {
        sessionStorage.setItem("scopify-os-session", JSON.stringify(next));
        localStorage.setItem("scopify-os-session", JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  }

  function handleCardSaved(cardLabel, result) {
    updateSession({ cardLabel });
    // A new card pays an unpaid statement on save; architect-card.js
    // answers with the status recomputed from Stripe.
    const status = result && result.billingStatus;
    setBilling(b => b ? {
      ...b, cardOnFile: true, cardLabel, needsCardToAccept: false,
      ...(status ? { billingStatus: status, paymentHold: b.plan !== "internal" && status === "on_hold" } : {}),
    } : b);
    setStatementsKey(k => k + 1);
  }

  function openAccountTab() {
    setProfileJump(j => ({ tab: "account", n: ((j && j.n) || 0) + 1 }));
    setTab("profile");
  }

  function handleProfileSaved(updatedSession) {
    setSession(updatedSession);
    if (updatedSession.profileComplete) {
      setTab("inbox");
    }
  }

  const today = new Date();
  const dayName = today.toLocaleDateString("en-US", { weekday: "long" });
  const dateStr = today.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  const newCount = qpos.filter(q => q.status === "consultation-requested").length;
  // In-progress on the INBOX means pre-consultation only: accepted, link
  // sent, awaiting a booking. A 'confirmed' deal has a booked consultation
  // and lives on the Consultations tab — counting it here double-counted it
  // and made a swept-clean inbox still read "4 in progress".
  const activeCount = qpos.filter(q => ["purchased", "scheduling"].includes(q.status)).length;
  // Pre-consultation QPOs actually shown in the inbox list (step <= 2). Used
  // for the section subtitle so it matches the cards instead of counting
  // confirmed/converted deals that render on other tabs.
  const inboxCount = qpos.filter(q => (STATUS[q.status]?.step ?? 0) <= 2).length;

  // Everything past consultation-requested, mapped once, then split.
  // Nobody is a "client" until they sign: contract review and send happen
  // in Consultations; Clients is purely post-signature. A converted deal
  // leaves Consultations rather than appearing in both — reversible if
  // you'd rather see the whole history in one place.
  const engagements = qpos
    // Anything past consultation-requested. Archived deals no longer reach
    // this array at all — they're history, and history lives in Archive.
    // The Clients-tab metrics read from a wider pool that includes them.
    .filter(q => STATUS[q.status]?.step >= 1)
    .map(q => ({
      id: q.id,
      homeownerName: q.homeownerName,
      scope: q.scope,
      status: q.status,
      consultDate: q.consultDate,
      signedAt: q.signedAt,
      // Contact details, present ONLY on clones the homeowner has signed —
      // get-qpos.js omits both keys entirely otherwise, so undefined here
      // means "not released" rather than "not on file". The Clients card
      // renders them; nothing else reads them.
      homeownerEmail: q.homeownerEmail,
      homeownerPhone: q.homeownerPhone,
      // Fifth time this list has dropped a field get-qpos already returns.
      // requestedAt (HubSpot createdate) is the cohort anchor for the Home
      // funnel — without it every QPO looks like it arrived today.
      requestedAt: q.requestedAt,
      feeTotal: q.feeTotal,
      // consultTime/consultType were dropped here, so the read-only
      // "Scheduled" block rendered an empty time field on every confirmed
      // consultation — the data was in HubSpot the whole time.
      consultTime: q.consultTime,
      consultType: q.consultType,
      discoveryHeldAt: q.discoveryHeldAt,
      purchasedAt: q.purchasedAt,
      consultationStage: q.consultationStage,
      // Third time this mapping has silently dropped a field get-qpos was
      // already returning — after consultTime/consultType, then address/
      // city/zip. stageExpiresAt drives the "Stage ends" note under the
      // status control; without it the note's guard short-circuits and
      // nothing renders, with no error anywhere.
      //
      // This is an EXPLICIT re-map, not a spread. Anything added to
      // get-qpos.js and consumed on a consultation card has to be listed
      // here too.
      stageExpiresAt: q.stageExpiresAt,
      // Homeowner lights (4 Nov 2026). Sixth field this map dropped: the
      // panel's guard is p.lightsOn, so without these the card silently
      // rendered as if the lights didn't exist.
      lightsOn: q.lightsOn,
      light: q.light,
      lightReason: q.lightReason,
      lightNote: q.lightNote,
      lightDecision: q.lightDecision,
      commentCount: q.commentCount,
      awaitingArchitectReply: q.awaitingArchitectReply,
      // Fourth field this map has dropped. PaymentLinkEditor seeds from it,
      // so without it the field renders empty on every card and "Replace"
      // never appears even when a link is on the deal.
      paymentUrl: q.paymentUrl,
      archived: q.archived,
      archiveReason: q.archiveReason,
      hiringReasons: q.hiringReasons,
      // Same trap as consultTime/consultType above: get-qpos returns these,
      // but dropping them here made them invisible to the consultation card.
      address: q.address,
      city: q.city,
      zip: q.zip,
      lineItems: q.lineItems,
      lowEndCost: q.lowEndCost,
      // The frozen pair. IssuedStatusPanel reads these instead of
      // recomputing, because after issue the document is fixed and the
      // scope is not.
      lowEndCostSnapshot: q.lowEndCostSnapshot,
      feeTotal: q.feeTotal,
      totalCost: q.totalCost,
      // Fourth time. qpo_fee_rate is on the deal, get-qpos returns it,
      // ScopeEditor asks for it — and without this line the card renders
      // an em dash. See the note below.
      feeRate: q.feeRate,
      idRequested: q.idRequested,
      // Corner lot (14 Oct 2026). Same trap — copy or the card never sees it.
      cornerLot: q.cornerLot,
      frontYardRooms: q.frontYardRooms,
      // Returning homeowner (31 Oct 2026). Same trap — copy or no chip.
      returning: q.returning,
      // Scheduling week (14 Oct 2026). Same trap again.
      schedWeekOffset: q.schedWeekOffset,
      schedWeekLabel: q.schedWeekLabel,
      // THIRD time this trap has bitten. Every field the consultation
      // card reads must be copied here explicitly — get-qpos.js
      // returning it is not enough, and the symptom is always the same:
      // the data is in HubSpot, the endpoint sends it, the card shows
      // nothing. Add here whenever you add there.
      slotStartAt: q.slotStartAt,
      slotEndAt: q.slotEndAt,
      slotDateLabel: q.slotDateLabel,
      slotTimeLabel: q.slotTimeLabel,
      architectRoomLink: q.architectRoomLink,
      secondChance: q.secondChance,
      secondChanceDeclined: q.secondChanceDeclined,
    }));

  // Tab boundaries, mutually exclusive:
  //   QPO Inbox     — consultation-requested only (decisions)
  //   Consultations — step >= 1 (accepted, booked or not) but not converted
  //   Clients       — converted
  // "Accepted but never booked" is not a consultation. It stays in the
  // inbox, where its 36h scheduling clock lives. (The Confirm form that
  // used to live there was retired with auto-confirm.)
  //
  // Changed 2 Nov 2026: accepted-but-unbooked (purchased, scheduling) moved
  // from the inbox to Consultations. The inbox now holds decisions only.
  // Unbooked rows sort first: they are the ones waiting on the homeowner.
  const consultations = engagements
    .filter(e => STATUS[e.status]?.step >= 1 && e.status !== 'converted')
    .sort((a, b) => {
      const ua = (a.status === 'purchased' || a.status === 'scheduling') && !a.slotStartAt ? 0 : 1;
      const ub = (b.status === 'purchased' || b.status === 'scheduling') && !b.slotStartAt ? 0 : 1;
      return ua - ub;
    });
  const clients = engagements.filter(e => e.status === 'converted');

  // Tab badges and sounds (15 Oct 2026). See TAB ALERTS above NavPill.
  const alerts = useTabAlerts({
    email: session.email,
    inboxIds: qpos.filter(q => q.status === "consultation-requested").map(q => q.id),
    consultations, clients, tab,
    ready: !loading && !loadError,
  });
  const tabBadge = (id) => id === 'inbox' ? newCount
    : id === 'payments' ? alerts.consultBadge
    : id === 'clients' ? alerts.clientsBadge
    : 0;
  // profileComplete read directly: canAccessInbox is declared further down.
  const badgeTotal = (session.profileComplete !== false ? newCount : 0) + alerts.consultBadge + alerts.clientsBadge;
  // The total in the browser tab, so it shows from another tab or window.
  useEffect(() => {
    const base = 'Scopify OS — Architect Dashboard';
    document.title = badgeTotal > 0 ? `(${badgeTotal}) ${base}` : base;
  }, [badgeTotal]);

  // Orange dot on the tab's icon whenever any badge is showing
  // (15 Oct 2026). Drawn on a canvas over the real favicon, so the icon
  // stays the firm's own mark; removed again when the count reaches zero.
  useEffect(() => {
    try {
      // Both icon links (the .ico and the 32px PNG) are repointed, since
      // browsers differ on which one they show. The PNG is drawn from.
      const links = Array.from(document.querySelectorAll('link[rel="icon"]'));
      if (!links.length) return;
      links.forEach(l => { if (!l.dataset.plain) l.dataset.plain = l.getAttribute('href'); });
      if (badgeTotal <= 0) { links.forEach(l => { l.href = l.dataset.plain; }); return; }
      const src = (links.find(l => l.type === 'image/png') || links[0]).dataset.plain;
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 32;
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0, 32, 32);
          g.beginPath(); g.arc(24, 8, 8, 0, Math.PI * 2);
          g.fillStyle = '#FFFFFF'; g.fill();          // ring, so the dot reads on any icon
          g.beginPath(); g.arc(24, 8, 6, 0, Math.PI * 2);
          g.fillStyle = S.amber; g.fill();
          const url = c.toDataURL('image/png');
          links.forEach(l => { l.href = url; });
        } catch (e) { /* keep the plain icon */ }
      };
      img.src = src;
    } catch (e) { /* cosmetic only */ }
  }, [badgeTotal]);

  // ── Consultation metrics ───────────────────────────────────
  // Drawn from BOTH arrays. `qpos` excludes archived deals, so the real
  // losses — "walked away after consultation" — live only in `archive`.
  // Counting from qpos alone would overstate conversion badly.
  // Converted deals appear in both, so dedupe by id.
  const engagementPool = (() => {
    const seen = new Map();
    for (const q of qpos)    seen.set(String(q.id), q);
    for (const a of archive) if (!seen.has(String(a.id))) seen.set(String(a.id), a);
    // Added AFTER the trash filter: these carry no trashed field, and their
    // wipe is how they ended, not archive hygiene. With no consultation
    // anchor they count in "asked to meet you" and land in "paused".
    const pool = Array.from(seen.values()).filter(d => !d.trashed);
    for (const r of pausedRequests) if (!seen.has(String(r.id))) pool.push(r);
    return pool;
  })();

  // A consultation counts once it was actually held or scheduled. Deals
  // that never got a date never had a chance to convert, so they belong
  // in neither the numerator nor the denominator.
  //
  // Known gap: a handful of pre-instrumentation deals were archived
  // "walked away after consultation" with no date written. They fall out
  // here and understate the count slightly. The qpo_consult_at datetime
  // consolidation closes this properly.
  // signedAt is the LAST resort, and it exists so a converted deal can never
  // fall out of the roster. A signature with no consultation date — a deal
  // pushed straight to drafting, or any record predating the consult stamps —
  // anchored on null, was dropped by heldConsults, and vanished from Clients
  // silently. A hire disappearing without an error is the worst failure this
  // dashboard can have.
  function consultAnchor(d) {
    const raw = d.consultDate || d.discoveryHeldAt ||
      (d.status === 'converted' ? d.signedAt : null) || null;
    if (!raw) return null;
    const t = /^\d+$/.test(String(raw)) ? new Date(parseInt(raw, 10)) : new Date(raw);
    return isNaN(t.getTime()) ? null : t;
  }

  // This Week and Trailing 12 dropped 30 Aug. A seven-day window is shorter
  // than the ~3-week arc, so it can only ever show a partial funnel; and
  // Trailing 12 is identical to Year to Date until there is more than a
  // year of history behind it.
  const TIMEFRAMES = [
    { id: "ytd", label: "Year to Date"    },
    { id: "qtd", label: "This Quarter"    },
    { id: "mtd", label: "This Month"      },
  ];

  function timeframeStart(id) {
    const n = new Date();
    // wtd/t12 are no longer offered as buttons, but the resolvers stay: a
    // stored selection from before the change would otherwise fall through
    // to "all time" and silently widen every figure on the page.
    if (id === "wtd") { const d = new Date(n.getFullYear(), n.getMonth(), n.getDate());
                        d.setDate(d.getDate() - d.getDay()); return d; }   // Sunday
    if (id === "mtd") return new Date(n.getFullYear(), n.getMonth(), 1);
    if (id === "qtd") return new Date(n.getFullYear(), Math.floor(n.getMonth() / 3) * 3, 1);
    if (id === "ytd") return new Date(n.getFullYear(), 0, 1);
    if (id === "t12") return new Date(n.getFullYear() - 1, n.getMonth(), n.getDate());
    return null; // all time
  }

  // Numerator and denominator share ONE anchor — the consultation date.
  // A consult held in Q1 that signs in Q2 counts toward Q1's rate. Using
  // different anchors for each would let the rate exceed 100%.
  const heldConsults = engagementPool
    .map(d => ({ deal: d, at: consultAnchor(d) }))
    .filter(x => x.at !== null);

  const tfStart = timeframeStart(timeframe);
  // statConsults / statClients / statRate removed with the Clients-page
  // stat cards. The Home funnel below is cohort-anchored and supersedes
  // them; leaving them here would be a second, differently-anchored answer
  // to the same question.

  // ── Home funnel: each stage by its OWN date (15 Sep 2026) ─────────────
  // Was cohort-anchored on the QPO's arrival date, so a client who asked in
  // July and signed in September counted in July for all three stages and
  // "This Month" read 0/0/0 in a month with two signings. Mike's ruling:
  // requests land at the end of one month and sign at the start of the
  // next, so a request-anchored month is meaningless. Now:
  //   received  = requests whose requestedAt falls in the window
  //   consults  = consultations whose consultAnchor falls in the window
  //   clients   = conversions whose signedAt falls in the window
  // The three are no longer subsets of one another on short windows, so
  // the pipeline bars scale to the largest of the three, and the two rate
  // rows are capped at 100% and suppressed when the denominator is 0.
  // Year to Date is unaffected in practice: nothing predates April.
  function receivedAnchor(d) {
    const raw = d.requestedAt || null;
    if (!raw) return null;
    const t = /^\d+$/.test(String(raw)) ? new Date(parseInt(raw, 10)) : new Date(raw);
    return isNaN(t.getTime()) ? null : t;
  }
  function signedAnchor(d) {
    if (d.status !== 'converted') return null;
    const raw = d.signedAt || d.consultDate || d.discoveryHeldAt || null;
    if (!raw) return null;
    const t = /^\d+$/.test(String(raw)) ? new Date(parseInt(raw, 10)) : new Date(raw);
    return isNaN(t.getTime()) ? null : t;
  }
  const inWindow = at => at !== null && (!tfStart || at >= tfStart);
  const wrap = (anchor) => engagementPool.map(d => ({ deal: d, at: anchor(d) })).filter(x => inWindow(x.at));
  const cohort   = wrap(receivedAnchor);   // requests in the window
  const heldSet  = wrap(consultAnchor);    // consultations held in the window
  const wonSet   = wrap(signedAnchor);     // contracts signed in the window

  const funnelReceived = cohort.length;
  const funnelConsults = heldSet.length;
  const funnelClients  = wonSet.length;

  // ── What the funnel was worth ────────────────────────────────────────
  // Fees come from the CONTRACT, frozen at issue — not a live recompute.
  const wonInCohort = wonSet;
  const funnelFees = wonInCohort.reduce((sum, x) => sum + (Number(x.deal.feeTotal) || 0), 0);

  // Model cost, not a bill. The beta panel is free; $399 per landed consult
  // is what the model charges, so this answers "what would this have cost,
  // against what it earned" — which is the number that means something to an
  // architect deciding whether to join.
  const CONSULT_PRICE = 399;
  const funnelSpend = funnelConsults * CONSULT_PRICE;
  // The Return multiple was replaced by the Business Health Score, which
  // expresses the same relationship on a 0-100 scale an architect can read
  // without knowing what a multiple means.

  // ── Health score inputs ──────────────────────────────────────────────
  // Construction value represented by the cohort's QPOs.
  const funnelBuild = cohort.reduce((sum, x) =>
    sum + (Number(x.deal.totalCost) || Number(x.deal.lowEndCost) || 0), 0);

  // The same measure narrowed to the consultations that actually happened.
  //
  // Deliberately a SUBSET of funnelBuild and computed from the same cohort
  // with the same fallback, so the two figures are directly comparable: the
  // Requested card shows what walked in the door, this shows what made it to
  // a conversation. Anything else — a different anchor, a different cost
  // field — and the second number could exceed the first, which would be
  // nonsense on its face.
  //
  // Filtered on consultAnchor, exactly as funnelConsults is, so the dollar
  // figure and the count on this card always describe the same deals.
  const funnelBuildHeld = heldSet.reduce((sum, x) =>
    sum + (Number(x.deal.totalCost) || Number(x.deal.lowEndCost) || 0), 0);

  // Narrowed once more, to the clients who actually signed. Same cohort,
  // same fallback, same shape as the two above — so the three figures nest:
  // everything that arrived, what reached a conversation, what became work.
  // Reading down the left edge of the three cards is the funnel in dollars.
  const funnelBuildWon = wonSet.reduce((sum, x) =>
    sum + (Number(x.deal.totalCost) || Number(x.deal.lowEndCost) || 0), 0);

  // CONSULT_PRICE / funnelSpend are declared above with the Return metric.
  // What the model charges, not what has been billed — the beta panel is
  // free, so this is counterfactual until monetisation starts.
  const funnelCAC   = funnelClients > 0 ? funnelSpend / funnelClients : null;
  const valuePerClient = funnelClients > 0 ? funnelFees / funnelClients : null;

  // ── The front door (15 Sep 2026) ────────────────────────────────────
  // Home headlines what SCOPIFY delivered, not what the practice earned.
  // Card one is the door: construction budgets that arrived with a
  // request to meet. Card two is the filter: who Scopify kept off the
  // calendar. Practice performance (win rate, fees, CAC) stays on the
  // Completed / Converted cards — that is the HAOS hand-off.
  //
  // "Knocked this week": requests anchored in the last 7 days. No
  // last-seen timestamp needed, and it reads the same for everyone.
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const knockedWeek = engagementPool
    .map(d => ({ deal: d, at: receivedAnchor(d) }))
    .filter(x => x.at !== null && x.at >= weekAgo);
  const knockedWeekBuild = knockedWeek.reduce((sum, x) =>
    sum + (Number(x.deal.totalCost) || Number(x.deal.lowEndCost) || 0), 0);

  // ── Who didn't bother you — ALL TIME, never windowed ─────────────────
  // get-qpos's self-vetted count is all-time by construction (unmatched
  // QPOs in the area older than 30 days), so everything on this card uses
  // all-time counts too; the pills leave it alone and its kicker says so.
  //
  // "Paused" = self-vetted + homeowners who asked but never reached a
  // meeting. Not showing up is the same as not asking (ruling, 15 Sep).
  const allReceived = engagementPool.filter(d => receivedAnchor(d) !== null);
  const allHeld     = allReceived.filter(d => consultAnchor(d) !== null);
  const allWon      = engagementPool.filter(d => d.status === 'converted');
  // Declined by the architect (5 Oct 2026): still "asked to meet you",
  // but not "paused" — the homeowner didn't stop, the architect said no.
  const noShows     = allReceived.filter(d => consultAnchor(d) === null && d.status !== 'declined');
  const noShowBuild = noShows.reduce((sum, d) => sum + (Number(d.totalCost) || Number(d.lowEndCost) || 0), 0);
  // Self-vetted ONLY (6 Nov 2026). Homeowners who sent the architect their
  // QPO and never booked are out: the architect already spent time on them
  // (reviewing the outline, prepping), so they are not time spared. Before
  // this, no-shows were added in under the 15 Sep "not showing up is the
  // same as not asking" ruling, which this narrows for the spared card.
  const paused      = selfVetted == null ? null : selfVetted;
  const pausedBuild = selfVettedBuild == null ? null : selfVettedBuild;

  // Hours Scopify spared you (redefined 6 Nov 2026). ONLY the time the
  // old way burned on potential clients who never became clients: the
  // paused homeowners above. Consultations held and signed clients earn
  // nothing here. Their time was spent, and counting it credited clients
  // who signed outside Scopify with savings they never produced.
  // Per paused homeowner, the old way:
  //   0.5 h  landing a consultation on the calendar
  //   4.0 h  consultation prep and holding at least one consult
  //   2.5 h  writing and revising the proposal contract
  // Principal time at a constant rate until the billing-rate field lands
  // in My Practice.
  const RATE_PRINCIPAL = 300;
  const HOURS_PER_DEAD_END = 0.5 + 4 + 2.5;
  const hoursSaved = paused == null ? null : Math.round(paused * HOURS_PER_DEAD_END);
  const hoursSavedValue = paused == null ? null :
    Math.round(paused * HOURS_PER_DEAD_END * RATE_PRINCIPAL);

  // What the paused homeowners did not spend to learn their number: the
  // architect's own fee rate on the construction budgets of the QPOs that
  // paused in their area. The old way, that number arrives with the
  // builder's quote — after the full design fee.
  const feeRatePct = Number(session?.feeRate) > 0 ? Number(session.feeRate) : null;
  const homeownerSaved = (pausedBuild != null && feeRatePct != null)
    ? Math.round(pausedBuild * feeRatePct / 100) : null;

  const pct = (num, den) => (den > 0 ? Math.min(100, Math.round((num / den) * 100)) : null);
  const funnel = {
    timeframe,
    timeframes: TIMEFRAMES,
    onTimeframe: setTimeframe,
    received: funnelReceived,
    consults: funnelConsults,
    clients:  funnelClients,
    // For Consultations Completed, step and overall share a denominator, so there
    // is only one honest number to show. Only the final stage has two.
    consultsRate:  pct(funnelConsults, funnelReceived),
    clientsStep:   pct(funnelClients,  funnelConsults),
    clientsOverall:pct(funnelClients,  funnelReceived),
    fees: funnelFees,
    feesKnown: wonInCohort.filter(x => Number(x.deal.feeTotal) > 0).length,
    wonCount: wonInCohort.length,
    build: funnelBuild,
    buildHeld: funnelBuildHeld,
    buildWon: funnelBuildWon,
    spend: funnelSpend,
    consultPrice: CONSULT_PRICE,
    cac: funnelCAC,
    valuePerClient,
    selfVetted, selfVettedBuild, paused, hoursSaved, hoursSavedValue, homeownerSaved,
    knocked: knockedWeek.length, knockedBuild: knockedWeekBuild,
  };

  // Client roster respects the same window so the list and the tally agree.
  // Roster is no longer windowed: the timeframe control lives on Home now,
  // and a hidden window here would silently omit clients from their own page.
  const clientsAll = heldConsults
    .filter(x => x.deal.status === 'converted')
    .map(x => {
      const match = clients.find(c => String(c.id) === String(x.deal.id));
      return match || {
        id: x.deal.id,
        homeownerName: x.deal.homeownerName,
        cosignerName: x.deal.cosignerName,
        scope: x.deal.scope,
        status: 'converted',
        purchasedAt: x.deal.purchasedAt,
        consultDate: x.deal.consultDate,
        signedAt: x.deal.signedAt,
        homeownerEmail: x.deal.homeownerEmail,
        homeownerPhone: x.deal.homeownerPhone,
        hiringReasons: x.deal.hiringReasons || [],
      };
    })
    // Most recent signing first. The newest client is the one an architect is
    // looking for, and it was previously in whatever order the search
    // happened to return. A missing stamp sorts LAST rather than to the top
    // on a zero.
    .sort((a, b) => {
      const t = v => {
        if (!v) return 0;
        const s = String(v).trim();
        const d = /^\d+$/.test(s) ? new Date(parseInt(s, 10)) : new Date(s);
        return isNaN(d.getTime()) ? 0 : d.getTime();
      };
      return t(b.signedAt) - t(a.signedAt);
    });

  async function handleAction(dealId, action, data) {
    setActionLoading(dealId);
    try {
      const res = await fetch("/.netlify/functions/update-qpo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Caller scoping. update-qpo.js gates the architect-owned actions
        // (set-payment-url, set-fee-rate, update-scope) on data.email
        // matching qpo_matched_architect, and 403s without it.
        //
        // Injected here rather than at each call site: set-fee-rate has
        // been 403-ing since that gate went in precisely because its one
        // call site forgot, and the next action added would forget too.
        // Actions that ignore data.email are unaffected.
        //
        // NOT done in handleDismiss below. Its two actions — archive-qpo
        // and decline-consultation — are not email-gated, and the three
        // that ARE gated on the HOMEOWNER's address (post-comment,
        // save-signers, request-final-contract) must never be handed an
        // architect's email from this dashboard.
        body: JSON.stringify({ dealId, action, data: { ...(data || {}), email: session.email } }),
      });
      const result = await res.json();
      // Card gate: this acceptance would be the first billable event and no
      // card is on file. Open the card form; saving it retries this action.
      if (res.status === 402 && (result.needsCard || result.paymentHold)) {
        if (result.billing) setBilling(result.billing);
        setCardGate({ dealId, action, data, paymentHold: !!result.paymentHold });
        return null;
      }
      if (!res.ok) throw new Error(result.error || "Action failed");

      // One more consultation committed. Mirrors billing-plan.js so the next
      // card's label is right before the 10-minute refresh.
      if (action === "offer-consultation") {
        setBilling(b => {
          if (!b || b.plan === "internal") return b;
          const used = b.used + 1;
          return {
            ...b, used, pending: b.pending + 1,
            remaining: b.remaining === null ? null : Math.max(0, b.remaining - 1),
            needsCardToAccept: !b.cardOnFile && b.plan !== "internal",
          };
        });
      }

      setQpos(prev => prev.map(q => {
        if (q.id !== dealId) return q;
        const next = { ...q };
        // Only apply fields the backend explicitly returned
        if (result.newStatus) next.status = result.newStatus;
        if (result.newStage) next.consultationStage = result.newStage;
        if (action === "offer-consultation") next.purchasedAt = new Date().toISOString();
        if (data?.stage === 'scheduled' && data?.consultDate) next.consultDate = data.consultDate;
        if (action === 'update-scope' && data?.lineItems) {
          next.lineItems = JSON.stringify(window.QpoCost.buildLineItems(data.lineItems));
          if (result.lowEndCost != null) next.lowEndCost = result.lowEndCost;
          if (result.totalCost != null) next.totalCost = result.totalCost;
        }
        // Without this the card keeps showing the old rate until a refetch,
        // and the draft-prep modal reopens seeded from stale state — so a
        // one-off 5.5% would look like it had not saved.
        if (action === 'set-fee-rate' && result.feeRate != null) {
          next.feeRate = result.feeRate;
        }
        // Without this the editor's dirty check still compares against the
        // OLD value, so Save stays live after a successful save.
        if (action === 'set-payment-url' && result.paymentUrl) {
          next.paymentUrl = result.paymentUrl;
        }
        // Homeowner lights (3 Nov 2026). Pass archives; Pursue restarts
        // the drafting clock, so the countdown must move with it.
        if (action === 'light-decision' && data?.decision) {
          next.lightDecision = data.decision;
          if (data.decision === 'pass') next.archived = true;
          if (result.stageExpiresAt) next.stageExpiresAt = String(result.stageExpiresAt);
        }
        return next;
      }));
      return result;
    } catch (err) {
      console.error("Action error:", err);
      alert("Something went wrong: " + err.message);
      return null;
    } finally {
      setActionLoading(null);
    }
  }

  // Trash / restore removed 5 Oct 2026. Trashing a deal also took it out
  // of the Overview numbers, so an architect could improve their own
  // conversion rate by trashing their losses. The Archive is now a
  // read-only record. Taking a test or junk deal out of the numbers is a
  // Scopify action: set qpo_trashed_by_architect in HubSpot.

  async function handleDismiss(dealId, action, data) {
    setActionLoading(dealId);
    try {
      const res = await fetch("/.netlify/functions/update-qpo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dealId, action, data }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Action failed");

      setQpos(prev => prev.filter(q => q.id !== dealId));
    } catch (err) {
      console.error("Dismiss error:", err);
      alert("Something went wrong: " + err.message);
    } finally {
      setActionLoading(null);
    }
  }

  // Gate inbox if profile incomplete
  const canAccessInbox = session.profileComplete !== false;

  // Ground wash, same treatment as the calculator: two large soft blobs,
  // blush and pale sage, repositioned on every load and held FIXED so the
  // page reads as paper rather than as something moving under the content.
  // Each blob is confined to its own diagonal half so they cannot stack and
  // leave one corner flat. Runs once per mount — a re-randomise on every
  // render would make the background twitch on every keystroke.
  useEffect(() => {
    const r = (lo, hi) => lo + Math.random() * (hi - lo);
    const flip = Math.random() < 0.5;
    const a = { x: r(-10, 38), y: r(-8, 34) };
    const b = { x: r(62, 108), y: r(58, 104) };
    if (flip) { a.x = r(62, 108); b.x = r(-10, 38); }
    const st = document.documentElement.style;
    st.setProperty('--b1x', a.x.toFixed(1) + '%');
    st.setProperty('--b1y', a.y.toFixed(1) + '%');
    st.setProperty('--b1r', r(55, 76).toFixed(0) + '%');
    st.setProperty('--b2x', b.x.toFixed(1) + '%');
    st.setProperty('--b2y', b.y.toFixed(1) + '%');
    st.setProperty('--b2r', r(60, 80).toFixed(0) + '%');
    // Two more, on the opposite diagonal from their partner so the four
    // cannot pile into one corner and leave the other three flat.
    const c = { x: r(58, 104), y: r(-8, 30) };
    const d = { x: r(-12, 34), y: r(62, 108) };
    if (flip) { const t = c.x; c.x = d.x; d.x = t; }
    st.setProperty('--b3x', c.x.toFixed(1) + '%');
    st.setProperty('--b3y', c.y.toFixed(1) + '%');
    st.setProperty('--b3r', r(50, 68).toFixed(0) + '%');
    st.setProperty('--b4x', d.x.toFixed(1) + '%');
    st.setProperty('--b4y', d.y.toFixed(1) + '%');
    st.setProperty('--b4r', r(54, 72).toFixed(0) + '%');
  }, []);

  // 600px matches the breakpoint already in the stylesheet. Tracked in JS
  // rather than CSS because the two layouts are structurally different —
  // one is a tab row with panels below, the other interleaves panels
  // between stacked pills — and that cannot be done by hiding elements.
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' && window.innerWidth <= 600
  );
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 600);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // On mobile a second tap on the open pill retracts it. Home is always
  // rendered above the stack, so there is never a state with nothing on
  // screen — retracting returns you to the welcome mat, not to a blank.
  const openIdx = NAV_ITEMS.findIndex(i => i.id === tab);
  const pillsBefore = isMobile ? NAV_ITEMS.filter((i, n) => i.id !== 'home' && n <= openIdx) : [];
  const pillsAfter  = isMobile ? NAV_ITEMS.filter((i, n) => i.id !== 'home' && n >  openIdx) : [];
  const renderPill = (item) => (
    <NavPill key={item.id} item={item}
      open={tab === item.id}
      locked={item.id === 'inbox' && !canAccessInbox}
      badge={tabBadge(item.id)}
      onToggle={() => setTab(tab === item.id ? 'home' : item.id)} />
  );

  return (
    // Transparent, not S.cream — the wash layer below has to show through.
    // html/body carry --ground, so the warm off-white is still underneath.
    <div style={{ fontFamily: "'Open Sans',sans-serif", background: "transparent", minHeight: "100vh", position: "relative" }}>

      {/* Ground wash as a REAL element, not body::before.
          The calculator can use a pseudo-element because it owns its own
          shell. The OS shell (os.scopifyapp.com/index.html) is a file this
          component knows nothing about — if it paints a background on body
          or on #root, a z-index:-1 pseudo-element renders underneath it and
          the whole effect silently disappears. Which is what happened.
          A fixed div at z-index 0 inside our own tree, with everything else
          lifted to z-index 1, cannot be covered by anything upstream. */}
      <div aria-hidden="true" style={{
        position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none",
        backgroundImage:
          "radial-gradient(var(--b1r) var(--b1r) at var(--b1x) var(--b1y), var(--wash-sage), transparent 74%)," +
          "radial-gradient(var(--b2r) var(--b2r) at var(--b2x) var(--b2y), var(--wash-brass), transparent 74%)," +
          "radial-gradient(var(--b3r) var(--b3r) at var(--b3x) var(--b3y), var(--wash-teal), transparent 74%)," +
          "radial-gradient(var(--b4r) var(--b4r) at var(--b4x) var(--b4y), var(--wash-blush), transparent 74%)",
      }} />
      <div style={{ position: "relative", zIndex: 1 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;500;600;700&family=Roboto+Mono:wght@400;500;600&display=swap');*{box-sizing:border-box;margin:0;padding:0}:root{--ground:#F7F6F1;--wash-blush:rgba(226,186,176,.32);--wash-sage:rgba(176,208,188,.34);--b1x:12%;--b1y:6%;--b1r:66%;--b2x:86%;--b2y:78%;--b2r:72%}html,body{background:var(--ground)}::-webkit-scrollbar{width:6px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:#D8D4CC;border-radius:3px}@media (max-width: 600px) {.scopify-header-nav{overflow-x:auto !important;-webkit-overflow-scrolling:touch;scrollbar-width:none;}.scopify-header-nav::-webkit-scrollbar{display:none;}}
        /* ── Sheer glass, Option B ──────────────────────────────────────
           The 15% gray failed for one reason: the surface landed at the same
           VALUE as the ground, so there was no seam to see. Glass needs the
           card and the page to differ in luminance. Here the card sits ABOVE
           the ground — near-white over a deepened cream — which is the
           sign-in relationship inverted.

           Sheer on purpose. Heavy blur plus high saturate is what smears an
           orb into a colour wash; a low blur shows it as a recognisable blob
           and reads as a stain. */
        /* ── Ground wash ────────────────────────────────────────────────
           These four were referenced by the wash element but never DECLARED
           — not here, not in the OS index.html. An undefined var in a
           gradient's colour slot invalidates the whole gradient, so the wash
           painted nothing at all. Declaring them here, next to the glass they
           exist to serve, is what keeps that from silently recurring.

           Mid-tone but faint. The cards are sheer now, so the wash is what
           they refract; pale blobs under sheer glass just make a dirty white.
           Fallbacks on the positions too, so the layer renders on first paint
           rather than waiting for the randomiser. */
        /* The glass cards are near-white, so the ground must sit BELOW them
           in value or there is no seam — that was exactly the 15%-gray
           failure. #EAE6DD is the cream, deepened. */
        html,body{background:#EAE6DD}
        :root{
          --wash-sage:rgba(74,132,96,0.26);
          --wash-brass:rgba(190,152,92,0.22);
          --wash-teal:rgba(78,128,124,0.20);
          --wash-blush:rgba(176,124,104,0.17);
          --b1x:12%;--b1y:8%;--b1r:64%;
          --b2x:86%;--b2y:72%;--b2r:70%;
          --b3x:78%;--b3y:18%;--b3r:58%;
          --b4x:18%;--b4y:88%;--b4r:62%;
        }

        .sc-glass-card,.sc-glass-row{
          position:relative;border:none;
          background:linear-gradient(178deg,
            rgba(255,255,255,0.62) 0%,
            rgba(255,255,255,0.44) 58%,
            rgba(255,255,255,0.54) 100%);
          -webkit-backdrop-filter:blur(26px) saturate(180%);
          backdrop-filter:blur(26px) saturate(180%);
          box-shadow:0 4px 18px rgba(40,52,44,0.14),0 1px 2px rgba(40,52,44,0.08),
                     inset 0 1px 0 rgba(255,255,255,1),
                     inset 0 -1px 0 rgba(255,255,255,0.55);
          transition:box-shadow .22s ease,transform .22s ease,background .22s ease;
        }
        .sc-glass-row{transition-duration:.18s}

        /* Rim runs white into bright brass: white catches light on the top
           curve, brass closes the shape at the bottom, so the seam reads all
           the way round rather than only where the highlight falls. It
           reaches brass by 46% — on a 1px rim there is no room for a slow
           fade, it would just be a white line with a warm bottom edge. */
        .sc-glass-card::before,.sc-glass-row::before{
          content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;
          background:linear-gradient(178deg,#FFFFFF 0%,#F6E7C4 46%,#DCC08A 78%,#C9A868 100%);
          -webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
                  mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
          -webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none;
          z-index:0;transition:padding .28s ease;
        }
        .sc-glass-card > *,.sc-glass-row > *{position:relative;z-index:1}

        /* Focus is the SAME rim, thicker. Nothing new appears and nothing
           moves — the edge already there gains weight. The old version drew a
           second ring outside the card, so arriving from Home made the card
           appear to grow. */
        .sc-focus::before{padding:3px}

        /* Hover guarded to real pointers: touch latches :hover after a tap
           and the surface stays lit until something else is tapped. */
        @media (hover:hover) and (pointer:fine){
          /* Rows LIFT — the whole row is a click target, so movement is honest. */
          .sc-glass-row:hover{
            transform:translateY(-1px);
            box-shadow:0 8px 26px rgba(40,52,44,0.20),0 1px 2px rgba(40,52,44,0.10),
                       inset 0 1px 0 rgba(255,255,255,1),
                       inset 0 -1px 0 rgba(255,255,255,0.6);
          }
          .sc-glass-row:active{transform:translateY(0);box-shadow:0 2px 8px rgba(40,52,44,0.12)}

          /* Cards BLOOM but do not move. A card is not a button — it holds a
             dropdown, a link, an input and three pills. Lifting it promises a
             click that isn't there and shifts the target you are aiming at. */
          .sc-glass-card:hover{
            box-shadow:0 8px 26px rgba(40,52,44,0.20),0 1px 2px rgba(40,52,44,0.10),
                       inset 0 1px 0 rgba(255,255,255,1),
                       inset 0 -1px 0 rgba(255,255,255,0.6);
          }
        }

        /* ══ WHERE THINGS STAND ════════════════════════════════════════
           Every surface here is the Homeowner's-move treatment: cream
           liquid glass with a thin brass rim. One material for the whole
           screen. */

        /* Same face, size and weight as "Welcome back, Michael." — these
           are section titles in the page's own voice, not eyebrow labels. */
        /* Page title: sized so one line runs the width of the cards; the
           forest liquid-glass gradient as text, sage highlight to deep. */
        .sc-pagetitle{font-family:'Open Sans',sans-serif;font-weight:800;line-height:1.08;letter-spacing:-.02em;
          font-size:clamp(22px,3.6vw,34px);margin:0 0 6px;text-wrap:balance;
          background:linear-gradient(160deg,#5A8C69 0%,#2C5A40 45%,#1B3B2C 80%,#15301F 100%);
          -webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
        .sc-kpihd{font-size:19px;font-weight:700;letter-spacing:-.01em;
          color:#1A1A1A;margin:26px 0 10px 0}
        /* REMOVED a rule that gave 6px of top margin to the first child of
           any div following a heading. It was meant to tighten the first
           eyebrow under a section title, but it also matched the first
           timeframe pill and pushed that one pill down on its own.
           Positional selectors like that will always find a victim. */

        .sc-pane{position:relative;border:none;border-radius:10px;
          background:linear-gradient(178deg,rgba(255,255,255,.62) 0%,
            rgba(255,255,255,.44) 58%,rgba(255,255,255,.54) 100%);
          -webkit-backdrop-filter:blur(26px) saturate(180%);backdrop-filter:blur(26px) saturate(180%);
          box-shadow:0 4px 18px rgba(40,52,44,.14),0 1px 2px rgba(40,52,44,.08),
            inset 0 1px 0 rgba(255,255,255,1),inset 0 -1px 0 rgba(255,255,255,.55)}
        /* A border cannot carry a gradient, so the rim is a masked ring. */
        .sc-pane::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;
          background:linear-gradient(178deg,#FFFFFF 0%,#F6E7C4 46%,#DCC08A 78%,#C9A868 100%);
          -webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
                  mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
          -webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none;z-index:0}
        .sc-pane > *{position:relative;z-index:1}

        /* Timeframe pills. Both states carry a brass rim so the row reads as
           one control; the selected one fills dark green and the rest stay
           cream glass with brass lettering. The rim is a masked ring for the
           same reason as everywhere else — a border cannot hold a gradient. */
        /* Fixed height so all three pills match regardless of state. Padding
           plus line-height left them a pixel or two apart, and the masked rim
           pseudo-element sits on the box edge where any difference shows. */
        .sc-tf{position:relative;height:30px;padding:0 12px;border-radius:5px;cursor:pointer;
          box-sizing:border-box;flex:0 0 auto;align-self:center;vertical-align:middle;
          display:inline-flex;align-items:center;justify-content:center;
          font-size:11px;font-weight:600;line-height:1;white-space:nowrap;
          font-family:'Open Sans',sans-serif;
          background:linear-gradient(178deg,rgba(255,255,255,.62) 0%,
            rgba(255,255,255,.44) 58%,rgba(255,255,255,.54) 100%);
          -webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%);
          color:#7A5C2E;
          /* Shadow GEOMETRY is identical in both states — only the colour
             changes. The selected pill previously used 0 2px 6px against the
             others' 0 1px 3px, which pushed its visual bottom edge lower and
             read as misalignment even though both boxes are exactly 30px. */
          box-shadow:0 1px 3px rgba(40,52,44,.14),inset 0 1px 0 rgba(255,255,255,.9)}
        .sc-tf::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;
          background:linear-gradient(178deg,#FFFFFF 0%,#F6E7C4 46%,#DCC08A 78%,#C9A868 100%);
          -webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
                  mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
          -webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
        .sc-tf.on{background:linear-gradient(178deg,#2C6B45 0%,#1D4D33 100%);
          color:#F4EEDD;
          box-shadow:0 1px 3px rgba(20,44,30,.30),inset 0 1px 0 rgba(255,255,255,.22)}
        .sc-tf.on::before{background:linear-gradient(178deg,#F6E7C4 0%,#DCC08A 46%,#C9A868 78%,#8A6A34 100%)}

        /* My Practice tabs — underline, not pills (23 Sep 2026). Muted text,
           the active one in forest with a 2px rule sitting on the bar's
           hairline (margin-bottom:-1px overlaps them). No wrapper, so no
           rim to read as a bevel and no widths to disagree. The resets
           (radius, shadow, outline, height) keep any inherited button
           style from boxing the tab. */
        .sc-ptabs{display:flex;gap:26px;border-bottom:1px solid #D9D3C6;margin:0 0 18px;
          overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
        .sc-ptabs::-webkit-scrollbar{display:none}
        .sc-ptab{appearance:none;-webkit-appearance:none;background:none;
          border:0;border-radius:0;box-shadow:none;outline:0;
          border-bottom:2px solid transparent;margin:0 0 -1px;padding:0 0 10px;
          height:auto;min-height:0;line-height:1.3;
          flex:0 0 auto;display:inline-flex;align-items:center;white-space:nowrap;cursor:pointer;
          font-family:'Open Sans',sans-serif;font-size:14px;font-weight:600;letter-spacing:.01em;
          color:#8A857B}
        .sc-ptab:hover{color:#2A2A2A}
        .sc-ptab.on{color:#063018;border-bottom-color:#094427}
        .sc-ptab:focus-visible{outline:2px solid #0d5c38;outline-offset:3px;border-radius:2px}
        .sc-phead{font-family:'Open Sans',sans-serif;font-size:17px;font-weight:600;
          color:#063018;text-wrap:balance}
        .sc-psub{font-family:'Open Sans',sans-serif;font-size:12.5px;color:#888;
          margin:2px 0 12px;text-wrap:balance}

        /* Brass type. Runs DARK on cream — the pale alloy used for rims is
           invisible as text on a light surface. */
        .sc-brass{background:linear-gradient(180deg,#A9834180 0%,#8A6A34 0%,#6E5327 58%,#96743A 100%);
          -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
        .sc-brass-lg{background:linear-gradient(180deg,#D9BE86 0%,#B08D57 30%,#7A5C2E 70%,#A9884C 100%);
          -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
          filter:drop-shadow(0 1px 1px rgba(60,44,16,.28))}

        /* ── Score band ────────────────────────────────────────────── */
        .sc-health{padding:15px 17px 16px;margin:0 0 26px;border-width:3px}
        .sc-health.good::before{background:linear-gradient(178deg,#8FE0AC 0%,#3E8E5F 60%,#25613C 100%)}
        .sc-health.fair::before{background:linear-gradient(178deg,#F4DC96 0%,#C9A02E 60%,#8E6F16 100%)}
        .sc-health.slow::before{background:linear-gradient(178deg,#DCD8CE 0%,#AFAFA8 60%,#7E7E77 100%)}
        .sc-score{font-family:'Open Sans','Segoe UI',system-ui,sans-serif;font-variant-numeric:tabular-nums;font-weight:700;font-size:52px;line-height:1}
        .sc-hrow{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
        .sc-door{padding:15px 17px 16px;margin:0 0 22px;border-width:3px}
        .sc-door .sc-cap b{color:#1c2420;font-weight:700}
        .sc-kicker{font-size:11px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;color:#7a6a45;margin-bottom:6px}
        .sc-delta{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;font-weight:600;color:#2b5e42}
        .sc-delta small{font-weight:400;color:rgba(52,42,18,.62)}
        .sc-up{display:inline-block;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #2E7A4C}
        .sc-highlight{margin-top:0;border-color:rgba(184,151,91,.7);color:#fff;
          padding:18px 20px 20px;
          background:radial-gradient(120% 90% at 18% 0%,rgba(90,140,105,.55),rgba(27,59,44,0) 55%),
                     linear-gradient(160deg,#2C5A40 0%,#1B3B2C 55%,#15301F 100%);
          box-shadow:0 18px 44px rgba(12,28,18,.35),inset 0 1px 0 rgba(255,255,255,.14)}
        .sc-highlight .sc-kicker{color:#C9B07A}
        .sc-highlight .sc-facts{grid-template-columns:1fr;gap:16px}
        @media (min-width:640px){ .sc-highlight .sc-facts{grid-template-columns:repeat(3,1fr);gap:20px} }
        .sc-highlight .sc-facts b{color:#fff;font-size:40px;line-height:1;background:none;-webkit-text-fill-color:#fff}
        .sc-highlight .sc-facts span{color:rgba(255,255,255,.9);font-size:13px;margin-top:4px}
        .sc-highlight .sc-facts em{color:rgba(201,176,122,.9);font-style:normal;display:inline}
        .sc-highlight .sc-facts strong{color:#fff;font-weight:700}
        .sc-highlight .sc-facts strong.sc-saved{font-size:200%;line-height:1;vertical-align:-.08em}
        .sc-highlight .sc-facts .sc-gap{display:inline-block;width:.9em}
        /* the fee sentence stands on its own line, a full line's worth of air above it */
        .sc-highlight .sc-facts .sc-savedline{display:block;margin-top:1.35em}
        .sc-highlight .sc-facts b u{text-decoration:none;font-size:.45em;font-weight:600;margin-left:8px;letter-spacing:0;color:rgba(255,255,255,.85);vertical-align:baseline}
        /* the card's own heading sits closer than the KPI headings do */
        .sc-highlight-hd{margin-bottom:5px}
        .sc-facts{display:grid;grid-template-columns:1fr;gap:12px}
        @media (min-width:640px){ .sc-facts{grid-template-columns:repeat(3,1fr)} }
        .sc-facts b{display:block;font-family:'Open Sans','Segoe UI',system-ui,sans-serif;font-variant-numeric:tabular-nums;font-weight:700;font-size:24px;letter-spacing:-.01em}
        .sc-facts span{display:block;font-size:12px;line-height:1.35;color:rgba(52,42,18,.78);margin-top:2px}
        .sc-facts em{display:block;font-style:normal;font-size:11px;line-height:1.35;color:#8a7a55;margin-top:3px}
        .sc-cap{font-size:13.5px;line-height:1.35;color:rgba(52,42,18,.78);flex:1;min-width:170px}
        .sc-track{position:relative;height:13px;border-radius:7px;margin-top:13px;
          background:linear-gradient(90deg,#C6C4BC 0%,#A8BFAE 38%,#6DA588 68%,#2E7A4C 100%);
          box-shadow:inset 0 1px 3px rgba(40,44,32,.28)}
        .sc-knob{position:absolute;top:50%;width:23px;height:23px;border-radius:50%;
          transform:translate(-50%,-50%);
          background:radial-gradient(circle at 34% 28%,#FFFFFF,#F2E6C8 60%,#D9BE86);
          box-shadow:0 2px 5px rgba(40,44,32,.4),inset 0 1px 0 rgba(255,255,255,.95)}
        .sc-ticks{display:flex;justify-content:space-between;gap:12px;margin-top:7px;
          font-size:12px;font-weight:600;color:rgba(52,42,18,.72)}
        .sc-ticks span:last-child{text-align:right}
        .sc-ticks{position:relative}
        .sc-tick-lbl{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap;font-weight:600;color:rgba(52,42,18,.62)}
        .sc-tick{position:absolute;top:-4px;bottom:-4px;width:2px;transform:translateX(-50%);
          background:rgba(52,42,18,.55);border-radius:1px}
        .sc-tick.strong{background:rgba(46,122,76,.75)}
        .sc-pct{font-size:.5em;font-weight:600;margin-left:2px;vertical-align:baseline}
        @media(max-width:520px){.sc-tick-lbl{display:none}}

        /* ── Funnel bar ─────────────────────────────────────────────
           Replaces the pie. One track = every consultation requested;
           each shorter bar is superimposed left-aligned, so the three
           read as nested portions of one whole at a glance. */
        .sc-bars{padding:15px 17px;margin:0 0 26px}
        .sc-bwrap{position:relative;height:38px}
        /* Nested, not ringed. A spread box-shadow paints OUTSIDE the box, so
           the light bar's total came to 38+4=42px against the dark bar's 38 —
           visibly taller. And a shadow can only be a flat colour, so it could
           never match the gradient beneath it either.

           So each ring is a real element: the bar's own padding, filled with
           the gradient of the bar below. Heights nest exactly —
             b1        0..38
             b2 outer  0..38 (dark, = b1)   inner 2..36
             b3 outer  2..36 (light, = b2's inner)  inner 4..34
           Because each wrapper spans the same y range as the bar it imitates,
           the two gradients resolve identically and the seam disappears. */
        .sc-bar{position:absolute;left:0;box-sizing:border-box;border-radius:6px;
          width:0;transition:width .95s cubic-bezier(.22,.9,.3,1)}
        @media (prefers-reduced-motion:reduce){ .sc-bar{transition:none} }

        .sc-b1{top:0;height:100%;z-index:1;display:flex;align-items:center;
          justify-content:flex-end;padding-right:10px;
          background:linear-gradient(180deg,#3A7C56 0%,#1D4D33 100%);
          box-shadow:inset 0 1px 0 rgba(255,255,255,.30),0 1px 3px rgba(30,44,34,.22)}
        .sc-b2{top:0;height:100%;z-index:2;padding:2px;transition-delay:.10s;
          background:linear-gradient(180deg,#3A7C56 0%,#1D4D33 100%)}
        .sc-b3{top:2px;height:calc(100% - 4px);z-index:3;padding:2px;
          border-radius:5px;transition-delay:.20s;
          background:linear-gradient(180deg,#8FC3A4 0%,#579A74 100%)}

        .sc-fill{height:100%;border-radius:4px;display:flex;align-items:center;
          justify-content:flex-end;padding-right:10px}
        .sc-b2 .sc-fill{background:linear-gradient(180deg,#8FC3A4 0%,#579A74 100%);
          box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
        .sc-b3 .sc-fill{border-radius:3px;
          background:linear-gradient(180deg,#E8CC94 0%,#C6A466 100%);
          box-shadow:inset 0 1px 0 rgba(255,255,255,.45)}

        /* Counts sit ON their own bar, right-aligned at its end, embossed
           rather than filled: a near-transparent glyph described by a dark
           edge above and a light edge below, so the bar colour reads
           through and the number belongs to the surface it labels. */
        .sc-btick{font-family:'Open Sans','Segoe UI',system-ui,sans-serif;font-variant-numeric:tabular-nums;font-weight:700;font-size:16px;
          line-height:1;white-space:nowrap;color:rgba(255,255,255,.16);
          text-shadow:0 -1px 1px rgba(12,32,20,.60),0 1px 1px rgba(255,255,255,.45)}
        .sc-b3 .sc-btick{color:rgba(255,255,255,.20);
          text-shadow:0 -1px 1px rgba(74,56,20,.55),0 1px 1px rgba(255,255,255,.55)}

        .sc-blegend{display:flex;gap:14px;flex-wrap:wrap;margin-top:11px;
          font-size:11px;color:rgba(52,42,18,.72)}
        .sc-blegend i{width:9px;height:9px;border-radius:2px;display:inline-block;margin-right:5px}

        /* ── KPI cards ─────────────────────────────────────────────── */
        .sc-kpis{display:grid;gap:10px}
        @media (min-width:640px){ .sc-kpis{grid-auto-rows:1fr} }
        .sc-kpi{width:100%;padding:12px 14px 13px;display:flex;
          transition:transform .2s ease,box-shadow .2s ease}
        @media (hover:hover) and (pointer:fine){
          .sc-kpi:hover{transform:translateY(-2px);
            box-shadow:0 10px 26px rgba(40,52,44,.20),0 1px 2px rgba(40,52,44,.10),
              inset 0 1px 0 rgba(255,255,255,1)}
        }
        .sc-kleft{display:flex;flex-direction:column;flex:none}
        .sc-khd{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.13em;
          margin-bottom:3px;white-space:nowrap;color:rgba(52,42,18,.72)}
        .sc-kbig{font-family:'Open Sans',sans-serif;font-weight:800;
          font-size:clamp(40px,9.5vw,68px);line-height:.84;letter-spacing:-.03em;flex:none}
        .sc-kbody{display:flex;align-items:stretch;gap:12px;flex:1;width:100%}
        .sc-krows{flex:1;display:flex;flex-direction:column;justify-content:space-between;
          text-align:right;min-width:0}
        .sc-krw + .sc-krw{margin-top:8px}
        .sc-klrw{margin-top:auto;text-align:left}
        /* Same row treatment as .sc-klrw, but WITHOUT margin-top:auto — so it
           sits directly beneath the big number rather than being pushed to
           the foot of the column. Lets one card carry two left-hand figures:
           one tied to the headline count, one anchored at the bottom
           alongside the other cards' construction totals. */
        .sc-kurw{margin-top:10px;text-align:left}
        .sc-kn{font-family:'Open Sans','Segoe UI',system-ui,sans-serif;font-variant-numeric:tabular-nums;font-weight:700;font-size:19px;letter-spacing:-.01em}
        .sc-kw{font-size:10.5px;line-height:1.3;display:block;margin-top:1px;color:rgba(52,42,18,.72)}
        @media (min-width:640px){
          .sc-kpi{padding:15px 18px 16px}
          .sc-kbody{gap:20px}
          .sc-kn{font-size:24px}
          .sc-kw{font-size:11.5px}
          .sc-krw + .sc-krw{margin-top:14px}
        }

        /* ── Jolly Rancher green ────────────────────────────────────────
           These sit on an opaque white card, so a backdrop blur would have
           nothing to refract. The candy read comes from the gradient and the
           specular sweep instead: deep green body, lighter shoulders, one
           highlight across the top third. ::before is the brass rim (masked
           so the centre is a true hole), ::after is the sweep. */
        .sc-jolly{
          position:relative;overflow:hidden;
          display:flex;align-items:center;justify-content:center;text-align:center;
          padding:8px 12px;border-radius:4px;border:none;cursor:pointer;
          font-family:'Roboto Mono',monospace;font-size:11px;font-weight:600;
          color:#063018;line-height:1.3;
          background:rgba(255,255,255,0.42);
          box-shadow:0 1px 4px rgba(20,48,31,0.10),
                     inset 0 1px 0 rgba(255,255,255,0.85);
          transition:transform .16s ease,box-shadow .16s ease,filter .16s ease;
        }
        .sc-jolly::before{
          content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;
          background:linear-gradient(158deg,#EFE0BE 0%,#D2BC8E 38%,#AD9A70 64%,#E0CDA4 100%);
          -webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
                  mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
          -webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none;
        }
        .sc-jolly span{position:relative;z-index:1;}
        @media (hover:hover) and (pointer:fine){
          .sc-jolly:hover{background:rgba(255,255,255,0.66);transform:translateY(-1px);
            box-shadow:0 3px 10px rgba(20,48,31,0.16),inset 0 1px 0 rgba(255,255,255,0.95);}
        }
        .sc-jolly:active{transform:translateY(0);background:rgba(255,255,255,0.36);}


`}</style>

   {/* Sticky nav zone — brand row on top, tab row below */}
      <div style={{ position: "sticky", top: 0, zIndex: 100, background: S.greenDark }}>
        {/* Brand row */}
        <header style={{
          padding: "0 16px",
          display: "flex", alignItems: "center",
          minHeight: 52,
        }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flexShrink: 0, paddingTop: 8, paddingBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: S.white, letterSpacing: "0.02em", lineHeight: 1 }}>
              <span style={{ color: "#7CCB92" }}>Scopify</span>
              <span style={{ fontSize: 11, color: "#7CCB92", verticalAlign: "super", marginLeft: 1, marginRight: 3 }}>®</span>
              <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginLeft: 2 }}>OS</span>
            </div>
            <div style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", letterSpacing: "0.06em", marginTop: 3 }}>ARCHITECT WORKSPACE</div>
          </div>
          <div style={{ marginLeft: "auto", fontSize: 10, color: "rgba(255,255,255,0.4)", fontFamily: "'Roboto Mono',monospace", whiteSpace: "nowrap" }}>
            {dayName}, {dateStr}
          </div>
          {/* Alert sounds on/off (15 Oct 2026). Remembered per browser. */}
          <button
            onClick={alerts.toggleMute}
            title={alerts.muted ? "Alert sounds are off" : "Alert sounds are on"}
            aria-label={alerts.muted ? "Turn alert sounds on" : "Turn alert sounds off"}
            style={{
              marginLeft: 14, flexShrink: 0, cursor: "pointer",
              background: "transparent", border: "1px solid rgba(124,203,146,0.45)", borderRadius: 4,
              color: alerts.muted ? "rgba(255,255,255,0.4)" : "#7CCB92",
              fontSize: 10, fontFamily: "'Roboto Mono',monospace", padding: "3px 8px", whiteSpace: "nowrap",
            }}
          >
            {alerts.muted ? "Sound off" : "Sound on"}
          </button>

          {/* Overflow menu — Profile, Archive, Sign Out.
              These are settings and history, not places you work; they don't
              earn a permanent tab slot alongside the three live surfaces. */}
          <div style={{ position: "relative", marginLeft: 14, flexShrink: 0 }}>
            <div
              onClick={() => setMenuOpen(o => !o)}
              title={session.firm || session.name || "Account"}
              style={{
                cursor: "pointer", userSelect: "none",
                width: 32, height: 32, borderRadius: "50%",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 12, fontWeight: 700, letterSpacing: "0.03em",
                fontFamily: "'Open Sans',sans-serif",
                color: menuOpen ? S.greenDark : "#7CCB92",
                background: menuOpen ? "#7CCB92" : "rgba(124,203,146,0.14)",
                border: `1px solid ${menuOpen ? "#7CCB92" : "rgba(124,203,146,0.45)"}`,
              }}
            >
              {firmInitials(session.firm, session.name)}
            </div>

            {menuOpen && (
              <>
                {/* Click-away layer. Sits under the menu, over everything else. */}
                <div
                  onClick={() => setMenuOpen(false)}
                  style={{ position: "fixed", inset: 0, zIndex: 200 }}
                />
                <div style={{
                  position: "absolute", top: "100%", right: 0, marginTop: 6,
                  background: S.white, borderRadius: 5, zIndex: 201,
                  boxShadow: "0 4px 16px rgba(0,0,0,0.18)",
                  border: `1px solid ${S.border}`,
                  minWidth: 176, overflow: "hidden",
                }}>
                  {/* Archive left here for the primary nav on 28 Aug. What
                      remains is support: hi@ is the public address, support@
                      is the one behind a login, and this menu is only ever
                      seen by someone signed in. */}
                  <a
                    href="mailto:support@scopifyapp.com"
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: "block", padding: "10px 14px", fontSize: 12,
                      cursor: "pointer", color: S.body, textDecoration: "none",
                      background: S.white,
                      borderBottom: `1px solid ${S.borderLight}`,
                    }}
                  >
                    Contact support
                  </a>
                  <div
                    onClick={() => { setMenuOpen(false); handleLogout(); }}
                    style={{
                      padding: "10px 14px", fontSize: 12, cursor: "pointer",
                      color: S.muted, background: S.white,
                    }}
                  >
                    Sign Out
                  </div>
                  <div style={{
                    padding: "8px 14px 10px", fontSize: 10, color: S.light,
                    fontFamily: "'Roboto Mono',monospace",
                    borderTop: `1px solid ${S.borderLight}`,
                    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                  }}>
                    {session.firm && (
                      <div style={{ color: S.muted, fontWeight: 600, marginBottom: 2 }}>
                        {session.firm}
                      </div>
                    )}
                    {session.name}
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Tab row — full width, equal-flex tabs.
            Minimal treatment: one unbroken rule above the whole row, and a
            single underline beneath the selected tab. No sides, no box, no
            background wash — the active tab is carried by weight and colour.
            The top border still lives on the tabs rather than the <nav> so
            the row stays one line however the tabs reflow. */}
        {/* Desktop only. Under 600px the whole thing becomes a stack of
            full-width pills below Home's content — see MobileNav. Five tabs
            at flex:1 with a 26-character label cannot survive a 390px
            viewport, and horizontal scrolling hides tabs behind a gesture
            nobody is told about. */}
        <nav className="scopify-header-nav" style={{ display: isMobile ? "none" : "flex" }}>
          {NAV_ITEMS.map((item) => (
            <div key={item.id} onClick={() => {
              if (item.id === "inbox" && !canAccessInbox) return;
              setTab(item.id);
            }} style={(() => {
              const on = tab === item.id;
              const LINE = "#7CCB92";
              return {
                flex: 1, padding: "10px 6px",
                cursor: (item.id === "inbox" && !canAccessInbox) ? "default" : "pointer",
                fontSize: 12, fontWeight: on ? 700 : 400,
                color: on ? LINE : (item.id === "inbox" && !canAccessInbox) ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.5)",
                // The rule above the row is unbroken. Only the selected tab
                // gets an underline; the others carry a transparent one of
                // the same weight so nothing shifts by two pixels on select.
                borderTop: `2px solid ${LINE}`,
                borderBottom: on ? `2px solid ${LINE}` : "2px solid transparent",
                background: "transparent",
                letterSpacing: "0.03em",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                whiteSpace: "nowrap", textAlign: "center",
              };
            })()}>
              {item.label}
              {item.id === "inbox" && !canAccessInbox && (
                <span style={{ fontSize: 9, color: S.amber }}>🔒</span>
              )}
              {!(item.id === "inbox" && !canAccessInbox) && tabBadge(item.id) > 0 && (
                <span style={{
                  background: S.amber, color: S.white, fontSize: 9, fontWeight: 700,
                  padding: "1px 6px", borderRadius: 8, lineHeight: "14px",
                }}>{tabBadge(item.id)}</span>
              )}
            </div>
          ))}
        </nav>
      </div>

      <BillingBanner billing={billing} session={session} onReplaceCard={openAccountTab} />

      {/* Mobile: Home is not a pill. Its content sits permanently at the top
          and the four sections stack beneath it as pills — which is what
          makes the landing page a welcome mat with the next steps under it,
          rather than five closed accordions. The panels below are already
          siblings in document order, so the stack is simply split around
          them: pills up to the open one here, the rest after the footer. */}
      {isMobile && (
        <div style={{ padding: "18px 16px 2px" }}>
          <HomeView session={session} qpos={qpos} engagements={engagements}
            clients={clients} newCount={newCount} funnel={funnel}
            onGo={(t, id) => { setTab(t); if (id) setFocusDeal(String(id)); }} />
        </div>
      )}
      {isMobile && pillsBefore.map(renderPill)}

      {tab === "home" && !isMobile && (
        <div style={{ padding: "24px 28px" }}>
          <HomeView session={session} qpos={qpos} engagements={engagements}
            clients={clients} newCount={newCount} funnel={funnel}
            onGo={(t, id) => { setTab(t); if (id) setFocusDeal(String(id)); }} />
        </div>
      )}

      {/* QPO Inbox */}
      {tab === "inbox" && canAccessInbox && (
        <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 28px" }}>

          <div style={{ display: "flex", gap: 16, marginBottom: 24 }}>
            <div style={{
              flex: 1, padding: "14px 16px", borderRadius: 6,
              background: newCount > 0 ? S.accentBg : S.white,
              border: `1px solid ${newCount > 0 ? S.amber + "40" : S.border}`,
            }}>
              <div style={{ fontSize: 24, fontWeight: 700, color: newCount > 0 ? S.amber : S.muted }}>{newCount}</div>
              <div style={{ fontSize: 11, color: S.muted, fontFamily: "'Roboto Mono',monospace", marginTop: 2 }}>new requests</div>
            </div>
          </div>

          <Section subtitle={loading ? "Loading..." : undefined}>
            {loading ? (
              <div style={{ padding: "40px 20px", textAlign: "center", color: S.muted, fontSize: 12, background: S.white, borderRadius: 6, border: `1px solid ${S.border}` }}>
                Loading your QPOs...
              </div>
            ) : loadError ? (
              <div style={{ padding: "20px", textAlign: "center", color: S.urgent, fontSize: 12, background: S.urgentBg, borderRadius: 6, border: `1px solid ${S.urgent}30` }}>
                {loadError}
              </div>
            ) : qpos.filter(q => q.status === 'consultation-requested').length === 0 ? (
              <div style={{ padding: "40px 20px", textAlign: "center", color: S.muted, fontSize: 12, background: S.white, borderRadius: 6, border: `1px solid ${S.border}` }}>
                <div style={{ fontSize: 28, marginBottom: 12 }}>🏠</div>
                No consultation requests yet. When a homeowner in your service area generates a QPO and selects you, it will appear here.
              </div>
            ) : (
              qpos
                // Upper bound added: the inbox previously had none, so a
                // confirmed consultation rendered here AND in Consultations.
                // Decisions only (2 Nov 2026). Accepted requests live on
                // Consultations, booked or not.
                .filter(q => q.status === 'consultation-requested')
                .map(q => (
                  <QPOCard key={q.id} qpo={q} onAction={handleAction} onDismiss={handleDismiss} billing={billing} actionLoading={actionLoading} />
                ))
            )}
          </Section>
        </div>
      )}

      {tab === "profile" && (
        <div style={{ padding: "24px 28px" }}>
          <ProfileView profile={profile} session={session} onProfileSaved={handleProfileSaved}
            billing={billing} onCardSaved={handleCardSaved}
            jumpTo={profileJump} statementsKey={statementsKey} />
        </div>
      )}

      {cardGate && (
        <CardGateModal session={session} gate={cardGate}
          onClose={() => setCardGate(null)}
          onSaved={(label, result) => {
            const g = cardGate;
            handleCardSaved(label, result);
            setCardGate(null);
            // After a hold, retry only if the new card actually cleared the
            // statement; otherwise the retry would just 402 again.
            if (g.paymentHold && result && result.billingStatus === "on_hold") return;
            handleAction(g.dealId, g.action, g.data);
          }} />
      )}

      {tab === "payments" && (
        <div style={{ padding: "24px 28px" }}>
          <PaymentHistory payments={consultations} onAction={handleAction} onDismiss={handleDismiss} actionLoading={actionLoading} onHome={() => setTab("home")} />
        </div>
      )}

      {/* Clients — post-signature only. A deal lands here when it converts.
          The contract surface will render here once it exists; until then
          this is a roster, not a workspace. */}
      {tab === "clients" && (
        <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 28px" }}>

          {/* Performance stats and the timeframe selector moved to Home.
              Home is the general report on the workspace; this page is the
              roster. Keeping a second, differently-windowed set of numbers
              here meant two screens could disagree about the client count. */}

          <Section title="Clients" subtitle={`${clientsAll.length} signed`}>
            {contractFor && (
              <ContractOverlay p={{ id: contractFor.id }} currentStage="client-converted"
                readOnly onClose={() => setContractFor(null)}
                onSend={() => {}} sending={false} />
            )}

            {clientsAll.length === 0 ? (
              <div style={{
                padding: "28px 16px", textAlign: "center", fontSize: 12,
                color: S.muted, lineHeight: 1.7,
              }}>
                No clients yet. A consultation moves here once the homeowner signs.
              </div>
            ) : (
              clientsAll.map(c => (
                <div key={c.id} className="sc-glass-card" style={{
                  padding: "12px 16px", borderRadius: 8, marginBottom: 10,
                  display: "flex", justifyContent: "space-between",
                  alignItems: "center", gap: 12,
                }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: S.dark }}>
                      {/* Both signers. A contract executed by a couple should
                          name the couple on the roster it produced. */}
                      {c.cosignerName
                        ? `${c.homeownerName} and ${c.cosignerName}`
                        : c.homeownerName}
                    </div>
                    {/* The scope recap is gone — by the time someone is a
                        client, the contract is the authority on scope, and a
                        truncated summary beside it only invites the question
                        of which one governs.

                        Shown only when signedAt exists. Clients converted
                        before the contract flow shipped have no document to
                        open, so no pill rather than one that errors. */}
                    {c.signedAt && (
                      <button onClick={() => setContractFor(c)} style={{
                        marginTop: 6, padding: "4px 12px", borderRadius: 999,
                        border: `1px solid ${S.green}`, background: S.white,
                        color: S.green, fontSize: 11, fontWeight: 600,
                        fontFamily: "'Open Sans',sans-serif", cursor: "pointer",
                      }}>
                        View Signed Contract
                      </button>
                    )}
                    {/* Cost audits (16 Oct 2026). Design-phase cost estimates
                        issued to this client from audit-editor.html. Signed
                        clients only — the editor refuses anything else. */}
                    {c.signedAt && (
                      <a href={`/audit-editor.html?dealId=${encodeURIComponent(c.id)}`} style={{
                        display: 'inline-block', marginTop: 6, marginLeft: 8, padding: "4px 12px", borderRadius: 999,
                        border: `1px solid ${S.green}`, background: S.green,
                        color: S.white, fontSize: 11, fontWeight: 600, textDecoration: 'none',
                        fontFamily: "'Open Sans',sans-serif", cursor: "pointer",
                      }}>
                        Cost Audits
                      </a>
                    )}
                    {/* Your client's contact details, on the roster and
                        nowhere else in the app.

                        These used to be printed on the signed contract. They
                        came off it on 1 Sep 2026 — an executed agreement gets
                        forwarded to lenders and contractors, and a personal
                        cell number should not travel inside a file whose
                        whole purpose is to be circulated. So the exchange
                        happens here, behind your sign-in.

                        get-qpos.js omits both keys on any clone the homeowner
                        has not signed, so this cannot render early even by
                        mistake. Two gates, one rule.

                        mailto:/tel: rather than plain text: you will reach
                        for this on a phone as often as at a desk, and making
                        someone retype a number they were just given is a poor
                        way to start a year of working together. */}
                    {(c.homeownerEmail || c.homeownerPhone) && (
                      <div style={{
                        fontSize: 11, marginTop: 6, fontFamily: "'Roboto Mono',monospace",
                        display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'baseline',
                      }}>
                        {c.homeownerEmail && (
                          <a href={`mailto:${c.homeownerEmail}`}
                            style={{ color: S.green, textDecoration: 'none',
                              borderBottom: `1px solid ${S.border}` }}>
                            {c.homeownerEmail}
                          </a>
                        )}
                        {c.homeownerPhone && (
                          <a href={`tel:${String(c.homeownerPhone).replace(/[^0-9+]/g, '')}`}
                            style={{ color: S.green, textDecoration: 'none',
                              borderBottom: `1px solid ${S.border}` }}>
                            {c.homeownerPhone}
                          </a>
                        )}
                      </div>
                    )}
                    {Array.isArray(c.hiringReasons) && c.hiringReasons.length > 0 && (
                      <div style={{ fontSize: 10, color: S.light, marginTop: 4 }}>
                        Signed for: {c.hiringReasons.join(", ")}
                      </div>
                    )}
                  </div>
                  {/* Funnel timeline: received -> consulted -> signed.
                      Each pill shows its date below, or "—" when the stamp
                      doesn't exist yet (signed is blank until the contract
                      flow ships and starts writing qpo_signed_at). */}
                  <div style={{ display: "flex", gap: 8, flexShrink: 0, alignItems: "flex-start" }}>
                    {[
                      { label: "received", date: pillDate(c.purchasedAt), green: false },
                      { label: "consulted", date: pillDate(c.consultDate), green: false },
                      { label: "signed",    date: pillDate(c.signedAt),    green: true  },
                    ].map((pill, i) => (
                      <div key={i} style={{ textAlign: "center", minWidth: 58 }}>
                        <span style={{
                          display: "inline-block",
                          fontSize: 10, fontWeight: 600, padding: "3px 9px",
                          borderRadius: 10,
                          color: pill.green ? S.green : S.muted,
                          background: pill.green ? S.greenPale : S.offWhite,
                          border: `1px solid ${pill.green ? S.green + "30" : S.border}`,
                          fontFamily: "'Roboto Mono',monospace",
                        }}>
                          {pill.label}
                        </span>
                        <div style={{
                          fontSize: 10, color: S.light, marginTop: 5,
                          fontFamily: "'Roboto Mono',monospace",
                        }}>
                          {pill.date || "—"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </Section>
        </div>
      )}

     {tab === "archive" && (
        <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 28px" }}>
          {(() => {
            // Deals Scopify trashed in HubSpot (tests, junk) stay hidden.
            const visible = archive.filter(a => !a.trashed);

            return (
              <>
                {/* Stats moved to the Clients tab — conversion belongs next to
                    the conversions, and "Closed QPOs" was the wrong denominator
                    for a consultation rate anyway. */}

                <Section
                  title="Archive"
                  subtitle="QPOs that never converted to a consultation, and consultations that never converted to a client, grouped by what ended them."
                >
                  {visible.length === 0 ? (
                    <div style={{ padding: "40px 20px", textAlign: "center", color: S.muted, fontSize: 12, background: S.white, borderRadius: 6, border: `1px solid ${S.border}` }}>
                      <div style={{ fontSize: 28, marginBottom: 12 }}>📁</div>
                      Deals that ended without a signature will appear here, grouped by what ended them.
                    </div>
                  ) : (
                    // Grouped by what ENDED the deal. The reason was on every
                    // card, repeated a dozen times down the list; as a heading
                    // it is said once and the pattern becomes readable — five
                    // "didn't schedule" is a funnel problem, five "chose
                    // another" is a positioning one.
                    Object.entries(
                      visible.reduce((acc, a) => {
                        const k = outcomeLabel(a).label;
                        (acc[k] = acc[k] || []).push(a);
                        return acc;
                      }, {})
                    )
                    .sort((x, y) => y[1].length - x[1].length)
                    .map(([reason, rows]) => (
                      <div key={reason} style={{ marginBottom: 18 }}>
                        <div style={{
                          fontSize: 10.5, fontWeight: 600, color: S.muted,
                          textTransform: 'uppercase', letterSpacing: '.12em',
                          margin: '0 0 8px 2px',
                        }}>
                          {reason}
                          <span style={{ color: S.light, marginLeft: 8, letterSpacing: 0 }}>{rows.length}</span>
                        </div>
                        {rows.map(a => {
                          const date = new Date(a.requestedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                          const cost = a.totalCost ? '$' + Math.round(a.totalCost / 1000) + 'k' : '';
                          return (
                            <div key={a.id} id={`archive-${a.id}`} className="sc-glass-card" style={{
                              padding: "10px 14px", borderRadius: 8, marginBottom: 6,
                              display: "flex", alignItems: "center", gap: 12,
                            }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: S.dark }}>
                                  {a.homeownerName} <span style={{ color: S.muted, fontWeight: 400 }}>· {a.zip} · {cost}</span>
                                </div>
                              </div>
                              <div style={{ fontSize: 10, color: S.dark, fontFamily: "'Roboto Mono',monospace", whiteSpace: "nowrap" }}>
                                {date}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </Section>
              </>
            );
          })()}
        </div>
      )}

      {isMobile && pillsAfter.map(renderPill)}

     <div style={{
        padding: "20px 28px 24px", textAlign: "center", fontSize: 10,
        color: S.light, fontFamily: "'Roboto Mono',monospace",
        borderTop: `1px solid ${S.borderLight}`, marginTop: 40,
      }}>
        <div style={{ marginBottom: 10, fontSize: 11, color: S.muted }}>
          Signed in as <span style={{ color: S.body, fontWeight: 600 }}>{session.name}</span>
          {" · "}
          <span
            onClick={handleLogout}
            style={{ cursor: "pointer", textDecoration: "underline", color: S.body }}
          >
            Sign Out
          </span>
        </div>
        <div style={{ marginBottom: 8 }}>
          <a href={LEGAL.terms} target="_blank" rel="noopener noreferrer"
             style={{ color: S.muted, textDecoration: "underline", textUnderlineOffset: 2 }}>Architect Terms</a>
          <span style={{ padding: "0 8px", color: S.borderLight }}>·</span>
          <a href={LEGAL.privacy} target="_blank" rel="noopener noreferrer"
             style={{ color: S.muted, textDecoration: "underline", textUnderlineOffset: 2 }}>Privacy Notice</a>
        </div>
        Scopify OS — The home project journey, enlightened. — © {new Date().getFullYear()} Scopify LLC
      </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════
// LOGIN SCREEN
// ══════════════════════════════════════
function LoginScreen({ onLogin, onSwitch }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/.netlify/functions/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Login failed.");
        return;
      }

      sessionStorage.setItem("scopify-os-session", JSON.stringify(data.session));
      localStorage.setItem("scopify-os-session", JSON.stringify(data.session));
      onLogin(data.session);
    } catch (err) {
      console.error("Login error:", err);
      setError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

// ── Frosted glass over a dark-green ground ───────────────────────────
  // backdrop-filter only READS as glass when there is structure behind it
  // to refract. A flat fill blurs to itself. The gradient sets the mood;
  // the orbs give the blur an actual edge to bend, and they are FIXED so
  // the card travels over them on scroll.
  const GROUND = "radial-gradient(120% 80% at 50% 16%, #2F6845 0%, #1E4630 44%, #12291C 100%)";
  const GLASS  = "linear-gradient(160deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.07) 55%, rgba(255,255,255,0.12) 100%)";
  const glassLabel = { fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.62)", display: "block", marginBottom: 5, letterSpacing: "0.14em" };
  const glassInput = { display: "block", width: "100%", padding: "10px 12px", fontSize: 13, border: "none", borderRadius: 5, outline: "none", fontFamily: "'Open Sans',sans-serif", color: "#FFFFFF", background: "rgba(255,255,255,0.10)" };

  return (
    <div style={{ fontFamily: "'Open Sans',sans-serif", background: GROUND, minHeight: "100vh" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;500;600;700&display=swap');

        /* Aged brass. Light lip, warm body, tarnish through the lower
           third, faint return at the bottom — that top-down sequence is
           what reads as metal instead of a flat gold line. */
        .sc-login { --brass-lip:#E3CB96; --brass-body:#B08D57; --brass-tarnish:#6E5327; --brass-return:#C4A468; }

        .sc-orbs { position: fixed; inset: 0; overflow: hidden; z-index: 0; pointer-events: none; transform: translateZ(0); }
        .sc-orb { position: absolute; border-radius: 50%; }
        .sc-orb-1 { width:62vw; height:62vw; top:6vh; left:-18vw; filter: blur(46px);
          background: radial-gradient(circle at 50% 50%, rgba(6,20,13,0.86) 0%, rgba(6,20,13,0.44) 45%, rgba(6,20,13,0) 72%); }
        .sc-orb-2 { width:54vw; height:54vw; top:34vh; right:-20vw; filter: blur(52px);
          background: radial-gradient(circle at 50% 50%, rgba(10,32,21,0.80) 0%, rgba(10,32,21,0.36) 48%, rgba(10,32,21,0) 74%); }
        .sc-orb-3 { width:78vw; height:78vw; bottom:-22vh; left:12vw; filter: blur(60px);
          background: radial-gradient(circle at 50% 50%, rgba(4,16,10,0.82) 0%, rgba(4,16,10,0.38) 46%, rgba(4,16,10,0) 73%); }
        .sc-orb-4 { width:30vw; height:30vw; top:-6vh; right:6vw; filter: blur(38px);
          background: radial-gradient(circle at 50% 50%, rgba(8,26,17,0.74) 0%, rgba(8,26,17,0) 70%); }

        .sc-login-input::placeholder { color: rgba(255,255,255,0.40); }
        .sc-login-input:focus { background: rgba(255,255,255,0.16); }
        /* Edge/Chrome paint autofilled fields opaque near-white, which blows
           a hole straight through the glass. */
        .sc-login-input:-webkit-autofill,
        .sc-login-input:-webkit-autofill:hover,
        .sc-login-input:-webkit-autofill:focus {
          -webkit-text-fill-color: #FFFFFF;
          -webkit-box-shadow: 0 0 0 1000px rgba(30,70,48,0.94) inset;
          caret-color: #FFFFFF;
          transition: background-color 9999s ease-out 0s;
        }

        /* Brass rim, glass interior. The rim is painted by a masked
           pseudo-element: brass fills the box, then the content-box is
           XOR'd away so ONLY the 1.5px band survives and the centre is a
           true hole. Anything else fails — a filled wrapper or a second
           background layer both sit BEHIND a 10%-opaque interior, so the
           brass reads through and the whole pill goes solid metal.
           Solid-brass border is the fallback where mask-composite is absent. */
        .sc-pill { border: 1.5px solid #A9885A; border-radius: 7px; box-shadow: 0 1px 2px rgba(0,0,0,0.22); }
        .sc-pill:focus-within { border-color: #D8BC80; box-shadow: 0 0 0 3px rgba(176,141,87,0.20); }
        @supports ((-webkit-mask-composite: xor) or (mask-composite: exclude)) {
          .sc-pill { position: relative; border: none; padding: 1.5px; }
          .sc-pill::before {
            content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 1.5px;
            background: linear-gradient(158deg, var(--brass-lip) 0%, var(--brass-body) 34%, var(--brass-tarnish) 63%, var(--brass-return) 100%);
            -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
                    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
            -webkit-mask-composite: xor; mask-composite: exclude; pointer-events: none;
          }
          .sc-pill:focus-within::before {
            background: linear-gradient(158deg, #F0DCAE 0%, #C9A468 34%, #8A6A34 63%, #DCC188 100%);
          }
        }

        /* Wordmark: a narrow walk near the bright lip only — nowhere near
           the tarnish, so it reads as a sheen on one tint rather than a
           second metal surface competing with the pill rims. */
        .sc-wordmark {
          color: var(--brass-lip);
          background: linear-gradient(170deg, #F3E2BC 0%, #E3CB96 52%, #C9AC74 100%);
          -webkit-background-clip: text; background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        /* OS as glass: bright lip top and bottom, thin translucent belly,
           and a dark shadow left visible THROUGH the transparent fill so
           the letters have depth instead of just being dimmer white. */
        .sc-os {
          color: rgba(255,255,255,0.55);
          background: linear-gradient(178deg, rgba(255,255,255,1.00) 0%, rgba(255,255,255,0.72) 22%, rgba(255,255,255,0.52) 52%, rgba(255,255,255,0.82) 84%, rgba(255,255,255,0.98) 100%);
          -webkit-background-clip: text; background-clip: text;
          -webkit-text-fill-color: transparent;
          text-shadow: 0 1px 1px rgba(0,0,0,0.22);
        }

        /* Liquid-glass CTA. Still the brightest thing on the card so it
           holds primary weight, but it refracts the orbs behind it rather
           than sitting on top as an opaque chip. ONE specular band — a
           second one low down turns it into a plastic gel button. */
        .sc-signin {
          position: relative; overflow: hidden;
          width: 100%; padding: 13px; border-radius: 10px; border: none;
          font-size: 13px; font-weight: 700; font-family: 'Open Sans',sans-serif;
          color: #16331F;
          background: linear-gradient(178deg, rgba(255,255,255,0.86) 0%, rgba(255,255,255,0.66) 46%, rgba(255,255,255,0.74) 100%);
          -webkit-backdrop-filter: blur(14px) saturate(150%);
                  backdrop-filter: blur(14px) saturate(150%);
          box-shadow: 0 6px 18px rgba(0,0,0,0.26), inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(255,255,255,0.45);
        }
        .sc-signin::after {
          content: ""; position: absolute; left: 0; right: 0; top: 0; height: 46%;
          background: linear-gradient(180deg, rgba(255,255,255,0.55), rgba(255,255,255,0));
          pointer-events: none;
        }
        .sc-signin[disabled] { background: rgba(255,255,255,0.32); color: rgba(255,255,255,0.70); box-shadow: none; cursor: default; }
        .sc-signin[disabled]::after { display: none; }
        .sc-signin span { position: relative; z-index: 1; }

        .sc-legal a { color: rgba(255,255,255,0.58); text-decoration: none; border-bottom: 1px solid rgba(255,255,255,0.20); padding-bottom: 1px; }
        .sc-legal a:hover { color: rgba(255,255,255,0.85); border-bottom-color: rgba(255,255,255,0.45); }
      `}</style>

      <div className="sc-orbs" aria-hidden="true">
        <div className="sc-orb sc-orb-1" /><div className="sc-orb sc-orb-2" />
        <div className="sc-orb sc-orb-3" /><div className="sc-orb sc-orb-4" />
      </div>

      <div className="sc-login" style={{ position: "relative", zIndex: 1, padding: "14vh 16px 16vh", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{
          width: "100%", maxWidth: 380, padding: "40px 32px", borderRadius: 18,
          background: GLASS,
          backdropFilter: "blur(26px) saturate(165%)",
          WebkitBackdropFilter: "blur(26px) saturate(165%)",
          willChange: "backdrop-filter",
          border: "1px solid rgba(255,255,255,0.24)",
          boxShadow: "0 24px 60px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.55), inset 0 -1px 0 rgba(255,255,255,0.10)",
        }}>
          <div style={{ textAlign: "center", marginBottom: 28 }}>
            <div style={{ fontWeight: 700, fontSize: 32, marginBottom: 42, lineHeight: 1.15 }}>
              <span className="sc-wordmark">Scopify<span style={{ fontSize: 14, verticalAlign: "super" }}>®</span></span>
              <span className="sc-os" style={{ fontSize: 32, marginLeft: 10, letterSpacing: "0.01em" }}>OS</span>
            </div>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 42 }}>
              <img src="/scopify-mark.png" alt="Scopify" style={{ height: 42, width: "auto", display: "block", filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.34))" }} />
            </div>
            <div style={{ fontSize: 14, color: "rgba(255,255,255,0.55)", fontWeight: 600, letterSpacing: "0.16em" }}>ARCHITECT WORKSPACE</div>
          </div>

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 12 }}>
              <label style={glassLabel}>EMAIL</label>
              <div className="sc-pill">
                <input
                  className="sc-login-input"
                  type="email" value={email} onChange={e => { setEmail(e.target.value); setError(""); }}
                  placeholder="you@yourfirm.com"
                  style={glassInput}
                />
              </div>
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={glassLabel}>PASSWORD</label>
              <div className="sc-pill">
                <input
                  className="sc-login-input"
                  type="password" value={password} onChange={e => { setPassword(e.target.value); setError(""); }}
                  placeholder="••••••••"
                  style={glassInput}
                />
              </div>
            </div>
            {error && (
              <div style={{ fontSize: 11, color: "#FFD9D4", marginBottom: 12, padding: "8px 10px", background: "rgba(192,57,43,0.30)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 5 }}>{error}</div>
            )}
            <button type="submit" disabled={submitting} className="sc-signin">
              <span>{submitting ? "Signing in..." : "Sign In"}</span>
            </button>
          </form>

          <div style={{ marginTop: 20, textAlign: "center", fontSize: 11.5, color: "rgba(255,255,255,0.55)", lineHeight: 1.6 }}>
            New here?{" "}
            <span onClick={onSwitch} style={{ color: "#FFFFFF", cursor: "pointer", fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>Create an account</span>
          </div>
        </div>

        {/* Outside the card on purpose: the card is one task, and legal
            chrome inside it competes with the CTA. Absolute URLs — these
            documents live on the Calculator site, so a relative path would
            404 from OS, and copying them here would create two more mirror
            files to keep in step. */}
        <div className="sc-legal" style={{ marginTop: "34vh", textAlign: "center", fontSize: 11, lineHeight: 1.9, color: "rgba(255,255,255,0.38)" }}>
          <a href={LEGAL.terms}>Architect Terms</a>
          <span style={{ padding: "0 9px", color: "rgba(255,255,255,0.24)" }}>·</span>
          <a href={LEGAL.privacy}>Privacy Notice</a>
          <span style={{ display: "block", marginTop: 3 }}>© {new Date().getFullYear()} Scopify, LLC. All rights reserved.</span>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════
// SIGN UP SCREEN
// ══════════════════════════════════════
function SignUpScreen({ onLogin, onSwitch }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [firm, setFirm] = useState("");
  const [password, setPassword] = useState("");
  const [zip, setZip] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Clickwrap. The Architect Terms are a billing agreement — $99 per cycle
  // and $399 per consultation held — so an affirmative act beats a "by continuing you
  // agree" line buried under a button. Unchecked disables submit.
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/.netlify/functions/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), firm: firm.trim(), password, zip: zip.trim(), acceptedTerms, termsVersion: TERMS_VERSION }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Sign-up failed.");
        return;
      }

      sessionStorage.setItem("scopify-os-session", JSON.stringify(data.session));
      localStorage.setItem("scopify-os-session", JSON.stringify(data.session));
      onLogin(data.session);
    } catch (err) {
      console.error("Signup error:", err);
      setError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
   <div style={{ fontFamily: "'Open Sans',sans-serif", background: S.cream, minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 20px" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400;500;600;700&family=Roboto+Mono:wght@400;500;600&display=swap');`}</style>

      <div style={{ width: 380, padding: "40px 32px", background: S.white, borderRadius: 8, border: `1px solid ${S.border}`, boxShadow: "0 4px 24px rgba(0,0,0,0.06)" }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ fontWeight: 700, fontSize: 22, color: S.greenDark, marginBottom: 4 }}>
            <span style={{ color: S.green }}>Scopify</span><span style={{ fontSize: 10, color: S.green, verticalAlign: "super" }}>®</span>
            <span style={{ color: S.light, fontSize: 14, marginLeft: 6 }}>OS</span>
          </div>
          <div style={{ fontSize: 11, color: S.muted, fontFamily: "'Roboto Mono',monospace", letterSpacing: "0.04em" }}>CREATE YOUR ACCOUNT</div>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>FIRST NAME</label>
              <input value={firstName} onChange={e => { setFirstName(e.target.value); setError(""); }} placeholder="Jane" style={inputStyle} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>LAST NAME</label>
              <input value={lastName} onChange={e => { setLastName(e.target.value); setError(""); }} placeholder="Smith" style={inputStyle} />
            </div>
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>EMAIL</label>
            <input type="email" value={email} onChange={e => { setEmail(e.target.value); setError(""); }} placeholder="you@yourfirm.com" style={inputStyle} />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>FIRM NAME</label>
            <input value={firm} onChange={e => { setFirm(e.target.value); setError(""); }} placeholder="Your Architecture Firm" style={inputStyle} />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label style={labelStyle}>FIRM ZIP CODE</label>
            <input value={zip} onChange={e => { setZip(e.target.value); setError(""); }} placeholder="07001" style={inputStyle} maxLength={10} />
          </div>
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>PASSWORD</label>
            <input type="password" value={password} onChange={e => { setPassword(e.target.value); setError(""); }} placeholder={`${PASSWORD_MIN}+ characters`} style={inputStyle} />
          </div>
          <label style={{
            display: "flex", alignItems: "flex-start", gap: 9, marginBottom: 16,
            fontSize: 11.5, lineHeight: 1.55, color: S.body, cursor: "pointer",
            fontFamily: "'Open Sans',sans-serif",
          }}>
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={e => { setAcceptedTerms(e.target.checked); setError(""); }}
              style={{ marginTop: 2, width: 15, height: 15, flex: "0 0 auto", accentColor: S.green, cursor: "pointer" }}
            />
            <span>
              I agree to the{" "}
              <a href={LEGAL.terms} target="_blank" rel="noopener noreferrer"
                 onClick={e => e.stopPropagation()}
                 style={{ color: S.green, fontWeight: 600 }}>Architect Terms</a>
              {" "}and the{" "}
              <a href={LEGAL.privacy} target="_blank" rel="noopener noreferrer"
                 onClick={e => e.stopPropagation()}
                 style={{ color: S.green, fontWeight: 600 }}>Privacy Notice</a>.
              Section 8 covers your fees and billing.
            </span>
          </label>
          {error && (
            <div style={{ fontSize: 11, color: S.urgent, marginBottom: 12, padding: "8px 10px", background: S.urgentBg, borderRadius: 4 }}>{error}</div>
          )}
          <button type="submit" disabled={submitting || !firstName || !lastName || !email || !password || !acceptedTerms} style={{
            width: "100%", padding: "11px", borderRadius: 5, border: "none",
            background: (submitting || !firstName || !lastName || !email || !password || !acceptedTerms) ? S.muted : S.green,
            color: S.white, fontSize: 13, fontWeight: 700,
            cursor: (submitting || !firstName || !lastName || !email || !password || !acceptedTerms) ? "default" : "pointer",
            fontFamily: "'Open Sans',sans-serif",
          }}>
            {submitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <div style={{ marginTop: 20, textAlign: "center", fontSize: 11, color: S.muted, lineHeight: 1.6 }}>
          Already have an account?{" "}
          <span onClick={onSwitch} style={{ color: S.green, cursor: "pointer", fontWeight: 600 }}>Sign in</span>
        </div>
      </div>

      {/* Hero — billboard closer below the sign-up card */}
      <h1 style={{
        fontFamily: "'Open Sans',sans-serif",
        fontSize: "clamp(28px, 4vw, 32px)",
        fontWeight: 700,
        color: S.green,
        textAlign: "center",
        margin: "40px 0 0 0",
        lineHeight: 1.15,
        letterSpacing: "-0.01em",
        maxWidth: 380,
        textWrap: "balance",
      }}>
        Your next qualified client is here
      </h1>
    </div>
  );
}

// ══════════════════════════════════════
// AUTH WRAPPER
// ══════════════════════════════════════
function App() {
  const [session, setSession] = useState(null);
  const [showSignUp, setShowSignUp] = useState(false);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("scopify-os-session");
      if (stored) setSession(JSON.parse(stored));
    } catch {}
  }, []);

  if (!session) {
    if (showSignUp) {
      return React.createElement(SignUpScreen, { onLogin: setSession, onSwitch: () => setShowSignUp(false) });
    }
    return React.createElement(LoginScreen, { onLogin: setSession, onSwitch: () => setShowSignUp(true) });
  }

  return React.createElement(ScopifyOS, { session });
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(React.createElement(App));