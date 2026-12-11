const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
process.env.SCOPIFY_CUSTOMER_ROUTES = 'sandbox';
process.env.CLERK_PUBLISHABLE_KEY = process.env.CLERK_PUBLISHABLE_KEY || 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA';
delete process.env.HUBSPOT_SANDBOX_TOKEN;
delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
delete process.env.HUBSPOT_ACCESS_TOKEN;
delete process.env.HUBSPOT_TOKEN;

const {
  CLASSES, FUNCTION_CLASS, PATH_CLASS, SANDBOX_PORTAL_ID,
  customerRoutesMode, sandboxCustomerRoutesAllowed, policyForFunction, policyForPath,
  clearRouteRefusals, getRouteRefusals,
} = require('./route-policy.cjs');
const { loadFunctions, previewGuard } = require('./shim.cjs');
const { mintLink } = require('./access-links.cjs');
const { LIVE_PORTAL_ID } = require('./crm-target.cjs');

const root = path.join(__dirname, '../..');
const HOMEOWNER = 'zzqa+homeowner@example.com';
const OTHER = 'zzqa+other@example.com';
const NORTH = 'zzqa.architect.north@example.com';
const SOUTH = 'zzqa.architect.south@example.com';
const LEAKS = ['1 ZZQA Test Lane', '9 Other Lane', HOMEOWNER, OTHER, '212245', SOUTH];

