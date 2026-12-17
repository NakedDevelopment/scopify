// ══════════════════════════════════════════════════════════════
// NOTIFICATION-HELPERS.JS — Shared chrome for Scopify emails
// ══════════════════════════════════════════════════════════════
// MIRRORED FILE: physical copies live in BOTH repos
// (Calculator Backend + Scopify OS). Edit both when changing.
//
// Holds the brand shell, button styles, info boxes, URL helpers,
// date formatters, and the transport factory. send-notification.js
// consumes these — templates carry copy + structure, not boilerplate.

// ── Brand constants ────────────────────────────────────────
const BCC_ADDRESS = 'hi@scopifyapp.com';
const HOMEOWNER_QPO_BASE = 'https://app.scopifyapp.com/qpo.html';
const ARCHITECT_OS_URL = 'https://os.scopifyapp.com';
const NEW_QPO_URL = 'https://app.scopifyapp.com';

const COLORS = {
  brandDark:   '#1A3D28',
  brandMid:    '#2B5B3C',
  brandLight:  '#7CCB92',
  accentBg:    '#E8F5EC',
  textDark:    '#333',
  textMuted:   '#666',
  textLight:   '#999',
  border:      '#e8e8e8',
  bgPale:      '#fafafa',
  white:       '#ffffff',
};

// ── URL helpers ────────────────────────────────────────────
function homeownerQpoUrl(dealId, email) {
  const { homeownerPath } = require('../../../../access-links.cjs');
  const path = homeownerPath('qpo', { dealId, email: email || '' });
  return `https://app.scopifyapp.com${path}`;
}

function architectDashboardUrl(dealId, email) {
  const { architectPath } = require('../../../../access-links.cjs');
  return `${ARCHITECT_OS_URL}${architectPath('inbox', { dealId: dealId || '*', email: email || '' })}`;
}

// ── Date formatting ────────────────────────────────────────
// Format an ISO timestamp as "Wednesday, May 27 at 7am" (or "...at 3:10pm").
// Always rendered in Eastern Time — beta architects are US-Northeast-centric.
// Revisit if customer base broadens beyond a single timezone.
function formatExpiry(iso, timeZone) {
  if (!iso) return '';

  // HubSpot datetime properties come back as ISO on read, but the same
  // property is written as epoch-ms by update-qpo.js. Accept both —
  // new Date('1755100000000') is an Invalid Date, and a deadline that
  // silently renders blank is worse than no deadline at all.
  const raw = String(iso).trim();
  const d = /^\d+$/.test(raw) ? new Date(parseInt(raw, 10)) : new Date(raw);
  if (isNaN(d.getTime())) return '';

  // The zone is now LABELLED, and callers may pass the recipient's own.
  // Previously this hardcoded Eastern and printed no label, so an architect
  // or homeowner outside ET read "Wednesday at 5pm" as their own time and
  // lost hours off a window they were being timed on. Eastern remains the
  // default so every existing caller keeps its current meaning — it just
  // says so now.
  const parts = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
    timeZone: timeZone || 'America/New_York',
  }).formatToParts(d);

  const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
  const weekday = get('weekday');
  const month = get('month');
  const day = get('day');
  const hour = get('hour');
  const minute = get('minute');
  const dayPeriod = get('dayPeriod').toLowerCase();
  const time = minute === '00' ? `${hour}${dayPeriod}` : `${hour}:${minute}${dayPeriod}`;

  const zone = get('timeZoneName');
  return `${weekday}, ${month} ${day} at ${time}${zone ? ' ' + zone : ''}`;
}

