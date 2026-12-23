// Record-level route policy. Closed by default.
//
// SCOPIFY_CUSTOMER_ROUTES=closed (or unset) keeps previewGuard on the
// legacy path: the same 401 / 410 / 503 bodies main returns today.
// sandbox opens only homeowner-token and architect-token routes, and
// only when the CRM target is the in-process store or portal 248238808.
// live is not implemented.

const { crmMode, sandboxPortalId, LIVE_PORTAL_ID } = require('./crm-target.cjs');
const { openLink } = require('./access-links.cjs');

const CLASSES = Object.freeze([
  'public',
  'homeowner-token',
  'architect-token',
  'architect-session',
  'admin',
  'sweep',
  'webhook',
  'blocked',
]);

// HubSpot developer test portal named in the cutover notes. Any other id,
// including the live portal and a missing id, is not this portal.
const SANDBOX_PORTAL_ID = '248238808';

// One class per function name. The same name on the architect process and
// the backend process shares a class. A name that is not listed has no
// policy entry: callers must treat that as deny.
//
// blocked: the sandbox flag does not grant a new capability. The legacy
// gate still applies, including the homeowner phone bypass for names that
// were already open on main. homeowner-login stays on that bypass (email
// plus last 4). It is not a token route.
const FUNCTION_CLASS = Object.freeze({
  'architect-billing-close': 'architect-session',
  'architect-billing-run': 'sweep',
  'architect-billing-webhook': 'webhook',
  'architect-card': 'architect-session',
  'architect-statements': 'architect-session',
  'book-slot': 'blocked',
  'cancel-account': 'architect-session',
  'change-password': 'blocked',
  'check-access': 'blocked',
  'consultation-reminder-sweep': 'sweep',
  'cost-audit': 'architect-session',
  'create-hold-setup': 'blocked',
  'daily-webhook': 'webhook',
  'decline-second-chance': 'blocked',
  'delete-images': 'admin',
  'designer-directory': 'blocked',
  'fetch-image': 'admin',
  'generate-report': 'blocked',
  'get-consultation-status': 'homeowner-token',
  'get-contract': 'blocked',
  'get-estimate-url': 'blocked',
  'get-hero': 'blocked',
  'get-host': 'blocked',
  'get-multiplier': 'public',
  'get-qpo': 'homeowner-token',
  'get-qpo-counts': 'architect-session',
  'get-qpo-detail': 'architect-token',
  'get-qpos': 'architect-token',
  'get-room': 'blocked',
  'get-slots': 'blocked',
  'homeowner-login': 'blocked',
  'idle-qpo-sweep': 'sweep',
  'list-architects': 'blocked',
  'login': 'blocked',
  'match-architects': 'blocked',
  'next-week': 'blocked',
  'not-right-now': 'blocked',
  'release-consultation': 'blocked',
  'replace-hold': 'blocked',
  'sandbox-accept-qpo': 'blocked',
  'scheduling-event': 'blocked',
  'autosave-draft': 'blocked',
  'claim-scope': 'blocked',
  'get-draft': 'blocked',
  'save-draft': 'blocked',
  'save-scope': 'blocked',
  'scope-check': 'blocked',
  'section-band': 'blocked',
  'send-qpo': 'blocked',
  'send-revised-qpo': 'blocked',
  'serve-image': 'public',
  'set-address': 'blocked',
  'set-aspirations': 'blocked',
  'set-goals': 'blocked',
  'set-light': 'blocked',
  'set-onsite': 'blocked',
  'signup': 'blocked',
  'stage-expiry-sweep': 'sweep',
  'stripe-webhook': 'webhook',
  'update-profile': 'architect-session',
  'update-qpo': 'blocked',
  'upload-image': 'admin',
});

// Reserved webhook paths stay classified even when the mounted handler
// uses the function name (/api/stripe-webhook, /api/daily-webhook).
// /img/:contactId/:file is the serve-image config path (class public).
// Health pages are static GETs.
const PATH_CLASS = Object.freeze({
  '/api/stripe/webhook': 'webhook',
  '/api/daily/webhook': 'webhook',
  '/img/:contactId/:file': 'public',
  '/healthz': 'public',
  '/api/healthz': 'public',
  '/backend': 'public',
  '/backend/': 'public',
  '/backend/healthz': 'public',
  '/backend/api/healthz': 'public',
  '/status': 'public',
  '/backend/status': 'public',
});

const TOKEN_AUDIENCE = Object.freeze({
  'homeowner-token': 'homeowner',
  'architect-token': 'architect',
});

const refusals = [];

function customerRoutesMode() {
  const raw = String(process.env.SCOPIFY_CUSTOMER_ROUTES || '').trim().toLowerCase();
  if (!raw || raw === 'closed') return 'closed';
  if (raw === 'sandbox') return 'sandbox';
  if (raw === 'live') {
    const error = new Error('SCOPIFY_CUSTOMER_ROUTES=live is not enabled in this build');
    error.code = 'CUSTOMER_ROUTES_LIVE_DISABLED';
    throw error;
  }
  // An unknown value stays closed. It must not open customer routes.
  return 'closed';
}

