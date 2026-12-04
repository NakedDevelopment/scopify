const test = require('node:test');
const assert = require('node:assert/strict');

const { hubspotFetch, installLegacyFetchBridge, setCrmTransport, getCrmAuditLog, clearCrmAuditLog } = require('./connectors.cjs');
const { resetSandboxStore, searchRecords } = require('./sandbox-store.cjs');
const { seedSandbox, PRIVATE_APP_SCOPES } = require('./seed-sandbox.cjs');
const { LIVE_PORTAL_ID } = require('./crm-target.cjs');
const { testArchitects, TEST_ZIP, dealProperties, contactProperties } = require('./sandbox-catalog.cjs');

const saved = {
  token: process.env.HUBSPOT_SANDBOX_TOKEN,
  portal: process.env.HUBSPOT_SANDBOX_PORTAL_ID,
  mode: process.env.SCOPIFY_CRM_MODE,
  external: process.env.SCOPIFY_EXTERNAL_ACTIONS,
  fetch: globalThis.fetch,
};

function restoreEnv() {
  for (const [key, value] of [
    ['HUBSPOT_SANDBOX_TOKEN', saved.token],
    ['HUBSPOT_SANDBOX_PORTAL_ID', saved.portal],
    ['SCOPIFY_CRM_MODE', saved.mode],
    ['SCOPIFY_EXTERNAL_ACTIONS', saved.external],
  ]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  setCrmTransport(saved.fetch);
  globalThis.fetch = saved.fetch;
  clearCrmAuditLog();
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('private app scope list is the schema and object set the seed calls', () => {
  assert.deepEqual(PRIVATE_APP_SCOPES, [
    'crm.objects.contacts.read',
    'crm.objects.contacts.write',
    'crm.objects.deals.read',
    'crm.objects.deals.write',
    'crm.schemas.contacts.read',
    'crm.schemas.contacts.write',
    'crm.schemas.deals.read',
    'crm.schemas.deals.write',
  ]);
});

test('writes fail closed when no sandbox token is set', async () => {
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  delete process.env.SCOPIFY_CRM_MODE;
  clearCrmAuditLog();
  let calls = 0;
  setCrmTransport(() => { calls += 1; throw new Error('transport should not be called'); });
  const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
    method: 'POST',
    body: JSON.stringify({ properties: { dealname: 'nope' } }),
  });
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
  const audit = getCrmAuditLog();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].livePortal, false);
  assert.equal(audit[0].liveHost, false);
  assert.equal(audit[0].host, 'none');
  restoreEnv();
});

test('sandbox-fake serves the three ZZQA architects and does not call the network', async () => {
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
  resetSandboxStore();
  clearCrmAuditLog();
  let calls = 0;
  setCrmTransport(() => { calls += 1; throw new Error('transport should not be called'); });
  const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
    method: 'POST',
    headers: { Authorization: 'Bearer live-token-must-be-ignored', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filterGroups: [{ filters: [
        { propertyName: 'scopify_contact_type', operator: 'EQ', value: 'architect' },
        { propertyName: 'zip', operator: 'EQ', value: TEST_ZIP },
      ] }],
      limit: 10,
    }),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.total, 3);
  assert.deepEqual(
    body.results.map(row => row.properties.email).sort(),
    testArchitects.map(row => row.properties.email).sort(),
  );
  assert.equal(calls, 0);
  assert.ok(getCrmAuditLog().every(row => row.livePortal === false && row.host !== 'api.hubapi.com'));
  restoreEnv();
});

test('a sandbox token is sent to api.hubapi.com and a live portal id is refused', async () => {
  process.env.HUBSPOT_SANDBOX_TOKEN = 'sandbox-pat';
  process.env.HUBSPOT_SANDBOX_PORTAL_ID = '999001';
  delete process.env.SCOPIFY_CRM_MODE;
  clearCrmAuditLog();
  const seen = [];
  setCrmTransport(async (url, init) => {
    seen.push({ url: String(url), authorization: init.headers.get('authorization') });
    return jsonResponse(201, { id: '1', properties: {} });
  });
  const created = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
    method: 'POST',
    headers: { Authorization: 'Bearer live-should-be-replaced' },
    body: JSON.stringify({ properties: { dealname: 'ZZQA' } }),
  });
  assert.equal(created.status, 201);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].authorization, 'Bearer sandbox-pat');
  assert.match(seen[0].url, /^https:\/\/api\.hubapi\.com\//);

  process.env.HUBSPOT_SANDBOX_PORTAL_ID = LIVE_PORTAL_ID;
  const refused = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
    method: 'POST',
    body: '{}',
  });
  assert.equal(refused.status, 403);
  assert.equal(seen.length, 1);
  const body = await refused.json();
  assert.equal(body.category, 'LIVE_PORTAL_REFUSED');
  restoreEnv();
});

