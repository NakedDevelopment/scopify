const test = require('node:test');
const assert = require('node:assert/strict');
const { createHubspotLiveRead } = require('./hubspot-live-read.cjs');
const { LIVE_PORTAL_ID, assertPortalAllowed } = require('./crm-target.cjs');

const enabled = {
  SCOPIFY_HUBSPOT_LIVE_READ: 'enabled',
  SCOPIFY_EXTERNAL_ACTIONS: 'enabled',
  HUBSPOT_LIVE_READ_TOKEN: 'read-only-token',
};

function client(fetch) {
  return createHubspotLiveRead({ env: enabled, fetch });
}

test('live read cannot be constructed from the default environment', () => {
  const previous = {
    live: process.env.SCOPIFY_HUBSPOT_LIVE_READ,
    external: process.env.SCOPIFY_EXTERNAL_ACTIONS,
    token: process.env.HUBSPOT_LIVE_READ_TOKEN,
    access: process.env.HUBSPOT_ACCESS_TOKEN,
    legacy: process.env.HUBSPOT_TOKEN,
  };
  delete process.env.SCOPIFY_HUBSPOT_LIVE_READ;
  delete process.env.HUBSPOT_LIVE_READ_TOKEN;
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
  process.env.HUBSPOT_ACCESS_TOKEN = 'ignored-access-token';
  process.env.HUBSPOT_TOKEN = 'ignored-legacy-token';
  assert.throws(
    () => createHubspotLiveRead({ fetch: () => { throw new Error('network'); } }),
    /not enabled|not set/,
  );
  process.env.SCOPIFY_HUBSPOT_LIVE_READ = 'enabled';
  assert.throws(() => createHubspotLiveRead({ env: {
    SCOPIFY_HUBSPOT_LIVE_READ: 'enabled',
    SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
    HUBSPOT_LIVE_READ_TOKEN: 'read-only-token',
    HUBSPOT_ACCESS_TOKEN: 'ignored-access-token',
  }, fetch: () => { throw new Error('network'); } }), /not enabled/);
  assert.throws(() => createHubspotLiveRead({ env: {
    SCOPIFY_HUBSPOT_LIVE_READ: 'enabled',
    SCOPIFY_EXTERNAL_ACTIONS: 'enabled',
    HUBSPOT_ACCESS_TOKEN: 'ignored-access-token',
    HUBSPOT_TOKEN: 'ignored-legacy-token',
  }, fetch: () => { throw new Error('network'); } }), /HUBSPOT_LIVE_READ_TOKEN/);
  for (const [key, value] of Object.entries(previous)) {
    const envName = {
      live: 'SCOPIFY_HUBSPOT_LIVE_READ',
      external: 'SCOPIFY_EXTERNAL_ACTIONS',
      token: 'HUBSPOT_LIVE_READ_TOKEN',
      access: 'HUBSPOT_ACCESS_TOKEN',
      legacy: 'HUBSPOT_TOKEN',
    }[key];
    if (value === undefined) delete process.env[envName];
    else process.env[envName] = value;
  }
});

test('live read throws on POST, PATCH, PUT, DELETE and on paths outside the allow-list', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url: String(url), method: init.method });
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const api = client(fetch);
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    await assert.rejects(() => api.request(method, '/crm/v3/objects/deals'), (error) => {
      assert.equal(error.code, 'HUBSPOT_LIVE_READ_METHOD');
      return true;
    });
  }
  const refusedPaths = [
    '/crm/v3/objects/contacts',
    '/crm/v3/objects/contacts/search',
    '/crm/v3/objects/deals/123',
    '/crm/v3/objects/deals/123',
    '/crm/v3/objects/companies',
    '/crm/v3/objects/contacts/someone@example.com',
    '/crm/v3/properties/companies',
    '/crm/v3/objects/tickets',
    '/integrations/v1/me',
  ];
  for (const path of refusedPaths) {
    await assert.rejects(() => api.request('GET', path), (error) => {
      assert.equal(error.code, 'HUBSPOT_LIVE_READ_PATH', path);
      return true;
    });
  }
  await assert.rejects(
    () => api.request('GET', `/crm/v3/objects/deals?portalId=${LIVE_PORTAL_ID}`),
    (error) => error.code === 'LIVE_PORTAL_REFUSED',
  );
  const allowed = [
    '/crm/v3/objects/contacts/zzqa%2Bhomeowner@example.com?idProperty=email&properties=email',
    '/crm/v3/objects/deals?limit=100',
    '/crm/v4/objects/deals/zzqa-deal/associations/contacts',
    '/crm/v3/objects/contacts/zzqa-homeowner/associations/deals',
    '/crm/v3/properties/contacts',
    '/crm/v3/properties/deals/dealname',
  ];
  for (const path of allowed) {
    const response = await api.request('GET', path);
    assert.equal(response.status, 200);
  }
  assert.equal(seen.length, allowed.length);
  assert.ok(seen.every((row) => row.method === 'GET' && row.url.startsWith('https://api.hubapi.com/')));
  const authorization = seen[0] && 'Bearer read-only-token';
  assert.equal(authorization, 'Bearer read-only-token');
});

test('the default environment still refuses portal 242039746', () => {
  assert.throws(() => assertPortalAllowed(LIVE_PORTAL_ID), (error) => error.code === 'LIVE_PORTAL_REFUSED');
});
