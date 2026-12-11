const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { spawn } = require('node:child_process');

const loaded = [];
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  loaded.push(request);
  return originalLoad.apply(this, arguments);
};

delete process.env.DATABASE_URL;
process.env.SCOPIFY_DB_MIRROR = 'off';
process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
delete process.env.HUBSPOT_SANDBOX_TOKEN;
delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;

const { createHomeownerApp, createArchitectApp, createBackendApp } = require('./index.cjs');
const { hubspotFetch } = require('./connectors.cjs');

const repo = path.join(__dirname, '../..');
const clerkKey = 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA';

function assertNoDbImport(where) {
  const hit = loaded.filter((request) => String(request).includes('@workspace/db'));
  assert.deepEqual(hit, [], where);
}

test('default servers do not import @workspace/db and boot without DATABASE_URL', async () => {
  for (const file of [
    'artifacts/scopify-homeowner/server.mjs',
    'artifacts/scopify-architect/server.mjs',
    'artifacts/api-server/server.mjs',
    'lib/scopify-runtime/index.cjs',
  ]) {
    const source = fs.readFileSync(path.join(repo, file), 'utf8');
    assert.equal(source.includes('@workspace/db'), false, file);
    assert.equal(source.includes('DATABASE_URL'), false, file);
  }
  assert.equal(process.env.DATABASE_URL, undefined);
  const home = await createHomeownerApp();
  const architect = await createArchitectApp();
  const backend = await createBackendApp();
  assertNoDbImport('after create');
  const homeServer = await listen(home);
  const archServer = await listen(architect);
  const apiServer = await listen(backend);
  try {
    const homeHealth = await fetch(`http://127.0.0.1:${homeServer.address().port}/healthz`);
    assert.equal(homeHealth.status, 200);
    const archHealth = await fetch(`http://127.0.0.1:${archServer.address().port}/architect/healthz`);
    assert.equal(archHealth.status, 200);
    const apiHealth = await fetch(`http://127.0.0.1:${apiServer.address().port}/healthz`);
    const body = await apiHealth.json();
    assert.equal(apiHealth.status, 200);
    assert.equal(body.database, 'off');
    assert.equal(body.crm.mode, 'sandbox-fake');
    assert.equal(JSON.stringify(body).includes('postgres://'), false);
    const page = await fetch(`http://127.0.0.1:${apiServer.address().port}/backend/`);
    const html = await page.text();
    assert.match(html, /id="database-mode">off</);
    assert.match(html, /sandbox-fake/);
    assert.equal(/postgres:\/\/|HUBSPOT_|sk_live_|sk_test_|Bearer /i.test(html), false);
  } finally {
    homeServer.close();
    archServer.close();
    apiServer.close();
  }
  assertNoDbImport('after requests');
});

test('mirror requested without DATABASE_URL still does not import @workspace/db', async () => {
  process.env.SCOPIFY_DB_MIRROR = 'on';
  delete process.env.DATABASE_URL;
  const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/contacts/zzqa%2Bhomeowner@example.com?idProperty=email', {
    method: 'GET',
  });
  assert.equal(response.status, 200);
  assertNoDbImport('mirror on, no database url');
  process.env.SCOPIFY_DB_MIRROR = 'off';
});

test('the three artifact servers boot with DATABASE_URL unset', async () => {
  const children = [
    start('artifacts/scopify-homeowner/server.mjs', 4181, '/healthz'),
    start('artifacts/scopify-architect/server.mjs', 4182, '/architect/healthz'),
    start('artifacts/api-server/server.mjs', 4183, '/healthz'),
  ];
  try {
    const results = await Promise.all(children.map((child) => child.ready));
    assert.deepEqual(results.map((result) => result.status), [200, 200, 200]);
    const backend = results[2].body;
    assert.equal(backend.database, 'off');
    assert.equal(backend.crm.mode, 'sandbox-fake');
  } finally {
    for (const child of children) child.proc.kill('SIGTERM');
  }
});

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function start(script, port, healthPath) {
  const proc = spawn(process.execPath, [path.join(repo, script)], {
    cwd: repo,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: '',
      SCOPIFY_DB_MIRROR: 'off',
      SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
      DISABLE_CRON: '1',
      STRIPE_MODE: 'test',
      SCOPIFY_CRM_MODE: 'sandbox-fake',
      HUBSPOT_SANDBOX_TOKEN: '',
      HUBSPOT_SANDBOX_PORTAL_ID: '',
      HUBSPOT_ACCESS_TOKEN: '',
      HUBSPOT_TOKEN: '',
      HUBSPOT_LIVE_READ_TOKEN: '',
      SCOPIFY_HUBSPOT_LIVE_READ: '',
      CLERK_PUBLISHABLE_KEY: clerkKey,
      VITE_CLERK_PUBLISHABLE_KEY: clerkKey,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  proc.stdout.on('data', (chunk) => { logs += chunk; });
  proc.stderr.on('data', (chunk) => { logs += chunk; });
  const ready = waitFor(port, healthPath, () => logs);
  return { proc, ready };
}

function waitFor(port, healthPath, logs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const probe = () => {
      fetch(`http://127.0.0.1:${port}${healthPath}`).then(async (response) => {
        const text = await response.text();
        let body = text;
        try { body = JSON.parse(text); } catch { /* html is fine */ }
        resolve({ status: response.status, body });
      }).catch(() => {
        if (Date.now() - started > 20000) reject(new Error(`port ${port} did not open\n${logs()}`));
        else setTimeout(probe, 200);
      });
    };
    probe();
  });
}