// Format a stored 24h "HH:MM" string as "4pm" / "4:30pm". Use for
// qpo_consult_time and any other raw time value — no template should
// ever interpolate a time without going through this or formatExpiry.
function formatTime12(hhmm) {
  if (!hhmm) return '';
  const [h, m] = String(hhmm).split(':').map(Number);
  if (!Number.isFinite(h)) return '';
  const period = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, '0')}${period}` : `${hour}${period}`;
}

// Format an ISO timestamp as "Friday, May 22" in the RECIPIENT's zone.
//
// The zone matters even on a date-only render: 8pm Pacific is the following
// day in Eastern, so a hardcoded zone can print tomorrow's date for tonight's
// deadline. Accepts epoch-ms as well as ISO for the same reason formatExpiry
// does — HubSpot reads back ISO but update-qpo.js writes epoch-ms.
//
// Eastern remains the fallback so a caller that forgets degrades to the old
// behaviour rather than to the server's zone, which on Netlify is UTC.
function formatDate(iso, timeZone) {
  if (!iso) return '';
  const raw = String(iso).trim();
  const d = /^\d+$/.test(raw) ? new Date(parseInt(raw, 10)) : new Date(raw);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: timeZone || 'America/New_York',
  }).format(d);
}

// ── Chrome ─────────────────────────────────────────────────
function wrapHtml(content) {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: ${COLORS.textDark}; line-height: 1.6;">
      <div style="background: ${COLORS.brandDark}; padding: 20px 24px; border-radius: 8px 8px 0 0;">
        <span style="font-size: 18px; font-weight: 700; color: ${COLORS.brandLight};">Scopify</span><span style="font-size: 9px; color: ${COLORS.brandLight}; vertical-align: super;">®</span>
      </div>
      <div style="background: ${COLORS.white}; padding: 28px 24px; border: 1px solid ${COLORS.border}; border-top: none;">
        ${content}
      </div>
      <div style="padding: 16px 24px; font-size: 11px; color: ${COLORS.textLight}; text-align: center; border: 1px solid ${COLORS.border}; border-top: none; border-radius: 0 0 8px 8px; background: ${COLORS.bgPale};">
        © 2026 Scopify, LLC — <a href="mailto:${BCC_ADDRESS}" style="color: ${COLORS.brandMid}; text-decoration: none;">${BCC_ADDRESS}</a>
      </div>
    </div>`;
}

// ── Buttons ────────────────────────────────────────────────
// Primary CTA: filled, brand-mid background.
function primaryButton(url, label) {
  return `
    <div style="text-align: center; margin: 24px 0;">
      <a href="${url}" style="display: inline-block; padding: 12px 28px; background: ${COLORS.brandMid}; color: ${COLORS.white}; font-size: 14px; font-weight: 700; text-decoration: none; border-radius: 6px;">${label}</a>
    </div>`;
}

// Secondary CTA: outlined, brand-mid border.
function secondaryButton(url, label) {
  return `
    <div style="text-align: center; margin: 16px 0;">
      <a href="${url}" style="display: inline-block; padding: 11px 26px; background: ${COLORS.white}; color: ${COLORS.brandMid}; font-size: 14px; font-weight: 600; text-decoration: none; border: 1.5px solid ${COLORS.brandMid}; border-radius: 6px;">${label}</a>
    </div>`;
}

// Two CTAs side by side. Each entry: { url, label, style: 'primary' | 'secondary' }.
// Use for YES/NO occurrence prompts, Send Contract / Terminate Sale at OVERDUE, etc.
function buttonRow(buttons) {
  const renderOne = (b) => {
    const isPrimary = b.style !== 'secondary';
    const bg = isPrimary ? COLORS.brandMid : COLORS.white;
    const fg = isPrimary ? COLORS.white : COLORS.brandMid;
    const weight = isPrimary ? 700 : 600;
    const border = isPrimary ? 'none' : `1.5px solid ${COLORS.brandMid}`;
    return `<a href="${b.url}" style="display: inline-block; padding: 12px 24px; margin: 0 6px; background: ${bg}; color: ${fg}; font-size: 14px; font-weight: ${weight}; text-decoration: none; border: ${border}; border-radius: 6px;">${b.label}</a>`;
  };
  return `
    <div style="text-align: center; margin: 24px 0;">
      ${buttons.map(renderOne).join('')}
    </div>`;
}

// ── Calendar links ─────────────────────────────────────────
// One-click "add to calendar" for booked consultations. Pure URLs —
// no .ics file, no attachment, nothing new to host. Times are pushed
// as UTC (…Z) so the receiving calendar renders them in whatever zone
// that calendar is set to, which stays correct even if architect and
// homeowner zones ever diverge.
const CONSULT_MINUTES = 60;

// 2026-08-21T14:30:00-04:00 → 20260821T183000Z
function toCalStamp(value) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

