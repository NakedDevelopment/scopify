// ══════════════════════════════════════════════════════════════
// white-label.js — who is hosting this homeowner, and may she send?
// ══════════════════════════════════════════════════════════════
// Backend repo only (Calculator Backend). NOT a mirror file: Scopify OS
// never routes a send, so nothing there needs it.
//
// ── WHAT A HOST IS ───────────────────────────────────────────
// A White Label architect runs Scopify on a subdomain of their own site
// (scopify.sweebearchitecture.com). The subdomain is a domain alias on the
// homeowner site, so it serves the very same files as app.scopifyapp.com.
// The only thing that tells the two apart is the hostname the browser is
// on — and the browser reports that in the Origin header of every call it
// makes to this backend. Page script cannot change Origin.
//
// The architect is found by contact.scopify_white_label_domain, set by
// Scopify per architect. One domain, one contact; two contacts claiming
// the same domain is a setup error and resolves to nobody (fail closed).
//
// ── THE RULES THIS FILE ENCODES (locked 29 Oct 2026) ─────────
// "Homeowners that come to your website are never shown other architects."
//
//   1. An outline started on a host's site goes to that host only.
//   2. A White Label arc never overlaps any other arc:
//        • sending to a host needs NO live arc anywhere;
//        • sending to the pool is refused while a host arc is live.
//   3. The lock lifts when the host arc completes, at whatever point it
//      ends (declined, expired, closed, signed or not).
//
// Arcs are read live from the homeowner's clones. There is no lock flag to
// set or clear, so there is nothing to drift.
// ══════════════════════════════════════════════════════════════

// Hosts that are Scopify's own front door, never a White Label site.
// Deploy previews of the homeowner site (…--stately-lollipop-4badb0…) are
// treated as Scopify's too.
const SCOPIFY_HOSTS = new Set([
  'app.scopifyapp.com',
  'beta.scopifyapp.com',
  'scopifyapp.com',
  'www.scopifyapp.com',
  'stately-lollipop-4badb0.netlify.app',
  'localhost',
  '127.0.0.1',
]);

const HOST_PROPS = [
  'email', 'firstname', 'lastname', 'company', 'website',
  'scopify_service_prefixes', 'scopify_service_zips',
  'scopify_portfolio_images', 'scopify_specializations',
  'scopify_paused', 'scopify_account_status', 'scopify_os_password',
  'scopify_white_label_domain',
];

// The hostname the request came from. Origin first (sent on every
// cross-origin fetch, which every call to this backend is); Referer as a
// fallback for the odd client that strips Origin on GET.
function hostFromEvent(event) {
  const h = (event && event.headers) || {};
  const raw = h.origin || h.Origin || h.referer || h.Referer || '';
  try { return new URL(raw).hostname.toLowerCase(); } catch (e) { return ''; }
}

function isWhiteLabelHost(host) {
  if (!host) return false;
  if (SCOPIFY_HOSTS.has(host)) return false;
  if (/--stately-lollipop-4badb0\.netlify\.app$/.test(host)) return false;
  return true;
}

function shapeHost(c) {
  const p = (c && c.properties) || {};
  const name = [p.firstname, p.lastname].filter(Boolean).join(' ');
  return {
    id: String(c.id),
    email: String(p.email || '').toLowerCase().trim(),
    name,
    firm: p.company || name || 'Your architect',
    website: p.website || '',
    area: p.scopify_service_prefixes || p.scopify_service_zips || '',
    paused: p.scopify_paused === 'true',
    cancelled: p.scopify_account_status === 'cancelled' || !p.scopify_os_password,
    domain: String(p.scopify_white_label_domain || '').toLowerCase().trim(),
    raw: c,
  };
}

// Five-minute cache per warm function instance. A domain changes about
// once per architect, ever; every page load asking HubSpot is waste.
const cache = new Map();
const CACHE_MS = 5 * 60 * 1000;

async function resolveHost(hubspotClient, host) {
  if (!isWhiteLabelHost(host)) return null;
  const hit = cache.get(host);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  let value = null;
  try {
    const res = await hubspotClient.crm.contacts.searchApi.doSearch({
      filterGroups: [{ filters: [
        { propertyName: 'scopify_white_label_domain', operator: 'EQ', value: host },
      ] }],
      properties: HOST_PROPS,
      limit: 2,
    });
    const rows = res.results || [];
    if (rows.length === 1) value = shapeHost(rows[0]);
    else if (rows.length > 1) console.error(`white-label: ${rows.length} contacts claim ${host} — refusing all`);
    else console.warn(`white-label: no contact claims ${host}`);
  } catch (e) {
    // Not cached: a HubSpot hiccup should not stick for five minutes.
    console.error('white-label: host lookup failed for', host, e.message);
    return null;
  }
  cache.set(host, { at: Date.now(), value });
  return value;
}

async function hostById(hubspotClient, id) {
  if (!id) return null;
  try {
    const c = await hubspotClient.crm.contacts.basicApi.getById(String(id), HOST_PROPS);
    return shapeHost(c);
  } catch (e) {
    console.error('white-label: hostById failed for', id, e.message);
    return null;
  }
}

