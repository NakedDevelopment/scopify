// Which CRM a HubSpot call is allowed to touch.
//
// The Replit HubSpot connector is Mike Sweebe's LIVE portal (242039746).
// This module never selects that connector. A call is either:
//   sandbox       — HUBSPOT_SANDBOX_TOKEN (private app on a developer test portal)
//   sandbox-fake  — in-process store, used until that token exists
//   closed        — no sandbox configured; writes are refused, reads are empty

const { requestContext } = require('./urls.cjs');
const { isPreviewHost } = require('./preview-hosts.cjs');

const LIVE_PORTAL_ID = '242039746';

const audit = [];
const AUDIT_MAX = 400;

function sandboxToken() {
  return String(process.env.HUBSPOT_SANDBOX_TOKEN || '').trim();
}

function sandboxPortalId() {
  return String(process.env.HUBSPOT_SANDBOX_PORTAL_ID || '').trim();
}

function requestHostname() {
  const store = requestContext.getStore();
  if (!store || !store.origin) return '';
  try { return new URL(store.origin).hostname; } catch { return ''; }
}

function crmMode() {
  if (sandboxToken()) return 'sandbox';
  const explicit = String(process.env.SCOPIFY_CRM_MODE || '').trim();
  if (explicit === 'sandbox-fake') return 'sandbox-fake';
  // An explicit mode other than sandbox-fake stays closed, including on a
  // preview host. With nothing set, preview hosts use the in-process store
  // so a published Replit preview can run the homeowner flow with no secrets.
  // Production hosts stay closed and never call api.hubapi.com.
  if (!explicit && isPreviewHost(requestHostname())) return 'sandbox-fake';
  return 'closed';
}

function assertPortalAllowed(portalId) {
  const id = String(portalId || '').trim();
  if (!id) return;
  if (id === LIVE_PORTAL_ID) {
    const error = new Error(`Refusing HubSpot portal ${LIVE_PORTAL_ID}: that is the live CRM.`);
    error.code = 'LIVE_PORTAL_REFUSED';
    throw error;
  }
}

function describeTarget() {
  const mode = crmMode();
  if (mode === 'sandbox') {
    const portalId = sandboxPortalId() || 'unset';
    return {
      mode,
      portalId,
      label: `sandbox portal ${portalId}`,
      livePortal: false,
    };
  }
  if (mode === 'sandbox-fake') {
    return {
      mode,
      portalId: 'in-process',
      label: 'sandbox-fake (in-process, no HubSpot portal)',
      livePortal: false,
    };
  }
  return {
    mode,
    portalId: null,
    label: 'closed (no HUBSPOT_SANDBOX_TOKEN; writes refused)',
    livePortal: false,
  };
}

function recordCrmCall(entry) {
  const row = {
    at: new Date().toISOString(),
    livePortal: false,
    liveHost: false,
    ...entry,
  };
  audit.push(row);
  if (audit.length > AUDIT_MAX) audit.splice(0, audit.length - AUDIT_MAX);
  console.log(`scopify-crm ${JSON.stringify(row)}`);
  return row;
}

function getCrmAuditLog() {
  return audit.slice();
}

function clearCrmAuditLog() {
  audit.length = 0;
}

module.exports = {
  LIVE_PORTAL_ID,
  sandboxToken,
  sandboxPortalId,
  crmMode,
  assertPortalAllowed,
  describeTarget,
  recordCrmCall,
  getCrmAuditLog,
  clearCrmAuditLog,
};
