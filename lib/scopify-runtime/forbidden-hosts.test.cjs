const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {
  hostIsForbidden,
  assertHubspotApiUrl,
  assertRemoteUrlAllowed,
  assertAllowedBase,
} = require('./forbidden-hosts.cjs');

const repo = path.join(__dirname, '../..');

const FORBIDDEN = [
  'https://app.scopifyapp.com',
  'https://os.scopifyapp.com',
  'https://img.scopifyapp.com',
  'https://beta.scopifyapp.com',
  'https://sweebearchitecture.com',
  'https://example.netlify.app',
  'https://pre-alpha-scopify-backend.netlify.app',
];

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

test('smoke and parity guards refuse production and netlify hosts', () => {
  for (const base of FORBIDDEN) {
    assert.throws(() => assertAllowedBase(base), err => err.code === 'FORBIDDEN_HOST');
  }
  const local = assertAllowedBase('http://127.0.0.1:4173');
  assert.equal(local.hostname, '127.0.0.1');
  assert.equal(assertAllowedBase('https://scopify-starter.replit.app').hostname, 'scopify-starter.replit.app');
  assert.equal(assertAllowedBase('https://scopify-scopify.replit.app').hostname, 'scopify-scopify.replit.app');
  assert.throws(() => assertAllowedBase('https://example.com'), /Refusing host/);

  const script = path.join(__dirname, '../../scripts/smoke-cutover.mjs');
  for (const base of FORBIDDEN) {
    const result = spawnSync(process.execPath, [script, base], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, base);
    assert.match(result.stderr + result.stdout, /Refusing host/);
  }
});

test('committed safety defaults are unchanged', () => {
  const example = fs.readFileSync(path.join(__dirname, 'sites/backend/.env.example'), 'utf8');
  assert.match(example, /^STRIPE_MODE=test$/m);
  assert.match(example, /^DISABLE_CRON=1\s/m);
  assert.match(example, /^SCOPIFY_EXTERNAL_ACTIONS=disabled$/m);
  assert.match(example, /^SCOPIFY_CUSTOMER_ROUTES=closed/m);
  assert.match(example, /^SCOPIFY_MAILER=outbox/m);
  const replit = fs.readFileSync(path.join(__dirname, '../../replit.md'), 'utf8');
  assert.match(replit, /SCOPIFY_EXTERNAL_ACTIONS=disabled/);
  assert.match(replit, /DISABLE_CRON=1/);
  assert.match(replit, /STRIPE_MODE=test/);
  assert.equal(example.includes('SCOPIFY_MAINTENANCE=on'), false);
});
