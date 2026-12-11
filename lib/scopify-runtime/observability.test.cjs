const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.BLOBS_BACKEND = 'disk';
process.env.BLOBS_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'scopify-blobs-'));
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
delete process.env.HUBSPOT_SANDBOX_TOKEN;
delete process.env.HUBSPOT_ACCESS_TOKEN;
delete process.env.HUBSPOT_TOKEN;
delete process.env.SCOPIFY_MAINTENANCE;
delete process.env.SCOPIFY_SIMULATE_LOAD_FAILURE;

const observability = require('./observability.cjs');
const { createHomeownerApp, createBackendApp } = require('./index.cjs');
const { loadFunctions } = require('./shim.cjs');

function listen(app) {
  const server = http.createServer(app);
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function get(server, path, options) {
  const port = server.address().port;
  const response = await fetch('http://127.0.0.1:' + port + path, options);
  const text = await response.text();
  return { status: response.status, text, headers: response.headers };
}

test('health and ready JSON omit secrets and ready is 503 when a load failure is simulated', async () => {
  const secret = 'sk_test_should_not_leak_into_health';
  const live = 'sk_live_should_not_leak_into_health';
  process.env.STRIPE_SECRET_KEY = secret;
  process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_should_not_leak_into_health';
  process.env.SCOPIFY_LINK_SECRET = 'link-secret-should-not-leak';
  const loaded = {
    functions: { 'section-band': {}, 'get-qpo': {} },
    failures: [],
  };
  const app = express();
  app.use(express.json());
  app.use(observability.requestLogger);
  app.use(observability.metricsCounter);
  app.use(observability.maintenanceGate);
  observability.mountBackendOps(app, loaded);
  app.get('/customer', (req, res) => res.type('text').send('open'));
  const server = await listen(app);

  const health = await get(server, '/backend/health');
  assert.equal(health.status, 200);
  const body = JSON.parse(health.text);
  assert.equal(body.flags.SCOPIFY_EXTERNAL_ACTIONS, 'disabled');
  assert.equal(body.flags.DISABLE_CRON, '1');
  assert.equal(body.flags.STRIPE_MODE, 'test');
  assert.equal(body.modes.scheduler, 'off');
  assert.equal(body.modes.mailer, 'outbox');
  assert.equal(body.modes.customerRoutes, 'closed');
  assert.equal(body.modes.database, 'off');
  assert.equal(body.modes.stripeWebhookConfigured, false);
  assert.equal(body.modes.dailyWebhookConfigured, false);
  assert.equal(body.functions.loaded, 2);
  assert.equal(body.functions.failures, 0);
  assert.equal(body.maintenance, 'off');
  assert.equal(typeof body.sha, 'string');
  assert.equal(typeof body.uptimeSeconds, 'number');
  for (const needle of [secret, live, 'pk_test_should_not_leak', 'pk_live_', 'link-secret-should-not-leak', 'HUBSPOT_SANDBOX_TOKEN']) {
    assert.equal(health.text.includes(needle), false, needle);
  }

  const ready = await get(server, '/backend/ready');
  assert.equal(ready.status, 200);
  assert.deepEqual(JSON.parse(ready.text), { ready: true, functionLoadFailures: 0 });

  const failed = { functions: loaded.functions, failures: [{ file: 'simulated-load-failure.js', message: 'simulated' }] };
  const failApp = express();
  observability.mountBackendOps(failApp, failed);
  const alerts = [];
  const off = observability.registerAlertHook(event => alerts.push(event));
  const failServer = await listen(failApp);
  const notReady = await get(failServer, '/backend/ready');
  assert.equal(notReady.status, 503);
  assert.equal(JSON.parse(notReady.text).functionLoadFailures, 1);
  assert.equal(alerts.some(event => event.code === 'FUNCTION_LOAD_FAILURES' && event.channel === 'log'), true);
  assert.equal(JSON.stringify(alerts).includes('slack'), false);
  off();

  process.env.SCOPIFY_SIMULATE_LOAD_FAILURE = '1';
  const simulated = await loadFunctions(require('node:path').join(__dirname, 'sites/backend/netlify/functions'));
  delete process.env.SCOPIFY_SIMULATE_LOAD_FAILURE;
  assert.equal(simulated.failures.some(item => item.file === 'simulated-load-failure.js'), true);

  server.close();
  failServer.close();
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PUBLISHABLE_KEY;
  delete process.env.SCOPIFY_LINK_SECRET;
});

test('request log redacts the link token, email, and phone', async () => {
  const token = 'zzqa-secret-token-99';
  const email = 'zzqa+homeowner@example.com';
  const phone = '2015550199';
  const lines = [];
  observability.setLogCapture(line => lines.push(line));
  const app = express();
  app.use(express.json());
  app.use(observability.requestLogger);
  app.post('/echo', (req, res) => res.json({ ok: true }));
  const server = await listen(app);
  const response = await get(server, '/echo?t=' + token, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, phone: '(201) 555-0199', raw: phone }),
  });
  assert.equal(response.status, 200);
  assert.ok(response.headers.get('x-request-id'));
  const joined = lines.join('\n');
  assert.equal(joined.includes(token), false);
  assert.equal(joined.includes(email), false);
  assert.equal(joined.includes(phone), false);
  assert.equal(joined.includes('555-0199'), false);
  assert.match(joined, /\[redacted\]/);
  assert.match(joined, /\[redacted-email\]/);
  assert.match(joined, /\[redacted-phone\]/);
  assert.equal(observability.redactString('/img/8800000000001/hero.png'), '/img/8800000000001/hero.png');
  assert.equal(observability.redactString('4242424242424242').includes('4242424242424242'), false);
  assert.match(joined, /"requestId"/);
  observability.setLogCapture(null);
  server.close();
});

