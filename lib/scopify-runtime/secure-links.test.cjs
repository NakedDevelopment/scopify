const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
delete process.env.HUBSPOT_SANDBOX_TOKEN;
delete process.env.HUBSPOT_ACCESS_TOKEN;
delete process.env.HUBSPOT_TOKEN;

require('./connectors.cjs').installLegacyFetchBridge();
const { clearCrmAuditLog, getCrmAuditLog, LIVE_PORTAL_ID } = require('./crm-target.cjs');
const { resetSandboxStore } = require('./sandbox-store.cjs');
const {
  mintLink, openLink, homeownerSurfaceLinks, architectPath, NONCE_BYTES, architectLinkOpensGate,
} = require('./access-links.cjs');
const { previewGuard } = require('./shim.cjs');

const HOMEOWNER = 'zzqa+homeowner@example.com';
const OTHER = 'zzqa+other@example.com';
const NORTH = 'zzqa.architect.north@example.com';
const SOUTH = 'zzqa.architect.south@example.com';

function tokenOf(url) {
  return new URL(url, 'http://127.0.0.1').searchParams.get('t');
}

function noProjectLeak(body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  assert.equal(text.includes('1 ZZQA Test Lane'), false);
  assert.equal(text.includes('9 Other Lane'), false);
  assert.equal(text.includes(HOMEOWNER), false);
  assert.equal(text.includes(OTHER), false);
  assert.equal(text.includes('212245'), false);
}

test('homeowner login is GET-only, rejects bad credentials, and works with no HubSpot token', async () => {
  resetSandboxStore();
  clearCrmAuditLog();
  const login = require('./sites/backend/netlify/functions/homeowner-login.js');
  const event = (email, phoneLast4) => ({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({ email, phoneLast4 }),
  });

  const unknown = await login.handler(event('nobody@example.com', '0199'));
  const unknownBody = JSON.parse(unknown.body);
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknownBody.code, 'ACCOUNT_NOT_FOUND');
  assert.equal(unknownBody.deals, undefined);
  noProjectLeak(unknown.body);

  clearCrmAuditLog();
  const wrong = await login.handler(event(HOMEOWNER, '0000'));
  const wrongBody = JSON.parse(wrong.body);
  assert.equal(wrong.statusCode, 401);
  assert.ok(wrongBody.error);
  assert.equal(wrongBody.deals, undefined);
  noProjectLeak(wrong.body);
  assert.ok(getCrmAuditLog().every((row) => row.method === 'GET'));
  assert.equal(getCrmAuditLog().some((row) => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(row.method)), false);

  clearCrmAuditLog();
  const ok = await login.handler(event(HOMEOWNER, '0199'));
  const body = JSON.parse(ok.body);
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(body.success, true);
  assert.equal(body.deals.length, 1);
  assert.equal(body.deals[0].address, '1 ZZQA Test Lane');
  assert.equal(body.deals.some((deal) => deal.address === '9 Other Lane'), false);
  for (const link of Object.values(body.deals[0].links)) {
    assert.equal(link.includes('dealId='), false);
    assert.equal(link.includes(body.deals[0].dealId), false);
    assert.equal(link.includes('example.com'), false);
    assert.ok(tokenOf(link).length >= 40);
  }
  const methods = getCrmAuditLog().map((row) => row.method);
  assert.ok(methods.length > 0);
  assert.deepEqual(methods.filter((method) => method !== 'GET'), []);
  assert.equal(methods.some((method) => ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)), false);
  assert.ok(getCrmAuditLog().every((row) => row.livePortal === false));
  assert.equal(String(LIVE_PORTAL_ID), '242039746');
});