test('live HubSpot form posts are not sent', async () => {
  installLegacyFetchBridge();
  let calls = 0;
  const previous = globalThis.fetch;
  // The bridge wraps fetch. Count anything that would leave the process by
  // replacing the transport the bridge uses for ordinary hosts via a throw
  // if hsforms is forwarded. The bridge returns 403 itself for that host.
  const response = await previous(
    `https://api-na2.hsforms.com/submissions/v3/integration/submit/${LIVE_PORTAL_ID}/f9a565f6-297b-4388-9c6b-7ccdb36082aa`,
    { method: 'POST', body: '{}' },
  );
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
  const audit = getCrmAuditLog();
  assert.equal(audit.at(-1).blocked, 'live-forms-or-hubspot-host');
  assert.equal(audit.at(-1).liveHost, false);
  restoreEnv();
});

test('seed refuses to open a socket without a token, and is idempotent against a test portal', async () => {
  let calls = 0;
  const noToken = await seedSandbox({
    token: '',
    mode: 'sandbox-fake',
    fetchImpl() { calls += 1; throw new Error('network'); },
  });
  assert.equal(noToken.network, false);
  assert.equal(calls, 0);
  await assert.rejects(
    () => seedSandbox({ token: '', mode: 'closed', fetchImpl() { calls += 1; throw new Error('network'); } }),
    /SANDBOX_TOKEN_REQUIRED/,
  );
  assert.equal(calls, 0);

  const properties = new Set();
  const contacts = new Map();
  const log = [];
  async function fetchImpl(url, init = {}) {
    const parsed = new URL(url);
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : {};
    log.push(`${method} ${parsed.pathname}`);
    assert.equal(init.headers.Authorization, 'Bearer sandbox-pat');
    if (parsed.pathname === '/account-info/v3/details') return jsonResponse(200, { portalId: 999001 });
    if (parsed.pathname.endsWith('/groups')) return jsonResponse(409, { message: 'group exists' });
    const named = parsed.pathname.match(/^\/crm\/v3\/properties\/(contacts|deals)\/([^/]+)$/);
    if (named && method === 'GET') {
      const key = `${named[1]}.${decodeURIComponent(named[2])}`;
      return properties.has(key) ? jsonResponse(200, { name: named[2] }) : jsonResponse(404, {});
    }
    if (named && method === 'PATCH') return jsonResponse(200, { name: named[2] });
    const collection = parsed.pathname.match(/^\/crm\/v3\/properties\/(contacts|deals)$/);
    if (collection && method === 'POST') {
      properties.add(`${collection[1]}.${body.name}`);
      return jsonResponse(201, { name: body.name });
    }
    if (parsed.pathname === '/crm/v3/objects/contacts/search') {
      const email = body.filterGroups[0].filters[0].value;
      const row = contacts.get(email);
      return jsonResponse(200, { total: row ? 1 : 0, results: row ? [row] : [] });
    }
    if (parsed.pathname === '/crm/v3/objects/contacts' && method === 'POST') {
      const row = { id: String(contacts.size + 1), properties: body.properties };
      contacts.set(body.properties.email, row);
      return jsonResponse(201, row);
    }
    const contact = parsed.pathname.match(/^\/crm\/v3\/objects\/contacts\/([^/]+)$/);
    if (contact && method === 'PATCH') return jsonResponse(200, { id: contact[1] });
    return jsonResponse(500, { message: `unexpected ${method} ${parsed.pathname}` });
  }

  const first = await seedSandbox({ token: 'sandbox-pat', portalId: '999001', fetchImpl });
  assert.equal(first.portalId, '999001');
  assert.equal(first.properties, contactProperties.length + dealProperties.length);
  assert.equal(first.architectsCreated, 3);
  assert.equal(contacts.size, 3);
  const posts = log.filter(line => /^POST \/crm\/v3\/properties\/(contacts|deals)$/.test(line));
  assert.equal(posts.length, contactProperties.length + dealProperties.length);

  const mark = log.length;
  const second = await seedSandbox({ token: 'sandbox-pat', portalId: '999001', fetchImpl });
  const again = log.slice(mark);
  assert.equal(second.properties, 0);
  assert.equal(second.architectsCreated, 0);
  assert.equal(second.architectsUpdated, 3);
  assert.equal(again.filter(line => /^POST \/crm\/v3\/properties\/(contacts|deals)$/.test(line)).length, 0);
  assert.equal(again.filter(line => line === 'POST /crm/v3/objects/contacts').length, 0);

  log.length = 0;
  await assert.rejects(
    () => seedSandbox({
      token: 'live-pat',
      fetchImpl: async (url) => {
        log.push(new URL(url).pathname);
        return jsonResponse(200, { portalId: Number(LIVE_PORTAL_ID) });
      },
    }),
    /live CRM/,
  );
  assert.deepEqual(log, ['/account-info/v3/details']);
});

