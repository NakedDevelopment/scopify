const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const script = path.join(__dirname, '../../scripts/link-architect-sandbox.mjs');

function run(args, env) {
  return spawnSync(process.execPath, [script, ...args], {
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
}

test('link-architect-sandbox defaults to dry-run and prints ZZQA metadata', () => {
  const result = run([], {
    CLERK_SECRET_KEY: '',
    SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /dry-run: Clerk was not called/);
  const json = JSON.parse(result.stdout.split('\ndry-run:')[0]);
  assert.equal(json.mode, 'dry-run');
  assert.equal(json.clerk, 'not-called');
  const north = json.plans.find((plan) => plan.email === 'zzqa.architect.north@example.com');
  assert.ok(north);
  assert.equal(north.publicMetadata.scopify.status, 'approved');
  assert.equal(north.publicMetadata.scopify.role, 'architect');
  assert.match(north.publicMetadata.scopify.contactId, /^\d+$/);
  assert.equal(north.publicMetadata.scopify.email, 'zzqa.architect.north@example.com');
  assert.equal(json.plans.some((plan) => plan.email === 'zzqa.architect.east@example.com'), true);
  assert.equal(json.plans.some((plan) => plan.email === 'zzqa.architect.south@example.com'), true);
  assert.equal(result.stdout.includes('sk_live_'), false);
  assert.equal(result.stdout.includes('applied'), false);
});

test('link-architect-sandbox refuses a live Clerk secret and does not apply', () => {
  const dry = run([], { CLERK_SECRET_KEY: 'sk_live_example_not_a_real_secret' });
  assert.equal(dry.status, 1);
  assert.match(dry.stderr, /sk_live_/);
  assert.equal(dry.stdout.includes('applied'), false);

  const apply = run(['--apply'], { CLERK_SECRET_KEY: 'sk_live_example_not_a_real_secret' });
  assert.equal(apply.status, 1);
  assert.match(apply.stderr, /sk_live_/);
  assert.equal(apply.stdout.includes('applied'), false);

  const missing = run(['--apply'], { CLERK_SECRET_KEY: '' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /sk_test_/);
  assert.equal(missing.stdout.includes('api.clerk.com'), false);
});