function noProjectFields(body) {
  for (const leak of LEAKS) assert.equal(body.includes(leak), false, leak);
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function request(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function mountedRoutes() {
  const services = [
    ['architect', path.join(__dirname, 'sites/architect/netlify/functions'), ['/architect']],
    ['backend', path.join(__dirname, 'sites/backend/netlify/functions'), ['', '/backend']],
  ];
  const routes = [];
  for (const [service, dir, prefixes] of services) {
    const loaded = await loadFunctions(dir);
    for (const fn of Object.values(loaded.functions)) {
      const tails = [`/.netlify/functions/${fn.name}`, `/api/${fn.name}`, ...[].concat(fn.config.path || [])];
      for (const prefix of prefixes) {
        for (const tail of tails) routes.push({ service, name: fn.name, path: `${prefix}${tail}` });
      }
    }
  }
  return routes;
}

test.describe('route policy', { concurrency: false }, () => {
  let backendServer;
  let architectServer;
  let backendPort;
  let architectPort;

  test.before(async () => {
    const { createBackendApp, createArchitectApp } = require('./index.cjs');
    backendServer = await listen(await createBackendApp());
    architectServer = await listen(await createArchitectApp());
    backendPort = backendServer.address().port;
    architectPort = architectServer.address().port;
  });

  test.after(async () => {
    await new Promise((resolve) => backendServer.close(resolve));
    await new Promise((resolve) => architectServer.close(resolve));
  });

  test('every mounted route has a policy entry and an unknown route does not', async () => {
    const routes = await mountedRoutes();
    assert.ok(routes.length > 40, `expected the mounted function routes, saw ${routes.length}`);
    const names = new Set(routes.map((route) => route.name));
    for (const route of routes) {
      const policy = policyForPath(route.path);
      assert.ok(policy, route.path);
      assert.ok(CLASSES.includes(policy.class), route.path);
      assert.equal(policy.class, FUNCTION_CLASS[route.name], route.path);
    }
    for (const name of names) assert.ok(FUNCTION_CLASS[name], name);
    assert.equal(policyForFunction('not-a-real-route'), null);
    assert.equal(policyForPath('/api/not-a-real-route'), null);

    const index = fs.readFileSync(path.join(__dirname, 'index.cjs'), 'utf8');
    const homeowner = index.slice(index.indexOf('async function createHomeownerApp'), index.indexOf('async function createArchitectApp'));
    assert.equal(homeowner.includes('mountFunctions'), false);
    const homeServer = fs.readFileSync(path.join(root, 'artifacts/scopify-homeowner/server.mjs'), 'utf8');
    assert.equal(homeServer.includes('mountFunctions'), false);
    assert.equal(fs.readFileSync(path.join(root, 'artifacts/scopify-architect/server.mjs'), 'utf8').includes('createArchitectApp'), true);
    assert.equal(fs.readFileSync(path.join(root, 'artifacts/api-server/server.mjs'), 'utf8').includes('createBackendApp'), true);
  });

  test('image and webhook paths stay classified, and signature handlers are mounted by function name', async () => {
    assert.equal(policyForFunction('serve-image').class, 'public');
    assert.equal(policyForPath('/img/:contactId/:file').class, 'public');
    assert.equal(policyForPath('/backend/img/:contactId/:file').class, 'public');
    assert.equal(PATH_CLASS['/api/stripe/webhook'], 'webhook');
    assert.equal(PATH_CLASS['/api/daily/webhook'], 'webhook');
    assert.equal(policyForFunction('daily-webhook').class, 'webhook');
    assert.equal(policyForFunction('stripe-webhook').class, 'webhook');
    assert.equal(policyForFunction('architect-billing-webhook').class, 'webhook');
    const routes = await mountedRoutes();
    assert.equal(routes.some((route) => route.path === '/api/stripe/webhook'), false);
    assert.equal(routes.some((route) => route.path === '/api/daily/webhook'), false);
    assert.equal(routes.some((route) => route.name === 'stripe-webhook' && route.path === '/api/stripe-webhook'), true);
    assert.equal(routes.some((route) => route.name === 'daily-webhook' && route.path === '/api/daily-webhook'), true);
    assert.equal(fs.existsSync(path.join(__dirname, 'sites/backend/netlify/functions/stripe-webhook.js')), true);
    assert.equal(policyForPath('/backend/').class, 'public');
    assert.equal(policyForPath('/healthz').class, 'public');
  });

  test('sandbox token routes require the matching record', async () => {
    process.env.SCOPIFY_CUSTOMER_ROUTES = 'sandbox';
    process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
    delete process.env.HUBSPOT_SANDBOX_TOKEN;
    delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
    const { resetSandboxStore } = require('./sandbox-store.cjs');
    resetSandboxStore();

    const cases = [
      {
        port: () => backendPort,
        path: '/api/get-qpo',
        aud: 'homeowner',
        purpose: 'report',
        right: { dealId: 'zzqa-deal-home', email: HOMEOWNER },
        other: { dealId: 'zzqa-deal-other', email: OTHER },
        expectRight(body) {
          const parsed = JSON.parse(body);
          assert.equal(parsed.properties.qpo_homeowner_address, '1 ZZQA Test Lane');
        },
      },
      {
        port: () => backendPort,
        path: '/api/get-consultation-status',
        aud: 'homeowner',
        purpose: 'booking',
        right: { dealId: 'zzqa-deal-home', email: HOMEOWNER },
        other: { dealId: 'zzqa-deal-other', email: OTHER },
        expectRight(body) {
          assert.equal(JSON.parse(body).success, true);
        },
      },
      {
        port: () => architectPort,
        path: '/architect/api/get-qpos',
        aud: 'architect',
        purpose: 'lead',
        right: { dealId: 'zzqa-lead-north', email: NORTH },
        other: { dealId: 'zzqa-lead-south', email: SOUTH },
        expectRight(body) {
          const parsed = JSON.parse(body);
          assert.equal(parsed.qpos.some((row) => row.id === 'zzqa-lead-north'), true);
          assert.equal(parsed.qpos.some((row) => row.id === 'zzqa-lead-south'), false);
        },
      },
      {
        port: () => architectPort,
        path: '/architect/api/get-qpo-detail',
        aud: 'architect',
        purpose: 'lead',
        right: { dealId: 'zzqa-lead-north', email: NORTH },
        other: { dealId: 'zzqa-lead-south', email: SOUTH },
        expectRight(body) {
          const parsed = JSON.parse(body);
          assert.equal(parsed.properties.qpo_status, 'scheduling');
          assert.equal(parsed.properties.qpo_homeowner_address, '');
        },
      },
    ];

    for (const item of cases) {
      const none = await request(item.port(), item.path);
      assert.equal(none.status, 401, `${item.path} none ${none.body}`);
      noProjectFields(none.body);

      const otherToken = mintLink({ aud: item.aud, purpose: item.purpose, ...item.other });
      const crossed = await request(item.port(), `${item.path}?t=${encodeURIComponent(otherToken)}&dealId=${encodeURIComponent(item.right.dealId)}`);
      assert.ok(crossed.status === 403 || crossed.status === 404, `${item.path} cross ${crossed.status} ${crossed.body}`);
      noProjectFields(crossed.body);

      const rightToken = mintLink({ aud: item.aud, purpose: item.purpose, ...item.right });
      const ok = await request(item.port(), `${item.path}?t=${encodeURIComponent(rightToken)}&dealId=${encodeURIComponent(item.right.dealId)}`);
      assert.equal(ok.status, 200, `${item.path} right ${ok.body.slice(0, 400)}`);
      item.expectRight(ok.body);
    }
  });

  test('sandbox refuses a CRM that is not sandbox-fake or the sandbox portal, and live is not enabled', async () => {
    const token = mintLink({
      aud: 'homeowner', purpose: 'report', dealId: 'zzqa-deal-home', email: HOMEOWNER,
    });
    const url = `/api/get-qpo?t=${encodeURIComponent(token)}&dealId=zzqa-deal-home`;
    const saved = {
      routes: process.env.SCOPIFY_CUSTOMER_ROUTES,
      mode: process.env.SCOPIFY_CRM_MODE,
      token: process.env.HUBSPOT_SANDBOX_TOKEN,
      portal: process.env.HUBSPOT_SANDBOX_PORTAL_ID,
    };
    try {
      process.env.SCOPIFY_CUSTOMER_ROUTES = 'sandbox';
      const refusals = [
        { mode: 'closed', token: '', portal: '', label: 'crm-closed' },
        { mode: 'sandbox-fake', token: '', portal: LIVE_PORTAL_ID, label: 'live-portal' },
        { mode: 'sandbox-fake', token: 'sandbox-token-not-a-real-secret', portal: '', label: 'token-without-portal' },
        { mode: 'sandbox-fake', token: 'sandbox-token-not-a-real-secret', portal: '999000111', label: 'unknown-portal' },
        { mode: 'sandbox-fake', token: 'sandbox-token-not-a-real-secret', portal: LIVE_PORTAL_ID, label: 'live-with-token' },
      ];
      for (const item of refusals) {
        clearRouteRefusals();
        process.env.SCOPIFY_CRM_MODE = item.mode;
        if (item.token) process.env.HUBSPOT_SANDBOX_TOKEN = item.token;
        else delete process.env.HUBSPOT_SANDBOX_TOKEN;
        if (item.portal) process.env.HUBSPOT_SANDBOX_PORTAL_ID = item.portal;
        else delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
        const allowed = sandboxCustomerRoutesAllowed();
        assert.equal(allowed.ok, false, item.label);
        const result = await request(backendPort, url);
        assert.equal(result.status, 503, `${item.label} ${result.body}`);
        assert.equal(JSON.parse(result.body).code, 'MIGRATION_SAFE_MODE');
        noProjectFields(result.body);
        const logs = getRouteRefusals();
        assert.ok(logs.length >= 1, item.label);
        assert.match(logs[0].message, /not sandbox-fake or the sandbox portal/);
      }

      process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
      delete process.env.HUBSPOT_SANDBOX_TOKEN;
      process.env.HUBSPOT_SANDBOX_PORTAL_ID = SANDBOX_PORTAL_ID;
      assert.equal(sandboxCustomerRoutesAllowed().ok, true);

      process.env.SCOPIFY_CUSTOMER_ROUTES = 'live';
      assert.throws(() => customerRoutesMode(), /not enabled in this build/);
      assert.throws(() => previewGuard('get-qpo', { method: 'GET', query: {}, get() {} }, { status() { return this; }, json() {}, set() { return this; } }, () => {}), /not enabled in this build/);
      const { createHomeownerApp } = require('./index.cjs');
      await assert.rejects(() => createHomeownerApp(), /not enabled in this build/);
    } finally {
      process.env.SCOPIFY_CUSTOMER_ROUTES = saved.routes;
      process.env.SCOPIFY_CRM_MODE = saved.mode;
      if (saved.token === undefined) delete process.env.HUBSPOT_SANDBOX_TOKEN;
      else process.env.HUBSPOT_SANDBOX_TOKEN = saved.token;
      if (saved.portal === undefined) delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
      else process.env.HUBSPOT_SANDBOX_PORTAL_ID = saved.portal;
    }
  });

  test('unset or closed keeps the legacy gate, including the external-actions regression', () => {
    const saved = process.env.SCOPIFY_CUSTOMER_ROUTES;
    const external = process.env.SCOPIFY_EXTERNAL_ACTIONS;
    try {
      for (const value of [undefined, 'closed']) {
        if (value === undefined) delete process.env.SCOPIFY_CUSTOMER_ROUTES;
        else process.env.SCOPIFY_CUSTOMER_ROUTES = value;
        assert.equal(customerRoutesMode(), 'closed');
        const passed = { homeowner: false, multiplier: false };
        const res = () => ({
          statusCode: 200,
          status(code) { this.statusCode = code; return this; },
          set() { return this; },
          json(body) { this.body = body; return this; },
          send(body) { this.body = JSON.parse(body); return this; },
        });
        const home = res();
        previewGuard('homeowner-login', { get() { return undefined; }, query: {} }, home, () => { passed.homeowner = true; });
        assert.equal(passed.homeowner, true);
        const open = res();
        previewGuard('get-multiplier', { get() { return undefined; }, query: {}, method: 'GET' }, open, () => { passed.multiplier = true; });
        assert.equal(passed.multiplier, true);
        // A signed-in caller still gets MIGRATION_SAFE_MODE when the flag is
        // closed, including with SCOPIFY_EXTERNAL_ACTIONS=enabled. That
        // regression is auth.test.cjs, which does not boot Clerk first.
        // Here, confirm a non-bypass route is not passed through.
        process.env.SCOPIFY_EXTERNAL_ACTIONS = 'enabled';
        const blocked = res();
        let profilePassed = false;
        previewGuard('update-profile', {
          get() { return undefined; },
          query: {},
          method: 'GET',
        }, blocked, () => { profilePassed = true; });
        assert.equal(profilePassed, false);
        assert.ok(blocked.statusCode === 401 || blocked.statusCode === 503);
        process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
      }
    } finally {
      if (saved === undefined) delete process.env.SCOPIFY_CUSTOMER_ROUTES;
      else process.env.SCOPIFY_CUSTOMER_ROUTES = saved;
      if (external === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
      else process.env.SCOPIFY_EXTERNAL_ACTIONS = external;
    }
  });
});