function sandboxCustomerRoutesAllowed() {
  const portal = sandboxPortalId();
  if (portal === LIVE_PORTAL_ID) return { ok: false, reason: 'live-portal', portal };
  if (portal && portal !== SANDBOX_PORTAL_ID) return { ok: false, reason: 'unknown-portal', portal };
  const mode = crmMode();
  if (mode === 'sandbox-fake' && !portal) return { ok: true, reason: 'sandbox-fake', portal: '' };
  if (mode === 'sandbox-fake' && portal === SANDBOX_PORTAL_ID) return { ok: true, reason: 'sandbox-fake', portal };
  if (mode === 'sandbox' && portal === SANDBOX_PORTAL_ID) return { ok: true, reason: 'sandbox-portal', portal };
  if (!portal && mode !== 'sandbox-fake') return { ok: false, reason: 'unknown-portal', portal: '' };
  return { ok: false, reason: mode === 'closed' ? 'crm-closed' : 'crm-not-sandbox', portal };
}

function policyForFunction(name) {
  const cls = FUNCTION_CLASS[name];
  if (!cls) return null;
  return { name, class: cls };
}

function policyForPath(routePath) {
  const pathOnly = String(routePath || '').split('?')[0];
  if (PATH_CLASS[pathOnly]) return { path: pathOnly, class: PATH_CLASS[pathOnly] };
  const stripped = pathOnly
    .replace(/^\/architect(?=\/)/, '')
    .replace(/^\/backend(?=\/)/, '');
  if (PATH_CLASS[stripped]) return { path: pathOnly, class: PATH_CLASS[stripped] };
  const name = functionNameFromPath(pathOnly);
  if (!name) return null;
  const policy = policyForFunction(name);
  return policy ? { path: pathOnly, name, class: policy.class } : null;
}

function functionNameFromPath(routePath) {
  const match = String(routePath || '').match(/\/(?:\.netlify\/functions|api)\/([^/]+)$/);
  return match ? match[1] : '';
}

function recordRefusal(entry) {
  const row = {
    at: new Date().toISOString(),
    message: 'SCOPIFY_CUSTOMER_ROUTES=sandbox refused: CRM target is not sandbox-fake or the sandbox portal',
    ...entry,
  };
  refusals.push(row);
  if (refusals.length > 200) refusals.splice(0, refusals.length - 200);
  return row;
}

function getRouteRefusals() {
  return refusals.slice();
}

function clearRouteRefusals() {
  refusals.length = 0;
}

function tokenFromRequest(req) {
  const query = req?.query || {};
  const queryToken = query.t || query.token;
  if (queryToken) return String(Array.isArray(queryToken) ? queryToken.at(-1) : queryToken);
  let body = req?.body;
  if (Buffer.isBuffer(body)) {
    const text = body.toString('utf8');
    if (text && text.trim().startsWith('{')) {
      try { body = JSON.parse(text); } catch { body = null; }
    }
  }
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
    return String(body.t || body.token || '');
  }
  return '';
}

function claimedDealId(req) {
  const query = req?.query || {};
  const fromQuery = query.dealId;
  if (fromQuery) return String(Array.isArray(fromQuery) ? fromQuery.at(-1) : fromQuery).trim();
  let body = req?.body;
  if (Buffer.isBuffer(body)) {
    try { body = JSON.parse(body.toString('utf8') || '{}'); } catch { body = null; }
  }
  if (body && typeof body === 'object') return String(body.dealId || '').trim();
  return '';
}

// Sandbox token gate. No credential → 401. A token for a different record → 403.
// A token for this audience and record calls next() so the handler can answer.
function enforceRecordToken(aud, req, res, next) {
  if (req.method === 'OPTIONS') return next();
  const token = tokenFromRequest(req);
  if (!token) {
    return res.status(401).set('Cache-Control', 'no-store').json({ success: false, code: 'LINK_DENIED' });
  }
  const opened = openLink(token);
  if (!opened.ok) {
    return res.status(opened.statusCode || 401).set('Cache-Control', 'no-store').json({
      success: false,
      code: opened.code || 'LINK_DENIED',
    });
  }
  if (opened.aud !== aud) {
    return res.status(403).set('Cache-Control', 'no-store').json({ success: false, code: 'LINK_DENIED' });
  }
  const claimed = claimedDealId(req);
  if (claimed && opened.dealId !== '*' && claimed !== opened.dealId) {
    return res.status(403).set('Cache-Control', 'no-store').json({ success: false, code: 'LINK_MISMATCH' });
  }
  return next();
}

module.exports = {
  CLASSES,
  SANDBOX_PORTAL_ID,
  FUNCTION_CLASS,
  PATH_CLASS,
  TOKEN_AUDIENCE,
  customerRoutesMode,
  sandboxCustomerRoutesAllowed,
  policyForFunction,
  policyForPath,
  functionNameFromPath,
  recordRefusal,
  getRouteRefusals,
  clearRouteRefusals,
  enforceRecordToken,
};
