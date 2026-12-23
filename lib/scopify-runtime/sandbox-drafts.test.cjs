process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled'; // pragma: allowlist secret
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test'; // pragma: allowlist secret
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
process.env.SCOPIFY_CUSTOMER_ROUTES = 'closed';

const test = require('node:test'); // pragma: allowlist secret
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { clearCrmAuditLog, getCrmAuditLog } = require('./connectors.cjs');
const drafts = require('./sandbox-drafts.cjs');

const fnDir = path.join(__dirname, 'sites/backend/netlify/functions');
const DRAFT_FILES = [
  'save-draft.js',
  'autosave-draft.js',
  'get-draft.js',
  'scope-check.js',
  'save-scope.js',
  'claim-scope.js',
];

test('sandbox draft and scope handlers never mention HubSpot or a production host', () => { // pragma: allowlist secret
  const files = DRAFT_FILES.map((name) => path.join(fnDir, name));
  files.push(path.join(__dirname, 'sandbox-drafts.cjs'));
  for (const file of files) {
    const name = path.basename(file);
    const source = fs.readFileSync(file, 'utf8');
    assert.equal(/hubspot/i.test(source), false, name); // pragma: allowlist secret
    assert.equal(source.includes('pre-alpha-scopify-backend.netlify.app'), false, name);
    assert.equal(source.includes('app.scopifyapp.com'), false, name);
    assert.equal(source.includes('api.hubapi.com'), false, name);
  }
});

test('save, autosave and resume stay in process and make no CRM call', async () => { // pragma: allowlist secret
  drafts.reset();
  clearCrmAuditLog();
  const { createBackendApp } = require('./index.cjs');
  const server = await listen(await createBackendApp());
  const base = `http://127.0.0.1:${server.address().port}`;
  const outbound = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input && input.url ? input.url : input);
    outbound.push(url);
    if (/hubapi\.com|scopifyapp\.com|netlify\.app/i.test(url)) { // pragma: allowlist secret
      throw new Error('refused outbound ' + url);
    }
    return originalFetch(input, init);
  };
  try {
    const saved = await post(base + '/backend/.netlify/functions/save-draft', {
      email: 'zzqa+draft@example.com',
      cellPhone: '2015550142',
      step: 'snapshot',
      formData: { form: { firstName: 'ZZQA', zipCode: '07042' }, spaces: [], budget: { amount: 250000, checked: true } },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.success, true);
    assert.match(saved.json.draftDealId, /^sandbox-draft-/);
    assert.ok(saved.json.draftToken);

    const autosaved = await post(base + '/backend/.netlify/functions/autosave-draft', {
      email: 'zzqa+draft@example.com',
      cellPhone: '2015550142',
      step: '2',
      formData: { form: { firstName: 'ZZQA', zipCode: '07042' }, spaces: [{ uid: 's1' }], budget: { amount: 250000, checked: true } },
      draftDealId: saved.json.draftDealId,
      draftToken: saved.json.draftToken,
    });
    assert.equal(autosaved.status, 200);

    const resumed = await get(base + '/backend/.netlify/functions/get-draft?id=' + encodeURIComponent(saved.json.draftDealId) + '&t=' + encodeURIComponent(saved.json.draftToken));
    assert.equal(resumed.status, 200);
    assert.equal(resumed.json.success, true);
    assert.equal(resumed.json.step, '2');
    assert.equal(resumed.json.formData.form.zipCode, '07042');
    assert.equal(resumed.json.formData.budget.amount, 250000);

    const checked = await post(base + '/backend/.netlify/functions/scope-check', {
      ticket: 'zzqa-scope-builder',
      fullName: 'ZZQA TestHomeowner', // pragma: allowlist secret
      zip: '07042',
    });
    assert.equal(checked.status, 200);
    assert.equal(checked.json.ok, true);

    const built = await post(base + '/backend/.netlify/functions/save-scope', {
      ticket: 'zzqa-scope-builder',
      formData: { form: { firstName: 'ZZQA', lastName: 'TestHomeowner', zipCode: '07042' }, spaces: [] }, // pragma: allowlist secret
    });
    assert.equal(built.status, 200);
    assert.equal(built.json.ok, true);
    assert.match(built.json.code, /^[A-Z0-9]{6}$/);

    const claimed = await get(base + '/backend/.netlify/functions/claim-scope?code=' + built.json.code);
    assert.equal(claimed.status, 200);
    assert.equal(claimed.json.ok, true);
    assert.equal(claimed.json.formData.form.zipCode, '07042');

    assert.deepEqual(getCrmAuditLog(), []);
    assert.deepEqual(outbound.filter((url) => /hubapi\.com|scopifyapp\.com|pre-alpha-scopify-backend/i.test(url)), []); // pragma: allowlist secret
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise((resolve) => server.close(resolve));
    drafts.reset();
  }
});

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function post(url, body) {
  return request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function get(url) {
  return request(url, { method: 'GET' });
}

function request(url, options) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { json = { raw: text }; }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}