test('homeowner links reject tampered, expired, mismatched, and raw deal ids', async () => {
  resetSandboxStore();
  const qpo = require('./sites/backend/netlify/functions/get-qpo.js');
  const booking = require('./sites/backend/netlify/functions/get-consultation-status.js');
  const contract = require('./sites/backend/netlify/functions/get-contract.js');
  const links = homeownerSurfaceLinks({ dealId: 'zzqa-deal-home', email: HOMEOWNER });
  const token = tokenOf(links.report);
  const other = tokenOf(homeownerSurfaceLinks({ dealId: 'zzqa-deal-other', email: OTHER }).report);

  const opened = await qpo.handler({ httpMethod: 'GET', queryStringParameters: { t: token } });
  const openedBody = JSON.parse(opened.body);
  assert.equal(opened.statusCode, 200, opened.body);
  assert.equal(openedBody.properties.qpo_homeowner_address, '1 ZZQA Test Lane');
  assert.equal(openedBody.dealId, 'zzqa-deal-home');

  const raw = await qpo.handler({ httpMethod: 'GET', queryStringParameters: { dealId: 'zzqa-deal-home' } });
  assert.equal(raw.statusCode, 404);
  assert.equal(JSON.parse(raw.body).code, 'LINK_REQUIRED');
  noProjectLeak(raw.body);

  const tampered = token.slice(0, -6) + (token.endsWith('aaaaaa') ? 'bbbbbb' : 'aaaaaa');
  const bad = await qpo.handler({ httpMethod: 'GET', queryStringParameters: { t: tampered } });
  assert.equal(bad.statusCode, 401);
  assert.equal(JSON.parse(bad.body).code, 'LINK_DENIED');
  noProjectLeak(bad.body);

  const expiredToken = mintLink({
    aud: 'homeowner', purpose: 'report', dealId: 'zzqa-deal-home', email: HOMEOWNER, ttlSec: -30,
  });
  const expired = await qpo.handler({ httpMethod: 'GET', queryStringParameters: { t: expiredToken } });
  assert.equal(expired.statusCode, 401);
  assert.equal(JSON.parse(expired.body).code, 'LINK_EXPIRED');
  noProjectLeak(expired.body);

  const mismatch = await qpo.handler({
    httpMethod: 'GET',
    queryStringParameters: { t: other, dealId: 'zzqa-deal-home' },
  });
  assert.equal(mismatch.statusCode, 403);
  assert.equal(JSON.parse(mismatch.body).code, 'LINK_MISMATCH');
  noProjectLeak(mismatch.body);

  const bookingRaw = await booking.handler({ httpMethod: 'GET', queryStringParameters: { dealId: 'zzqa-deal-home' } });
  assert.equal(bookingRaw.statusCode, 404);
  noProjectLeak(bookingRaw.body);

  const contractRaw = await contract.handler({
    httpMethod: 'POST',
    body: JSON.stringify({ dealId: 'zzqa-lead-north', mode: 'homeowner', email: HOMEOWNER, phoneLast4: '0199' }),
  });
  assert.ok([401, 403, 404].includes(contractRaw.statusCode));
  noProjectLeak(contractRaw.body);

  assert.equal(NONCE_BYTES * 8 >= 128, true);
  assert.equal(openLink('1').ok, false);
  assert.equal(openLink(HOMEOWNER).ok, false);
  assert.equal(openLink('zzqa-deal-home').ok, false);
});

test('an architect token only opens leads matched to that architect', async () => {
  resetSandboxStore();
  const list = require('./sites/architect/netlify/functions/get-qpos.js');
  const detail = require('./sites/architect/netlify/functions/get-qpo-detail.js');
  const northUrl = architectPath('inbox', { email: NORTH, dealId: '*' });
  const southUrl = architectPath('lead', { email: SOUTH, dealId: 'zzqa-lead-south' });
  const northToken = tokenOf(northUrl);
  const southToken = tokenOf(southUrl);
  assert.equal(northUrl.includes('dealId='), false);
  assert.equal(northUrl.includes(NORTH), false);

  const north = await list.handler({
    httpMethod: 'GET',
    queryStringParameters: { t: northToken, email: SOUTH },
  });
  const northBody = JSON.parse(north.body);
  assert.equal(north.statusCode, 200, north.body);
  assert.ok(northBody.qpos.some((row) => row.id === 'zzqa-lead-north'));
  assert.equal(northBody.qpos.some((row) => row.id === 'zzqa-lead-south'), false);
  assert.equal(JSON.stringify(northBody).includes('9 Other Lane'), false);
  assert.equal(JSON.stringify(northBody).includes(OTHER), false);

  const crossed = await detail.handler({
    httpMethod: 'GET',
    queryStringParameters: { t: southToken, dealId: 'zzqa-lead-north', email: SOUTH },
  });
  assert.equal(crossed.statusCode, 403);
  assert.equal(JSON.parse(crossed.body).code, 'LINK_MISMATCH');
  noProjectLeak(crossed.body);

  const raw = await detail.handler({
    httpMethod: 'GET',
    queryStringParameters: { dealId: 'zzqa-lead-north', email: NORTH },
  });
  assert.ok([401, 404].includes(raw.statusCode));
  noProjectLeak(raw.body);

  const req = { query: { t: northToken }, get() { return undefined; } };
  assert.equal(architectLinkOpensGate('get-qpos', req), true);
  assert.equal(architectLinkOpensGate('get-qpos', { query: { t: 'nope' } }), false);
  let passed = false;
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(body) { this.body = body; return this; },
  };
  previewGuard('get-qpos', req, res, () => { passed = true; });
  assert.equal(passed, true);
  passed = false;
  previewGuard('get-qpos', { query: {}, get() { return undefined; } }, res, () => { passed = true; });
  assert.equal(passed, false);
  assert.equal(res.statusCode, 401);
});