// endAt is optional. A consultation is a fixed 60 minutes, so a missing
// end is derived rather than treated as an error — older callsites that
// only carry startAt still produce a correct event.
function calendarWindow(startAt, endAt) {
  const start = new Date(startAt);
  if (isNaN(start.getTime())) return null;
  const parsedEnd = endAt ? new Date(endAt) : null;
  const end = parsedEnd && !isNaN(parsedEnd.getTime())
    ? parsedEnd
    : new Date(start.getTime() + CONSULT_MINUTES * 60000);
  return { start, end };
}

function googleCalendarUrl({ startAt, endAt, title, details, location }) {
  const w = calendarWindow(startAt, endAt);
  if (!w) return '';
  // Built by hand rather than with URLSearchParams: the slash between
  // the two stamps in `dates` must stay a literal slash, and
  // URLSearchParams would percent-encode it.
  const q = [
    'action=TEMPLATE',
    `dates=${toCalStamp(w.start)}/${toCalStamp(w.end)}`,
    `text=${encodeURIComponent(title || 'Scopify Consultation')}`,
    `details=${encodeURIComponent(details || '')}`,
    `location=${encodeURIComponent(location || '')}`,
  ].join('&');
  return `https://calendar.google.com/calendar/render?${q}`;
}

function outlookCalendarUrl({ startAt, endAt, title, details, location }) {
  const w = calendarWindow(startAt, endAt);
  if (!w) return '';
  const q = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: title || 'Scopify Consultation',
    startdt: w.start.toISOString(),
    enddt: w.end.toISOString(),
    body: details || '',
    location: location || '',
  });
  return `https://outlook.office.com/calendar/0/deeplink/compose?${q.toString()}`;
}

// ── Untrusted text ─────────────────────────────────────────
// Comment bodies are free text a homeowner or architect typed into a
// textarea. Until quoteBlock they never reached HTML, so nothing here
// was ever escaped. Anything user-authored MUST pass through this
// before it is interpolated into an email.
function escapeHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Quoted comment ─────────────────────────────────────────
// A verbatim comment, attributed, for the notification that tells the
// other side it exists. Transcribed rather than teased because the
// recipient's next move depends on WHAT was said, not that something
// was: a typo and a scope change should not look identical in an inbox.
//
// Long comments are cut rather than dropped — the point is enough to
// judge urgency, and the CTA carries the rest. Escaped first, then
// newlines become <br> so the break survives escaping.
const QUOTE_MAX_CHARS = 700;
function quoteBlock(body, authorName) {
  const raw = String(body == null ? '' : body).trim();
  if (!raw) return '';
  const cut = raw.length > QUOTE_MAX_CHARS;
  const shown = cut ? raw.slice(0, QUOTE_MAX_CHARS).trimEnd() + '\u2026' : raw;
  const html = escapeHtml(shown).replace(/\r?\n/g, '<br>');
  return `
    <div style="border-left: 3px solid ${COLORS.brandMid}; background: ${COLORS.bgPale}; border-radius: 0 6px 6px 0; padding: 14px 18px; margin: 16px 0;">
      ${authorName ? `<div style="font-size: 12px; font-weight: 700; color: ${COLORS.brandDark}; margin-bottom: 6px;">${escapeHtml(authorName)}</div>` : ''}
      <div style="font-size: 14px; color: ${COLORS.textDark}; line-height: 1.55;">${html}</div>
      ${cut ? `<div style="font-size: 12px; color: ${COLORS.textMuted}; margin-top: 8px;">Trimmed here \u2014 the full comment is on the thread.</div>` : ''}
    </div>`;
}

// ── Callout box ────────────────────────────────────────────
function infoBox(content) {
  return `
    <div style="background: ${COLORS.accentBg}; border-radius: 6px; padding: 14px 18px; margin: 16px 0;">
      ${content}
    </div>`;
}

module.exports = {
  BCC_ADDRESS,
  HOMEOWNER_QPO_BASE,
  ARCHITECT_OS_URL,
  NEW_QPO_URL,
  COLORS,
  homeownerQpoUrl,
  architectDashboardUrl,
  formatExpiry,
  formatDate,
  formatTime12,
  wrapHtml,
  primaryButton,
  secondaryButton,
  buttonRow,
  infoBox,
  escapeHtml,
  quoteBlock,
  googleCalendarUrl,
  outlookCalendarUrl,
};
