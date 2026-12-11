// Opaque links for homeowner and architect surfaces.
//
// The token is an AES-256-GCM blob. A 128-bit random nonce is inside the
// ciphertext, so the URL is not a sequential id, a raw deal id, or an email.
// Pattern adapted from the unmerged deal-access tokens (PR #8): expiry,
// audience, and a timing-safe open. PR #8 still put dealId in the query
// string; these links do not.

const crypto = require('node:crypto');

const DEFAULT_TTL_SEC = 90 * 24 * 60 * 60;
const NONCE_BYTES = 16;

const HOMEOWNER_PAGES = {
  report: '/report.html',
  qpo: '/qpo.html',
  project: '/project.html',
  booking: '/book.html',
  contract: '/contract.html',
  myscopify: '/myscopify',
};

function linkSecret() {
  const fromEnv = String(process.env.SCOPIFY_LINK_SECRET || process.env.QPO_LINK_SECRET || '');
  if (fromEnv.length >= 16) return fromEnv;
  if (process.env.SCOPIFY_EXTERNAL_ACTIONS === 'enabled') {
    const error = new Error('SCOPIFY_LINK_SECRET is required when external actions are enabled.');
    error.code = 'LINK_SECRET_REQUIRED';
    throw error;
  }
  return 'scopify-sandbox-link-key-not-for-production';
}

function key() {
  return crypto.createHash('sha256').update(linkSecret()).digest();
}

function mintLink({ aud, purpose, dealId, email, ttlSec }) {
  const exp = Math.floor(Date.now() / 1000) + (Number.isFinite(ttlSec) ? ttlSec : DEFAULT_TTL_SEC);
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const payload = JSON.stringify({
    v: 1,
    aud,
    purpose,
    sub: String(dealId || '*'),
    email: String(email || '').toLowerCase().trim(),
    exp,
    n: nonce.toString('base64url'),
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
}

function denied(statusCode, code) {
  return {
    ok: false,
    statusCode,
    code,
    body: { success: false, code },
  };
}

function openLink(token) {
  const raw = String(token || '');
  if (!raw || raw.length < 40) return denied(401, 'LINK_DENIED');
  let buf;
  try { buf = Buffer.from(raw, 'base64url'); } catch { return denied(401, 'LINK_DENIED'); }
  if (buf.length < 12 + 16 + 16) return denied(401, 'LINK_DENIED');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  let json;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    json = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return denied(401, 'LINK_DENIED');
  }
  let claims;
  try { claims = JSON.parse(json); } catch { return denied(401, 'LINK_DENIED'); }
  if (!claims || claims.v !== 1 || !claims.aud || !claims.purpose) return denied(401, 'LINK_DENIED');
  if (!Number.isFinite(claims.exp) || claims.exp < Math.floor(Date.now() / 1000)) {
    return denied(401, 'LINK_EXPIRED');
  }
  if (typeof claims.n !== 'string' || Buffer.from(claims.n, 'base64url').length < NONCE_BYTES) {
    return denied(401, 'LINK_DENIED');
  }
  return {
    ok: true,
    aud: claims.aud,
    purpose: claims.purpose,
    dealId: String(claims.sub || ''),
    email: String(claims.email || ''),
    exp: claims.exp,
  };
}

function eventParts(event) {
  const query = event?.queryStringParameters || event?.query || {};
  let body = {};
  if (event?.body && typeof event.body === 'object') body = event.body;
  else if (event?.body) {
    try { body = JSON.parse(event.body); } catch { body = {}; }
  }
  return { query, body };
}

function tokenFromEvent(event) {
  const { query, body } = eventParts(event);
  return String(query.t || query.token || body.t || body.token || '');
}

function dealIdFromEvent(event) {
  const { query, body } = eventParts(event);
  return String(query.dealId || body.dealId || '').trim();
}

function resolveLink(event, aud, purposes) {
  const token = tokenFromEvent(event);
  const claimed = dealIdFromEvent(event);
  if (!token) {
    return denied(claimed ? 404 : 401, 'LINK_REQUIRED');
  }
  const opened = openLink(token);
  if (!opened.ok) return opened;
  if (opened.aud !== aud || !purposes.includes(opened.purpose)) {
    return denied(403, 'LINK_DENIED');
  }
  if (claimed && opened.dealId !== '*' && claimed !== opened.dealId) {
    return denied(403, 'LINK_MISMATCH');
  }
  return opened;
}

function resolveHomeownerLink(event, purposes) {
  return resolveLink(event, 'homeowner', purposes);
}

function resolveArchitectLink(event, purposes) {
  return resolveLink(event, 'architect', purposes);
}

function homeownerPath(purpose, opts) {
  const token = mintLink({ aud: 'homeowner', purpose, ...opts });
  return `${HOMEOWNER_PAGES[purpose]}?t=${encodeURIComponent(token)}`;
}

function homeownerSurfaceLinks(opts) {
  return {
    report: homeownerPath('report', opts),
    qpo: homeownerPath('qpo', opts),
    project: homeownerPath('project', opts),
    booking: homeownerPath('booking', opts),
  };
}

function architectPath(purpose, opts) {
  const token = mintLink({ aud: 'architect', purpose, ...opts });
  const page = purpose === 'lead' ? '/architect/leads' : '/architect/leads';
  return `${page}?t=${encodeURIComponent(token)}`;
}

const ARCHITECT_LINK_FUNCTIONS = new Set(['get-qpos', 'get-qpo-detail']);

function architectLinkOpensGate(name, req) {
  if (!ARCHITECT_LINK_FUNCTIONS.has(name)) return false;
  const token = req?.query?.t || req?.query?.token;
  const opened = openLink(token);
  return opened.ok && opened.aud === 'architect' && (opened.purpose === 'inbox' || opened.purpose === 'lead');
}

module.exports = {
  NONCE_BYTES,
  mintLink,
  openLink,
  resolveHomeownerLink,
  resolveArchitectLink,
  homeownerPath,
  homeownerSurfaceLinks,
  architectPath,
  architectLinkOpensGate,
};
