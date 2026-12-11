const test = require('node:test');
const assert = require('node:assert/strict');
const { accessFor, retiredAuth, architectSandboxMetadata, accessFromSessionClaims, leadsVisibleTo, clerkApplyAllowed } = require('./auth.cjs');
const { previewGuard } = require('./shim.cjs');

function callGuard(name, identity = null) {
  const req = {
    get: () => undefined,
    auth: Object.assign(() => identity || { userId: null, sessionId: null, tokenType: 'session_token' },
      { [Symbol.for('@clerk/express.auth')]: true }),
  };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = JSON.parse(body); return this; },
  };
  let passed = false;
  previewGuard(name, req, res, () => { passed = true; });
  return { status: res.statusCode, body: res.body, passed };
}

test('new identities and browser-controlled metadata never gain practice access', () => {
  for (const user of [{}, { unsafeMetadata: { role: 'admin', contactId: '123' } },
    { publicMetadata: { role: 'admin', contactId: '123' } }]) {
    assert.deepEqual(accessFor(user, 'test@example.invalid'), { status: 'pending', role: 'pending' });
  }
});

test('approved account links require a matching verified identity email and valid role', () => {
  const user = { publicMetadata: { scopify: {
    status: 'approved', role: 'architect', contactId: '123', email: 'test@example.invalid',
  } } };
  assert.deepEqual(accessFor(user, 'TEST@example.invalid'), { status: 'linked', role: 'architect' });
  assert.equal(accessFor(user, 'other@example.invalid').status, 'pending');
  user.publicMetadata.scopify.role = 'superadmin';
  assert.equal(accessFor(user, 'test@example.invalid').status, 'pending');
});

test('architect HubSpot password routes stay retired; homeowner phone auth is not', async () => {
  assert.equal(retiredAuth().statusCode, 410);
  for (const name of ['login', 'signup', 'change-password']) {
    assert.equal(callGuard(name).status, 410);
  }
  const homeownerLogin = callGuard('homeowner-login');
  assert.equal(homeownerLogin.status, 200);
  assert.equal(homeownerLogin.passed, true);
  const getQpo = callGuard('get-qpo');
  assert.equal(getQpo.passed, true);
  for (const name of ['login', 'signup', 'change-password']) {
    const result = await require(`./sites/architect/netlify/functions/${name}.js`).handler({
      httpMethod: 'POST', body: '{"email":"forged@example.invalid","password":"not-a-real-password"}',
    });
    assert.equal(result.statusCode, 410);
  }
});

test('forged browser identities cannot access customer functions', () => {
  for (const name of ['get-qpos', 'update-profile', 'cancel-account', 'architect-card', 'book-slot']) {
    const result = callGuard(name);
    assert.equal(result.status, 401);
    assert.equal(result.body.code, 'SIGN_IN_REQUIRED');
    assert.equal(result.passed, false);
  }
});

test('fake session claims keep an unapproved ZZQA architect pending and an approved one on their own leads', () => {
  const northEmail = 'zzqa.architect.north@example.com';
  const southEmail = 'zzqa.architect.south@example.com';
  const scopify = architectSandboxMetadata({ email: northEmail, contactId: '8800000000001' });
  const leads = [
    { id: 'zzqa-lead-north', architectEmail: northEmail, address: '1 ZZQA Test Lane' },
    { id: 'zzqa-lead-south', architectEmail: southEmail, address: '9 Other Lane' },
  ];

  const pending = accessFromSessionClaims({
    email: northEmail,
    emailVerified: true,
    publicMetadata: { scopify: { status: 'pending', role: 'architect', contactId: '8800000000001', email: northEmail } },
  });
  assert.equal(pending.status, 'pending');
  assert.deepEqual(leadsVisibleTo(pending, leads), []);

  const unapproved = accessFromSessionClaims({ email: northEmail, emailVerified: true, publicMetadata: {} });
  assert.equal(unapproved.status, 'pending');
  assert.deepEqual(leadsVisibleTo(unapproved, leads), []);

  const approved = accessFromSessionClaims({
    email: northEmail,
    emailVerified: true,
    publicMetadata: { scopify },
  });
  assert.equal(approved.status, 'linked');
  assert.equal(approved.role, 'architect');
  assert.deepEqual(leadsVisibleTo(approved, leads).map((lead) => lead.id), ['zzqa-lead-north']);

  const mismatch = accessFromSessionClaims({
    email: southEmail,
    emailVerified: true,
    publicMetadata: { scopify },
  });
  assert.equal(mismatch.status, 'denied');
  assert.equal(mismatch.reason, 'CONTACT_EMAIL_MISMATCH');
  assert.deepEqual(leadsVisibleTo(mismatch, leads), []);

  const unverified = accessFromSessionClaims({
    email: northEmail,
    emailVerified: false,
    publicMetadata: { scopify },
  });
  assert.equal(unverified.status, 'denied');
  assert.equal(clerkApplyAllowed({ apply: false, secret: '' }), false);
  assert.equal(clerkApplyAllowed({ apply: false, secret: 'sk_test_local' }), false);
  assert.throws(() => clerkApplyAllowed({ apply: false, secret: 'sk_live_example' }), /sk_live_/);
  assert.throws(() => clerkApplyAllowed({ apply: true, secret: 'sk_live_example' }), /sk_live_/);
  assert.throws(() => clerkApplyAllowed({ apply: true, secret: '' }), /sk_test_/);
  assert.equal(clerkApplyAllowed({ apply: true, secret: 'sk_test_local' }), true);
});

test('even a valid session cannot unlock unaudited customer workflows by changing the old flag', () => {
  const oldValue = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'enabled';
  try {
    const result = callGuard('update-profile', { userId: 'user_local_test', sessionId: 'sess_local_test', tokenType: 'session_token' });
    assert.equal(result.status, 503);
    assert.equal(result.body.code, 'MIGRATION_SAFE_MODE');
    assert.equal(result.passed, false);
    assert.equal(callGuard('get-multiplier').passed, true);
  } finally {
    if (oldValue === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = oldValue;
  }
});