test('maintenance returns a friendly 503 on a customer route and 200 on health', async () => {
  process.env.SCOPIFY_MAINTENANCE = 'on';
  const home = await createHomeownerApp();
  const server = await listen(home);
  const page = await get(server, '/');
  assert.equal(page.status, 503);
  assert.match(page.text, /temporarily unavailable/i);

  const ops = express();
  ops.use(observability.maintenanceGate);
  observability.mountBackendOps(ops, { functions: { a: {} }, failures: [] });
  const opsServer = await listen(ops);
  const health = await get(opsServer, '/backend/health');
  assert.equal(health.status, 200);
  assert.equal(JSON.parse(health.text).maintenance, 'on');
  server.close();
  opsServer.close();
  delete process.env.SCOPIFY_MAINTENANCE;

  const open = await createHomeownerApp();
  const openServer = await listen(open);
  const normal = await get(openServer, '/');
  assert.equal(normal.status, 200);
  assert.equal(normal.text.includes('temporarily unavailable'), false);
  openServer.close();
});

test('backend health route is mounted and metrics count statuses', async () => {
  process.env.CLERK_PUBLISHABLE_KEY = process.env.CLERK_PUBLISHABLE_KEY || 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA';
  observability.resetMetrics();
  const app = await createBackendApp();
  const server = await listen(app);
  const health = await get(server, '/backend/health');
  assert.equal(health.status, 200);
  const body = JSON.parse(health.text);
  assert.equal(body.flags.SCOPIFY_EXTERNAL_ACTIONS, 'disabled');
  assert.equal(body.flags.STRIPE_MODE, 'test');
  assert.equal(body.modes.scheduler, 'off');
  assert.ok(body.functions.loaded > 0);
  const ready = await get(server, '/backend/ready');
  assert.equal(ready.status, body.functions.failures === 0 ? 200 : 503);
  const image = await get(server, '/img/zzqa-missing/hero.jpg');
  assert.equal(image.status, 404);
  const metrics = await get(server, '/backend/metrics');
  const counted = JSON.parse(metrics.text);
  assert.ok(counted.routes['GET /backend/health']['200'] >= 1);
  server.close();
});
