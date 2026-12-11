const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { hostIsForbidden, assertHubspotApiUrl, assertRemoteUrlAllowed } = require('./forbidden-hosts.cjs');

const repo = path.join(__dirname, '../..');

test('production hosts are refused and api.hubapi.com is the only HubSpot script host', () => {
  for (const host of [
    'app.scopifyapp.com',
    'os.scopifyapp.com',
    'img.scopifyapp.com',
    'beta.scopifyapp.com',
    'scopifyapp.com',
    'www.scopifyapp.com',
    'scopify.sweebearchitecture.com',
    'sweebearchitecture.com',
    'pre-alpha-scopify-backend.netlify.app',
    'app.netlify.com',
  ]) {
    assert.equal(hostIsForbidden(host), true, host);
    assert.throws(() => assertRemoteUrlAllowed(`https://${host}/path`), (error) => error.code === 'PRODUCTION_HOST_REFUSED');
  }
  assert.equal(hostIsForbidden('api.hubapi.com'), false);
  assert.equal(assertHubspotApiUrl('https://api.hubapi.com/crm/v3/objects/deals').hostname, 'api.hubapi.com');
  assert.throws(() => assertHubspotApiUrl('https://example.com/crm'), (error) => error.code === 'URL_REFUSED');
});

test('export script refuses a production URL before any HubSpot call', () => {
  const result = spawnSync(process.execPath, [
    path.join(repo, 'scripts/export-hubspot-readonly.mjs'),
    '--url', 'https://img.scopifyapp.com/img/1',
    '--portal', '248238808',
  ], {
    cwd: repo,
    env: { ...process.env, HUBSPOT_SANDBOX_TOKEN: 'not-a-real-token', HUBSPOT_SANDBOX_PORTAL_ID: '248238808' },
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /img\.scopifyapp\.com/);
});
