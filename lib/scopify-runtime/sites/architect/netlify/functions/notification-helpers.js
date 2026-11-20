// ══════════════════════════════════════════════════════════════
// NOTIFICATION-HELPERS.JS — Shared chrome for Scopify emails
// ══════════════════════════════════════════════════════════════
// MIRRORED FILE: physical copies live in BOTH repos
// (Calculator Backend + Scopify OS). Edit both when changing.
//
// Holds the brand shell, button styles, info boxes, URL helpers,
// date formatters, and the transport factory. send-notification.js
// consumes these — templates carry copy + structure, not boilerplate.

const nodemailer = require('nodemailer');

// ── Brand constants ────────────────────────────────────────
const BCC_ADDRESS = 'hi@scopifyapp.com';
const HOMEOWNER_QPO_BASE = 'https://app.scopifyapp.com/qpo.html';
const ARCHITECT_OS_URL = 'https://os.scopifyapp.com';
const NEW_QPO_URL = 'https://app.scopifyapp.com';

const COLORS = {
  brandDark: '#094427',
  brandMid: '#129788',
  brandLight: '#effafc',
  accentBg: '#effafc',
  textDark: '#23292e',
  textMuted: '#687f8f',
  textLight: '#879ca9',
  border: '#dbefeb',
  bgPale: '#f0faf8',
  white: '#ffffff',
};

const EMAIL_LOGO_URL = 'https://app.scopifyapp.com/brand/v3/Scopify-Lockup-White-2x.png';
const { buildQpoUrl } = require('../../../../deal-access.cjs');

let urlHomeownerEmail = '';

function withHomeownerEmailContext(homeownerEmail, fn) {
  const prev = urlHomeownerEmail;
  urlHomeownerEmail = String(homeownerEmail || '').toLowerCase().trim();
  try {
    return fn();
  } finally {
    urlHomeownerEmail = prev;
  }
}

// ── URL helpers ────────────────────────────────────────────
function homeownerQpoUrl(dealId) {
  return buildQpoUrl(HOMEOWNER_QPO_BASE, dealId, urlHomeownerEmail);
}

function architectDashboardUrl() {
  return ARCHITECT_OS_URL;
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
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="color-scheme" content="light"/>
<style>
  body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
  table,td{mso-table-lspace:0pt;mso-table-rspace:0pt;}
  img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none;}
  table{border-collapse:collapse!important;}
  body{margin:0!important;padding:0!important;width:100%!important;}
  a{color:${COLORS.brandMid};}
  @media only screen and (max-width:620px){.container{width:100%!important;}.px{padding-left:24px!important;padding-right:24px!important;}}
</style>
</head>
<body style="margin:0;padding:0;background:#f0faf8;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0faf8;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 5px 24px rgba(9,68,39,0.08);">
<tr>
  <td style="background:${COLORS.brandDark};padding:26px 40px;" class="px">
    <img src="${EMAIL_LOGO_URL}" width="164" height="45" alt="Scopify" style="display:block;border:0;outline:none;width:164px;height:auto;"/>
  </td>
</tr>
<tr>
  <td class="px" style="padding:40px 40px 8px;color:${COLORS.textDark};font-size:15px;line-height:1.6;">
    ${content}
  </td>
</tr>
<tr>
  <td align="center" style="background:#f7fbf9;border-top:1px solid ${COLORS.border};padding:22px 40px;">
    <p style="margin:0;font-size:12.5px;line-height:1.5;color:#898a8d;">
      &copy; 2026 Scopify, LLC &mdash; <a href="mailto:${BCC_ADDRESS}" style="color:${COLORS.brandMid};text-decoration:none;font-weight:600;">${BCC_ADDRESS}</a>
    </p>
  </td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

// ── Buttons ────────────────────────────────────────────────
// Primary CTA: filled, brand-mid background.
function primaryButton(url, label) {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:28px auto;">
      <tr>
        <td align="center" bgcolor="${COLORS.brandDark}" style="border-radius:57px;">
          <a href="${url}" target="_blank" style="display:inline-block;padding:16px 40px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:57px;background:${COLORS.brandDark};letter-spacing:-0.01em;">${label}</a>
        </td>
      </tr>
    </table>`;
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

// ── Transport ──────────────────────────────────────────────
function createTransport() {
  return require('../../../../connectors.cjs').createMailTransport();
}

// ──────────────────────────────────────────────────────────
module.exports = {
  BCC_ADDRESS,
  HOMEOWNER_QPO_BASE,
  ARCHITECT_OS_URL,
  NEW_QPO_URL,
  COLORS,
  homeownerQpoUrl,
  withHomeownerEmailContext,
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
  createTransport,
};
