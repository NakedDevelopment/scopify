const test = require('node:test');
const assert = require('node:assert/strict');
const { requestContext } = require('./urls.cjs');
const { hubspotFetch } = require('./connectors.cjs');

test('HubSpot fetch is blocked when customer actions are disabled and no homeowner context', async () => {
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

test('Homeowner phone-auth request scope may reach HubSpot connector while migration-safe', async () => {
  const old = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
  try {
    let message = '';
    await requestContext.run({ kind: 'backend', origin: 'http://127.0.0.1', allowHomeownerHubspot: true }, async () => {
      try {
        await hubspotFetch('https://api.hubapi.com/crm/v3/objects/contacts/search', { method: 'POST', body: '{}' });
      } catch (error) {
        message = error.message;
      }
    });
    assert.notEqual(message, 'Customer actions are disabled until the Scopify test account is confirmed.');
  } finally {
    if (old === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = old;
  }
});