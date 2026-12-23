const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { isWhiteLabelHost } = require('./sites/backend/netlify/functions/white-label');
const { crmMode, describeTarget } = require('./crm-target.cjs');
const { requestContext } = require('./urls.cjs');
const { hubspotFetch, setCrmTransport, clearCrmAuditLog } = require('./connectors.cjs');

const saved = {
  token: process.env.HUBSPOT_SANDBOX_TOKEN,
  portal: process.env.HUBSPOT_SANDBOX_PORTAL_ID,
  mode: process.env.SCOPIFY_CRM_MODE,
};

function restoreEnv() {
  if (saved.token === undefined) delete process.env.HUBSPOT_SANDBOX_TOKEN;
  else process.env.HUBSPOT_SANDBOX_TOKEN = saved.token;
  if (saved.mode === undefined) delete process.env.SCOPIFY_CRM_MODE;
  else process.env.SCOPIFY_CRM_MODE = saved.mode;
}

test('preview hosts are Scopify\'s own front door, matching the landing list', () => {
  for (const host of [
    'scopify-starter.replit.app',
    'scopify-scopify.replit.app',
    'workspace-preview.example.replit.dev',
    'localhost',
    '127.0.0.1',
    'app.scopifyapp.com',
  ]) {
    assert.equal(isWhiteLabelHost(host), false, host);
  }
  for (const host of [
    'another-project.replit.app',
    'scopify-starter.replit.app.example.com',
    'workspace.replit.dev.example.com',
    'renovations.example.com',
  ]) {
    assert.equal(isWhiteLabelHost(host), true, host);
  }
});

test('a preview request with no token and no CRM mode uses the in-process store', async () => {
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  delete process.env.SCOPIFY_CRM_MODE;
  clearCrmAuditLog();
  let calls = 0;
  setCrmTransport(() => { calls += 1; throw new Error('transport should not be called'); });
  try {
    await requestContext.run({ kind: 'backend', origin: 'https://scopify-starter.replit.app' }, async () => {
      assert.equal(crmMode(), 'sandbox-fake');
      assert.equal(describeTarget().livePortal, false);
      assert.match(describeTarget().label, /sandbox-fake/);
      const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
        method: 'POST',
        body: JSON.stringify({ properties: { dealname: 'preview' } }),
      });
      assert.equal(response.status, 201);
    });
    assert.equal(calls, 0);
    await requestContext.run({ kind: 'backend', origin: 'https://app.scopifyapp.com' }, async () => {
      assert.equal(crmMode(), 'closed');
      const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
        method: 'POST',
        body: JSON.stringify({ properties: { dealname: 'production' } }),
      });
      assert.equal(response.status, 403);
    });
    assert.equal(calls, 0);
  } finally {
    restoreEnv();
  }
});

test('a sandbox token still wins on a preview host, and the live portal stays refused', async () => {
  process.env.HUBSPOT_SANDBOX_TOKEN = 'sandbox-pat';
  process.env.HUBSPOT_SANDBOX_PORTAL_ID = '242039746';
  delete process.env.SCOPIFY_CRM_MODE;
  let calls = 0;
  setCrmTransport(() => { calls += 1; throw new Error('transport should not be called'); });
  try {
    await requestContext.run({ kind: 'backend', origin: 'http://localhost:4175' }, async () => {
      assert.equal(crmMode(), 'sandbox');
      const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
        method: 'POST',
        body: JSON.stringify({ properties: { dealname: 'live' } }),
      });
      assert.equal(response.status, 403);
    });
    assert.equal(calls, 0);
  } finally {
    if (saved.portal === undefined) delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
    else process.env.HUBSPOT_SANDBOX_PORTAL_ID = saved.portal;
    restoreEnv();
  }
});

test('homeowner session leaves preview hosts on Scopify\'s own mark', () => {
  const source = fs.readFileSync(path.join(__dirname, 'sites/homeowner/homeowner-session.js'), 'utf8');
  const guards = source.match(/h === 'scopify-starter\.replit\.app' \|\| h === 'scopify-scopify\.replit\.app' \|\| \/\\\.replit\\\.dev\$\/\.test\(h\)/g) || []; // pragma: allowlist secret
  assert.equal(guards.length, 2);
});

test('scopify-scopify.replit.app is a Scopify preview host, not a white-label host', () => { // pragma: allowlist secret
  const { isPreviewHost, isScopifyOwnHost } = require('./preview-hosts.cjs');
  assert.equal(isPreviewHost('scopify-scopify.replit.app'), true);
  assert.equal(isScopifyOwnHost('scopify-scopify.replit.app'), true);
  assert.equal(isWhiteLabelHost('scopify-scopify.replit.app'), false);
  assert.equal(isWhiteLabelHost('another-project.replit.app'), true);
});
