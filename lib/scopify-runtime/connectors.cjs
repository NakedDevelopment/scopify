const { ReplitConnectors } = require('@replit/connectors-sdk');
const MailComposer = require('nodemailer/lib/mail-composer');
const { rewriteText } = require('./urls.cjs');
const {
  LIVE_PORTAL_ID,
  sandboxToken,
  sandboxPortalId,
  crmMode,
  assertPortalAllowed,
  describeTarget,
  recordCrmCall,
  getCrmAuditLog,
  clearCrmAuditLog,
} = require('./crm-target.cjs');
const { handleSandboxRequest } = require('./sandbox-store.cjs');
const connectors = new ReplitConnectors();
const nativeFetch = globalThis.fetch.bind(globalThis);
let crmTransport = nativeFetch;

function setCrmTransport(fn) {
  crmTransport = fn || nativeFetch;
}

function requireEnabled() {
  if (process.env.SCOPIFY_EXTERNAL_ACTIONS !== 'enabled') {
    throw new Error('Customer actions are disabled until the Scopify test account is confirmed.');
  }
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function isCrmWrite(method, pathname) {
  const verb = String(method || 'GET').toUpperCase();
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') return false;
  if (pathname.endsWith('/search') || pathname.endsWith('/batch/read')) return false;
  return true;
}

function requestUrl(input) {
  if (typeof input === 'string' || input instanceof URL) return new URL(input);
  return new URL(input.url);
}

function requestMethod(input, init) {
  return String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
}

async function requestBody(input, init) {
  if (init.body != null) return init.body;
  if (input instanceof Request) {
    try { return await input.clone().text(); } catch { return undefined; }
  }
  return undefined;
}

// Never uses the Replit HubSpot connector. That connector is the live CRM.
async function hubspotFetch(input, init = {}) {
  const url = requestUrl(input);
  if (url.hostname !== 'api.hubapi.com') {
    recordCrmCall({ mode: crmMode(), method: requestMethod(input, init), path: url.pathname, host: url.hostname, blocked: 'unsupported-host' });
    throw new Error('Unsupported HubSpot host');
  }
  if (url.href.includes(LIVE_PORTAL_ID) || sandboxPortalId() === LIVE_PORTAL_ID) {
    recordCrmCall({ mode: crmMode(), method: requestMethod(input, init), path: url.pathname, host: url.hostname, blocked: 'live-portal' });
    return jsonResponse(403, {
      status: 'error',
      message: `Refusing HubSpot portal ${LIVE_PORTAL_ID}: that is the live CRM.`,
      category: 'LIVE_PORTAL_REFUSED',
    });
  }

  const method = requestMethod(input, init);
  const mode = crmMode();
  const target = describeTarget();
  recordCrmCall({
    mode,
    portalId: target.portalId,
    method,
    path: url.pathname,
    host: mode === 'sandbox' ? url.hostname : (mode === 'sandbox-fake' ? 'in-process' : 'none'),
    write: isCrmWrite(method, url.pathname),
  });

  if (mode === 'sandbox-fake') {
    return handleSandboxRequest(method, url.toString(), await requestBody(input, init));
  }

  if (mode === 'closed' || !sandboxToken()) {
    if (isCrmWrite(method, url.pathname)) {
      return jsonResponse(403, {
        status: 'error',
        message: 'HubSpot sandbox is not configured (set HUBSPOT_SANDBOX_TOKEN). Refusing to write.',
        category: 'SCOPIFY_CRM_WRITE_REFUSED',
      });
    }
    if (method === 'GET' || method === 'HEAD') {
      return jsonResponse(404, { status: 'error', message: 'resource not found', category: 'OBJECT_NOT_FOUND' });
    }
    return jsonResponse(200, { total: 0, results: [] });
  }

  try { assertPortalAllowed(sandboxPortalId()); }
  catch (error) {
    return jsonResponse(403, { status: 'error', message: error.message, category: error.code || 'LIVE_PORTAL_REFUSED' });
  }

  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
  headers.delete('host');
  headers.delete('content-length');
  headers.set('authorization', `Bearer ${sandboxToken()}`);
  if (!headers.has('content-type') && init.body) headers.set('content-type', 'application/json');
  return crmTransport(url, {
    method,
    headers,
    body: await requestBody(input, init),
  });
}

// Only the legacy runtime uses this bridge. Non-HubSpot requests retain the
// standard fetch implementation. No OAuth credentials are exposed to the app.
function installLegacyFetchBridge() {
  globalThis.fetch = (input, init) => {
    const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const url = new URL(raw);
    if (url.hostname === 'api.hubapi.com') return hubspotFetch(input, init);
    if (url.hostname.endsWith('hsforms.com') || url.hostname.endsWith('hubapi.com')) {
      recordCrmCall({
        mode: crmMode(),
        method: requestMethod(input, init),
        path: url.pathname,
        host: url.hostname,
        blocked: 'live-forms-or-hubspot-host',
      });
      return Promise.resolve(jsonResponse(403, {
        status: 'error',
        message: 'Live HubSpot forms and non-sandbox hosts are not called from this sandbox.',
        category: 'LIVE_PORTAL_REFUSED',
      }));
    }
    const rewritten = rewriteText(raw);
    if (rewritten !== raw) {
      requireEnabled();
      return nativeFetch(input instanceof Request ? new Request(rewritten, input) : rewritten, init);
    }
    return nativeFetch(input, init);
  };
}

function createMailTransport() {
  return {
    async sendMail(options) {
      requireEnabled();
      const profile = await connectors.proxy('google-mail', '/gmail/v1/users/me/profile', { method: 'GET' });
      if (!profile.ok) throw new Error(`Gmail sender unavailable (${profile.status})`);
      const sender = (await profile.json()).emailAddress;
      const message = {
        ...options,
        from: process.env.EMAIL_USER || `Scopify <${sender}>`,
        html: options.html ? rewriteText(options.html) : undefined,
        text: options.text ? rewriteText(options.text) : undefined,
      };
      const compiled = new MailComposer(message).compile();
      compiled.keepBcc = true;
      const bytes = await compiled.build();
      const response = await connectors.proxy('google-mail', '/gmail/v1/users/me/messages/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: bytes.toString('base64url') }),
      });
      if (!response.ok) throw new Error(`Gmail delivery failed (${response.status})`);
      const sent = await response.json();
      return { messageId: sent.id, accepted: [].concat(options.to || []) };
    },
  };
}

module.exports = {
  hubspotFetch,
  installLegacyFetchBridge,
  createMailTransport,
  setCrmTransport,
  getCrmAuditLog,
  clearCrmAuditLog,
  describeTarget,
};