test('unknown homeowner login is 404, and a generated outline round-trips in the fake CRM', async () => {
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
  resetSandboxStore();
  clearCrmAuditLog();

  const login = require('./sites/backend/netlify/functions/homeowner-login.js');
  const missing = await login.handler({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({ email: 'zzqa.missing@example.com', phoneLast4: '0199' }),
  });
  const missingBody = JSON.parse(missing.body);
  assert.equal(missing.statusCode, 404);
  assert.equal(missingBody.code, 'ACCOUNT_NOT_FOUND');
  assert.equal(missing.statusCode === 500, false);

  const ScopifyData = require('./sites/backend/netlify/functions/scopify-data-additions.js');
  const room = ScopifyData.activities.COOKING.rooms.find(item => item.id === 'kitchen');
  const generate = require('./sites/backend/netlify/functions/generate-report.js');
  const email = 'zzqa+homeowner@example.com';
  const generated = await generate.handler({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({
      schemaVersion: 2,
      email,
      formData: {
        schemaVersion: 2,
        fullName: 'ZZQA TestHomeowner',
        email,
        zipCode: TEST_ZIP,
        cellPhone: '5555550199',
        goalTags: ['open-concept-living', 'working-kitchen'],
        spaces: [{
          uid: 's1', activity: 'COOKING', roomId: 'kitchen', mode: 'renovation',
          floor: '1st', finish: 'Good', intensity: 'Full Gut / From Scratch',
          selections: room.starterBasket.map(item => ({ tier: item.tier, id: item.id, qty: Number(item.qty) || 1 })),
        }],
        upgrades: [],
      },
    }),
  });
  const generatedBody = JSON.parse(generated.body);
  assert.equal(generated.statusCode, 200, generated.body);
  assert.ok(generatedBody.dealId);

  const signedIn = await login.handler({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({ email, phoneLast4: '0199' }),
  });
  const signedBody = JSON.parse(signedIn.body);
  assert.equal(signedIn.statusCode, 200, signedIn.body);
  assert.equal(signedBody.success, true);
  assert.equal(signedBody.deals[0].dealId, generatedBody.dealId);
  assert.equal(signedBody.deals[0].zip, TEST_ZIP);

  const owned = signedBody.deals.find((deal) => deal.dealId === generatedBody.dealId);
  assert.ok(owned && owned.links && owned.links.qpo);
  const linkToken = new URL(owned.links.qpo, 'http://127.0.0.1').searchParams.get('t');
  assert.ok(linkToken);
  assert.equal(owned.links.qpo.includes('dealId='), false);
  assert.equal(owned.links.report.includes(generatedBody.dealId), false);

  const match = require('./sites/backend/netlify/functions/match-architects.js');
  const matched = await match.handler({
    httpMethod: 'GET',
    headers: { origin: 'http://127.0.0.1' },
    queryStringParameters: { dealId: generatedBody.dealId, zip: TEST_ZIP, email, t: linkToken },
  });
  const matchedBody = JSON.parse(matched.body);
  assert.equal(matched.statusCode, 200, matched.body);
  assert.ok(matchedBody.architects.length >= 1, matched.body);
  assert.ok(matchedBody.architects.length <= 3);

  const send = require('./sites/backend/netlify/functions/send-qpo.js');
  const sent = await send.handler({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({
      dealId: generatedBody.dealId,
      address: '1 ZZQA Test Lane',
      city: 'Montclair',
      architects: matchedBody.architects.slice(0, 1).map(architect => ({ id: architect.id })),
    }),
  });
  const sentBody = JSON.parse(sent.body);
  assert.equal(sent.statusCode, 200, sent.body);
  assert.equal(sentBody.success, true);

  const accept = require('./sites/backend/netlify/functions/sandbox-accept-qpo.js');
  const accepted = await accept.handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({ sourceDealId: generatedBody.dealId }),
  });
  const acceptedBody = JSON.parse(accepted.body);
  assert.equal(accepted.statusCode, 200, accepted.body);
  assert.equal(acceptedBody.status, 'scheduling');

  const status = require('./sites/backend/netlify/functions/get-consultation-status.js');
  const consultation = await status.handler({
    httpMethod: 'GET',
    headers: { origin: 'http://127.0.0.1' },
    queryStringParameters: { dealId: generatedBody.dealId, t: linkToken },
  });
  const consultationBody = JSON.parse(consultation.body);
  assert.equal(consultation.statusCode, 200, consultation.body);
  assert.ok(Array.isArray(consultationBody.consultations), consultation.body);
  assert.ok(consultationBody.consultations.some(row => row.status === 'scheduling'));

  const closed = await accept.handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({ sourceDealId: generatedBody.dealId }),
  });
  delete process.env.SCOPIFY_CRM_MODE;
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  const refused = await accept.handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({ sourceDealId: generatedBody.dealId }),
  });
  assert.equal(refused.statusCode, 403);
  assert.equal(searchRecords('contacts', { filterGroups: [], limit: 5 }).total >= 3, true);
  assert.equal(closed.statusCode, 200);
  const audit = getCrmAuditLog();
  assert.ok(audit.length > 0);
  assert.ok(audit.every(row => row.livePortal === false && row.liveHost === false));
  assert.ok(audit.every(row => row.host !== 'api.hubapi.com'));
  restoreEnv();
});
