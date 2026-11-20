const { ReplitConnectors } = require('@replit/connectors-sdk');
const MailComposer = require('nodemailer/lib/mail-composer');
const { rewriteText, requestContext } = require('./urls.cjs');
const connectors = new ReplitConnectors();
const nativeFetch = globalThis.fetch.bind(globalThis);

function requireCustomerActions() {
  if (process.env.SCOPIFY_EXTERNAL_ACTIONS === 'enabled') return;
  throw new Error('Customer actions are disabled until the Scopify test account is confirmed.');
}

function isHubspotReadOperation(method, pathname) {
  const verb = (method || 'GET').toUpperCase();
  if (verb === 'GET' || verb === 'HEAD') return true;
  if (verb === 'POST') {
    return /\/search\b|\/batch\/read\b|\/batch\/fetch\b/.test(pathname);
  }
  return false;
}

function requireHubspotAccess(method, pathname) {
  if (process.env.SCOPIFY_EXTERNAL_ACTIONS === 'enabled') return;
  const ctx = requestContext.getStore();
  if (!ctx?.homeownerHubspotReadOnly) {
    throw new Error('Customer actions are disabled until the Scopify test account is confirmed.');
  }
  if (!isHubspotReadOperation(method, pathname)) {
    throw new Error('HubSpot writes are disabled until customer actions are enabled.');
  }
}

async function hubspotFetch(input, init = {}) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.origin !== 'https://api.hubapi.com') throw new Error('Unsupported HubSpot host');
  const method = init.method || (input instanceof Request ? input.method : 'GET');
  requireHubspotAccess(method, url.pathname);

  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
  headers.delete('authorization');
  headers.delete('host');
  headers.delete('content-length');

  const token = process.env.HUBSPOT_ACCESS_TOKEN || process.env.HUBSPOT_TOKEN;
  if (token && process.env.SCOPIFY_EXTERNAL_ACTIONS !== 'enabled') {
    headers.set('Authorization', `Bearer ${token}`);
    return nativeFetch(url, {
      ...init,
      method,
      headers: Object.fromEntries(headers.entries()),
    });
  }

  return connectors.proxy('hubspot', url.pathname + url.search, {
    ...init,
    method,
    headers: Object.fromEntries(headers.entries()),
  });
}

// Only the legacy runtime uses this bridge. Non-HubSpot requests retain the
// standard fetch implementation. No OAuth credentials are exposed to the app.
function installLegacyFetchBridge() {
  globalThis.fetch = (input, init) => {
    const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const url = new URL(raw);
    if (url.origin === 'https://api.hubapi.com') return hubspotFetch(input, init);
    const rewritten = rewriteText(raw);
    if (rewritten !== raw) {
      requireCustomerActions();
      return nativeFetch(input instanceof Request ? new Request(rewritten, input) : rewritten, init);
    }
    return nativeFetch(input, init);
  };
}

function createMailTransport() {
  return {
    async sendMail(options) {
      requireCustomerActions();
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
  isHubspotReadOperation,
  requireHubspotAccess,
};