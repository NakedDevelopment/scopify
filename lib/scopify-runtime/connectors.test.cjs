const test = require('node:test');
const assert = require('node:assert/strict');
const { requestContext } = require('./urls.cjs');
const {
  hubspotFetch,
  isHubspotReadOperation,
  requireHubspotAccess,
} = require('./connectors.cjs');

test('isHubspotReadOperation allows GET and HubSpot search POST', () => {
  assert.equal(isHubspotReadOperation('GET', '/crm/v3/objects/deals/1'), true);
  assert.equal(isHubspotReadOperation('POST', '/crm/v3/objects/contacts/search'), true);
  assert.equal(isHubspotReadOperation('POST', '/crm/v3/objects/deals/search'), true);
  assert.equal(isHubspotReadOperation('PATCH', '/crm/v3/objects/deals/1'), false);
  assert.equal(isHubspotReadOperation('POST', '/crm/v3/objects/deals'), false);
});

test('HubSpot fetch is blocked when customer actions are disabled and no homeowner read scope', async () => {
  const old = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
  try {
    await assert.rejects(
      () => hubspotFetch('https://api.hubapi.com/crm/v3/objects/contacts/search', { method: 'POST', body: '{}' }),
      /Customer actions are disabled/,
    );
  } finally {
    if (old === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = old;
  }
});

test('Homeowner read scope allows HubSpot search while migration-safe', async () => {
  const old = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
  try {
    let message = '';
    await requestContext.run({ kind: 'backend', origin: 'http://127.0.0.1', homeownerHubspotReadOnly: true }, async () => {
      try {
        await hubspotFetch('https://api.hubapi.com/crm/v3/objects/contacts/search', { method: 'POST', body: '{}' });
      } catch (error) {
        message = error.message;
      }
    });
    assert.notEqual(message, 'Customer actions are disabled until the Scopify test account is confirmed.');
    assert.notEqual(message, 'HubSpot writes are disabled until customer actions are enabled.');
  } finally {
    if (old === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = old;
  }
});

test('Homeowner read scope blocks HubSpot writes when customer actions are disabled', async () => {
  const old = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
  try {
    await requestContext.run({ homeownerHubspotReadOnly: true }, async () => {
      assert.throws(
        () => requireHubspotAccess('PATCH', '/crm/v3/objects/deals/1'),
        /HubSpot writes are disabled/,
      );
      await assert.rejects(
        () => hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals/1', { method: 'PATCH', body: '{}' }),
        /HubSpot writes are disabled/,
      );
    });
  } finally {
    if (old === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = old;
  }
});

test('Only homeowner-login is on the migration-safe HubSpot read allowlist', () => {
  const { homeownerHubspotReadOnlyFunctionNames } = require('./auth.cjs');
  assert.deepEqual([...homeownerHubspotReadOnlyFunctionNames].sort(), ['homeowner-login']);
});

test('Write routes without read scope cannot reach HubSpot even with POST search', async () => {
  const old = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
  try {
    await assert.rejects(
      () => hubspotFetch('https://api.hubapi.com/crm/v3/objects/contacts/search', { method: 'POST', body: '{}' }),
      /Customer actions are disabled/,
    );
  } finally {
    if (old === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = old;
  }
});