// ── Live arcs ────────────────────────────────────────────────
// An arc is one clone (homeowner → one architect). It is LIVE until it
// ends, however it ends. Evaluated in JS, not as search filters: NEQ
// silently drops records where the property is absent, which is nearly
// every clone.
const ARC_PROPS = [
  'qpo_status', 'qpo_archived', 'qpo_workflow_stage',
  'qpo_scheduling_expired_at', 'qpo_sched_not_now_at', 'qpo_trashed_by_architect',
  'qpo_routing_expires_at', 'qpo_matched_architect', 'qpo_source_deal_id',
  'qpo_host_architect_id',
];

const DEAD_STATUS = /^(declined|converted|client-converted|expired|archived|withdrawn)$/;

function isLiveArc(p) {
  p = p || {};
  if (p.qpo_archived === 'true') return false;
  if (DEAD_STATUS.test(String(p.qpo_status || ''))) return false;
  if (p.qpo_workflow_stage === 'client-converted') return false;
  if (p.qpo_scheduling_expired_at) return false;
  if (p.qpo_sched_not_now_at) return false;
  if (p.qpo_trashed_by_architect === 'true') return false;
  // Unanswered past its routing window: the sweep will decline it within
  // the hour. Treating it as over now keeps the homeowner from waiting on
  // a cron tick.
  if (p.qpo_status === 'consultation-requested' && p.qpo_routing_expires_at) {
    const t = Date.parse(p.qpo_routing_expires_at);
    if (Number.isFinite(t) && t < Date.now()) return false;
  }
  return true;
}

// Every clone this homeowner has, across all her outlines. Lock scope is
// the homeowner, not the outline, so a second outline for the same house
// cannot step around it.
async function clonesForHomeowner(hubspotClient, email) {
  const key = String(email || '').toLowerCase().trim();
  if (!key) return [];
  const res = await hubspotClient.crm.deals.searchApi.doSearch({
    filterGroups: [{ filters: [
      { propertyName: 'qpo_homeowner_email', operator: 'EQ', value: key },
      { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
    ] }],
    properties: ARC_PROPS,
    limit: 100,
  });
  return (res.results || []).map(d => ({ id: String(d.id), p: d.properties || {} }));
}

// ── The routing decision ─────────────────────────────────────
// One function, called by match-architects (what to show) and send-qpo
// (what to allow), so the two can never disagree.
//
//   originHost — resolveHost() of the request's Origin, or null
//   deal       — source deal properties (needs qpo_host_architect_id)
//   dealId     — source deal id
//   clones     — clonesForHomeowner()
//
// Returns { mode: 'host' | 'pool', host, blocked, reason, liveHostArc }
async function decideRouting(hubspotClient, { originHost, deal, dealId, clones }) {
  const live = clones.filter(c => isLiveArc(c.p));
  const liveHostArc = live.find(c => c.p.qpo_host_architect_id) || null;

  // Which host, if any, owns this send?
  //   • On a host's own site: that host, always (Rule B: she found them).
  //   • Anywhere else: the host the outline started with, until an arc
  //     with that host has existed and completed (Rule A lifts).
  let host = originHost || null;
  const stampedId = deal && deal.qpo_host_architect_id;
  if (!host && stampedId) {
    const stamped = await hostById(hubspotClient, stampedId);
    if (stamped) {
      const hadArc = clones.some(c =>
        String(c.p.qpo_source_deal_id) === String(dealId) &&
        String(c.p.qpo_matched_architect || '').toLowerCase() === stamped.email);
      const hostArcLive = live.some(c =>
        String(c.p.qpo_matched_architect || '').toLowerCase() === stamped.email);
      // Never sent to the host yet, or still mid-arc with them → host mode.
      if (!hadArc || hostArcLive) host = stamped;
    }
  }

  if (host) {
    const withHost = live.find(c => String(c.p.qpo_matched_architect || '').toLowerCase() === host.email);
    if (withHost) return { mode: 'host', host, blocked: true, reason: 'already-with-host', liveHostArc };
    if (live.length) return { mode: 'host', host, blocked: true, reason: 'arcs-elsewhere', liveHostArc };
    return { mode: 'host', host, blocked: false, reason: null, liveHostArc };
  }

  if (liveHostArc) {
    const h = await hostById(hubspotClient, liveHostArc.p.qpo_host_architect_id);
    return { mode: 'pool', host: h, blocked: true, reason: 'host-arc-live', liveHostArc };
  }
  return { mode: 'pool', host: null, blocked: false, reason: null, liveHostArc: null };
}

// Homeowner-facing copy for each block, one place for both endpoints.
function blockedMessage(reason, host) {
  const firm = (host && host.firm) || 'that architect';
  if (reason === 'arcs-elsewhere') {
    return `Your outline is with other architects right now. Once those consultations wrap up, you can send it to ${firm} here.`;
  }
  if (reason === 'already-with-host') {
    return `Your outline is already with ${firm}. Your next steps are in myScopify.`;
  }
  if (reason === 'host-arc-live') {
    // No mention of other architects (decided 30 Oct 2026): a homeowner
    // who came from the architect's website is never shown other firms,
    // and that includes being told they exist.
    return `Your outline is with ${firm} right now.`;
  }
  return '';
}

module.exports = {
  SCOPIFY_HOSTS,
  hostFromEvent,
  isWhiteLabelHost,
  resolveHost,
  hostById,
  isLiveArc,
  clonesForHomeowner,
  decideRouting,
  blockedMessage,
};
