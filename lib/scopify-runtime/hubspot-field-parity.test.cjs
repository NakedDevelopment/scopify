const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkHubspotFields } = require('./hubspot-field-check.cjs');
const { exportHubspotReadonly } = require('./hubspot-export.cjs');

const repo = path.join(__dirname, '../..');

function tempOut(name) {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-parity-')), name);
}

test('field check refuses portal 242039746 and any other non-sandbox id before fetch', async () => {
  let calls = 0;
  const fetch = () => { calls += 1; throw new Error('fetch should not run'); };
  await assert.rejects(
    () => checkHubspotFields({ portalId: '242039746', token: 'sandbox-token', fetch, outPath: tempOut('a.md') }),
    /242039746/,
  );
  await assert.rejects(
    () => checkHubspotFields({ portalId: '999000111', token: 'sandbox-token', fetch, outPath: tempOut('b.md') }),
    /999000111/,
  );
  const previous = process.env.HUBSPOT_SANDBOX_PORTAL_ID;
  process.env.HUBSPOT_SANDBOX_PORTAL_ID = '242039746';
  await assert.rejects(
    () => checkHubspotFields({ token: 'sandbox-token', fetch, outPath: tempOut('c.md') }),
    /242039746/,
  );
  if (previous === undefined) delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
  else process.env.HUBSPOT_SANDBOX_PORTAL_ID = previous;
  assert.equal(calls, 0);
});

test('field check against portal 248238808 is GET /crm/v3/properties only', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url: String(url), method: String(init.method || 'GET').toUpperCase() });
    if (String(init.method || 'GET').toUpperCase() !== 'GET') {
      throw new Error('non-GET');
    }
    const object = String(url).includes('/contacts') ? 'contacts' : 'deals';
    return new Response(JSON.stringify({ results: [{ name: object === 'contacts' ? 'email' : 'dealname' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const outPath = tempOut('parity.md');
  const result = await checkHubspotFields({
    portalId: '248238808',
    token: 'sandbox-token',
    fetch,
    outPath,
  });
  assert.deepEqual(seen.map((row) => row.method), ['GET', 'GET']);
  assert.deepEqual(seen.map((row) => new URL(row.url).pathname), [
    '/crm/v3/properties/contacts',
    '/crm/v3/properties/deals',
  ]);
  assert.match(result.markdown, /### Matched/);
  assert.match(result.markdown, /### Missing/);
  assert.match(result.markdown, /### Extra/);
  assert.equal(result.markdown.includes('skipped: no sandbox token'), false);
});

test('field check without a sandbox token uses the catalog fixture', async () => {
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
  const outPath = path.join(repo, 'docs/qa/hubspot-field-parity.md');
  let calls = 0;
  const result = await checkHubspotFields({
    outPath,
    fetch: () => { calls += 1; throw new Error('fetch should not run'); },
  });
  assert.equal(calls, 0);
  assert.match(result.markdown, /skipped: no sandbox token/);
  assert.match(result.markdown, /### Matched/);
  assert.match(result.markdown, /### Missing/);
  assert.match(result.markdown, /### Extra/);
  assert.equal(fs.readFileSync(outPath, 'utf8').includes('skipped: no sandbox token'), true);
});

test('check-hubspot-fields.mjs exits non-zero for a refused portal', () => {
  const result = spawnSync(process.execPath, [
    path.join(repo, 'scripts/check-hubspot-fields.mjs'),
    '--portal', '242039746',
  ], {
    cwd: repo,
    env: {
      ...process.env,
      HUBSPOT_SANDBOX_TOKEN: 'not-a-real-token',
      HUBSPOT_SANDBOX_PORTAL_ID: '242039746',
    },
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /242039746/);
});

test('readonly export refuses the live portal and production hosts, and is GET-only on the sandbox', async () => {
  let calls = 0;
  const fetch = () => { calls += 1; throw new Error('fetch should not run'); };
  await assert.rejects(
    () => exportHubspotReadonly({ portalId: '242039746', token: 't', fetch, outPath: tempOut('live.json') }),
    /242039746/,
  );
  await assert.rejects(
    () => exportHubspotReadonly({ url: 'https://app.scopifyapp.com/crm', portalId: '248238808', token: 't', fetch, outPath: tempOut('host.json') }),
    /production host|only call/,
  );
  await assert.rejects(
    () => exportHubspotReadonly({ url: 'https://os.scopifyapp.com', token: 't', fetch, outPath: tempOut('os.json') }),
    /production host/,
  );
  assert.equal(calls, 0);

  const seen = [];
  const stub = async (url, init) => {
    const method = String(init.method || 'GET').toUpperCase();
    seen.push({ url: String(url), method });
    assert.equal(method, 'GET');
    if (String(url).includes('/account-info/')) {
      return new Response(JSON.stringify({ portalId: 248238808 }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ results: [{ id: '1', properties: { email: 'zzqa+homeowner@example.com' } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const outPath = tempOut('export.json');
  const exported = await exportHubspotReadonly({
    portalId: '248238808',
    token: 'sandbox-token',
    fetch: stub,
    outPath,
  });
  assert.ok(seen.length >= 3);
  assert.ok(seen.every((row) => row.method === 'GET' && row.url.startsWith('https://api.hubapi.com/')));
  assert.equal(exported.payload.portalId, '248238808');

  seen.length = 0;
  await assert.rejects(
    () => exportHubspotReadonly({
      portalId: '248238808',
      token: 'live-shaped',
      outPath: tempOut('refused.json'),
      fetch: async (url, init) => {
        seen.push(String(init.method || 'GET').toUpperCase() + ' ' + url);
        return new Response(JSON.stringify({ portalId: 242039746 }), { status: 200, headers: { 'content-type': 'application/json' } });
      },
    }),
    /242039746/,
  );
  assert.equal(seen.length, 1);
  assert.match(seen[0], /^GET /);
});

test('readonly export without a token writes sandbox-fake JSON and does not call the network', async () => {
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
  const outPath = tempOut('fake.json');
  let calls = 0;
  const result = await exportHubspotReadonly({
    outPath,
    fetch: () => { calls += 1; throw new Error('network'); },
  });
  assert.equal(calls, 0);
  assert.equal(result.payload.source, 'sandbox-fake');
  assert.match(result.payload.note, /skipped: no sandbox token/);
  assert.ok(result.payload.contacts.some((row) => row.properties.email === 'zzqa+homeowner@example.com'));
});
