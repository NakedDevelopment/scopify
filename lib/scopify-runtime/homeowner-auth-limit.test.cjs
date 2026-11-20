const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeHomeownerInput,
  isBlocked,
  recordFailure,
  clearFailures,
  GENERIC_AUTH_BODY,
  MAX_FAILURES,
  hashKey,
} = require('./homeowner-auth-limit.cjs');

test('normalizeHomeownerInput requires email and four phone digits', () => {
  assert.equal(normalizeHomeownerInput('a@b.com', '1234').valid, true);
  assert.equal(normalizeHomeownerInput('', '1234').valid, false);
  assert.equal(normalizeHomeownerInput('a@b.com', '12').valid, false);
  assert.equal(normalizeHomeownerInput('not-an-email', '1234').valid, false);
});

test('rate limit blocks after MAX_FAILURES (memory only)', async () => {
  const email = `rate-test-${Date.now()}@example.com`;
  const ip = '203.0.113.50';
  await clearFailures(email, ip);
  for (let i = 0; i < MAX_FAILURES; i++) {
    assert.equal(await isBlocked(email, ip), false);
    await recordFailure(email, ip);
  }
  assert.equal(await isBlocked(email, ip), true);
  await clearFailures(email, ip);
  assert.equal(await isBlocked(email, ip), false);
});

test('generic auth body is stable', () => {
  assert.equal(GENERIC_AUTH_BODY.code, 'SIGN_IN_FAILED');
  assert.ok(GENERIC_AUTH_BODY.error.includes('email'));
});

test('hashKey does not echo raw email in key', () => {
  const k = hashKey('email', 'secret@example.com');
  assert.ok(k.startsWith('email:'));
  assert.ok(!k.includes('secret'));
});

test('clientIpFromEvent ignores leftmost X-Forwarded-For hop', () => {
  const { clientIpFromEvent } = require('./homeowner-auth-limit.cjs');
  const ip = clientIpFromEvent({
    headers: { 'x-forwarded-for': 'evil-spoof, 203.0.113.55' },
  });
  assert.equal(ip, '203.0.113.55');
});