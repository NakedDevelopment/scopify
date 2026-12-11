const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_MAILER = 'outbox';
process.env.SCOPIFY_OUTBOX_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-job-outbox-'));

const { clearOutbox, listMessages } = require('./mailer.cjs');
const { createMemoryLock, runJob, startScheduler, JOBS } = require('./scheduler.cjs');
const { previewGuard } = require('./shim.cjs');
const { signHeader } = require('./internal-auth.cjs');

function callGuard(name, header) {
  const req = {
    get(headerName) { return headerName === 'x-scopify-internal' ? header : undefined; },
    query: {},
    auth: Object.assign(() => ({ userId: null, sessionId: null }), { [Symbol.for('@clerk/express.auth')]: true }),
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

describe('scheduler', { concurrency: 1 }, () => {
test('each job runs once per window and a second scheduler sharing the lock does not double-run', async () => {
  clearOutbox();
  const savedCron = process.env.DISABLE_CRON;
  const savedOwner = process.env.SCHEDULER_OWNER;
  process.env.DISABLE_CRON = '0';
  process.env.SCHEDULER_OWNER = 'replit';
  const lock = createMemoryLock();
  const started = startScheduler({ timers: false, lock });
  const second = startScheduler({ timers: false, lock });
  assert.equal(started.started, true);
  assert.equal(second.started, true);
  const atOpen = await started.tick(new Date('2026-06-15T14:00:00.000Z'));
  assert.equal(atOpen.ran, JOBS.length);
  const again = await second.tick(new Date('2026-06-15T14:00:00.000Z'));
  assert.equal(again.ran, 0);
  assert.equal(again.results.every(row => row.duplicate), true);
  const fiveLater = await started.tick(new Date('2026-06-15T14:05:00.000Z'));
  assert.equal(fiveLater.results.find(row => row.name === 'consultation-reminder-sweep').ran, true);
  assert.equal(fiveLater.results.find(row => row.name === 'idle-qpo-sweep').duplicate, true);
  assert.equal(fiveLater.results.find(row => row.name === 'stage-expiry-sweep').duplicate, true);
  const nextHour = await started.tick(new Date('2026-06-15T15:00:00.000Z'));
  assert.equal(nextHour.results.find(row => row.name === 'stage-expiry-sweep').ran, true);
  assert.equal(nextHour.results.find(row => row.name === 'architect-billing-run').duplicate, true);
  const nextDay = await started.tick(new Date('2026-06-16T14:17:00.000Z'));
  assert.equal(nextDay.results.find(row => row.name === 'architect-billing-run').ran, true);
  assert.equal(nextDay.results.find(row => row.name === 'idle-qpo-sweep').ran, true);

  clearOutbox();
  const shared = createMemoryLock();
  const pair = await Promise.all([
    runJob('consultation-reminder-sweep', { now: new Date('2026-06-15T16:10:00.000Z'), lock: shared, dryRun: true }),
    runJob('consultation-reminder-sweep', { now: new Date('2026-06-15T16:10:00.000Z'), lock: shared, dryRun: true }),
  ]);
  assert.equal(pair.filter(row => row.ran).length, 1);
  assert.equal(pair.filter(row => row.duplicate).length, 1);
  assert.equal(pair.every(row => row.sent === false), true);
  const notes = listMessages().filter(row => row.template === 'job:consultation-reminder-sweep');
  assert.equal(notes.length, 1);
  assert.match(notes[0].subject, /dry-run/);
  started.stop();
  if (savedCron === undefined) delete process.env.DISABLE_CRON;
  else process.env.DISABLE_CRON = savedCron;
  if (savedOwner === undefined) delete process.env.SCHEDULER_OWNER;
  else process.env.SCHEDULER_OWNER = savedOwner;
});

test('scheduler does nothing when DISABLE_CRON is 1 or SCHEDULER_OWNER is unset', async () => {
  clearOutbox();
  const savedCron = process.env.DISABLE_CRON;
  const savedOwner = process.env.SCHEDULER_OWNER;
  process.env.DISABLE_CRON = '1';
  process.env.SCHEDULER_OWNER = 'replit';
  const disabled = startScheduler({ timers: false });
  assert.equal(disabled.started, false);
  assert.equal(disabled.reason, 'DISABLE_CRON');
  const skipped = await disabled.tick(new Date('2026-06-15T14:00:00.000Z'));
  assert.equal(skipped.ran, 0);
  process.env.DISABLE_CRON = '0';
  delete process.env.SCHEDULER_OWNER;
  const unowned = startScheduler({ timers: false });
  assert.equal(unowned.started, false);
  assert.equal(unowned.reason, 'SCHEDULER_OWNER');
  assert.equal((await unowned.tick(new Date('2026-06-15T14:00:00.000Z'))).ran, 0);
  assert.equal(listMessages().length, 0);
  if (savedCron === undefined) delete process.env.DISABLE_CRON;
  else process.env.DISABLE_CRON = savedCron;
  if (savedOwner === undefined) delete process.env.SCHEDULER_OWNER;
  else process.env.SCHEDULER_OWNER = savedOwner;
});

test('sweep routes reject a request without the internal signed header', () => {
  const saved = process.env.DISABLE_CRON;
  process.env.DISABLE_CRON = '0';
  for (const name of ['idle-qpo-sweep', 'architect-billing-run', 'consultation-reminder-sweep', 'stage-expiry-sweep']) {
    const missing = callGuard(name, '');
    assert.equal(missing.status, 401);
    assert.equal(missing.body.code, 'SWEEP_SIGNATURE_REQUIRED');
    assert.equal(missing.passed, false);
    const wrong = callGuard(name, signHeader('admin', 'console'));
    assert.equal(wrong.status, 401);
    const ok = callGuard(name, signHeader('sweep', name));
    assert.equal(ok.passed, true, name);
  }
  process.env.DISABLE_CRON = '1';
  const gated = callGuard('idle-qpo-sweep', signHeader('sweep', 'idle-qpo-sweep'));
  assert.equal(gated.status, 503);
  assert.equal(gated.body.code, 'CRON_DISABLED');
  const customer = callGuard('update-profile', '');
  assert.equal(customer.status, 401);
  assert.equal(customer.body.code, 'SIGN_IN_REQUIRED');
  if (saved === undefined) delete process.env.DISABLE_CRON;
  else process.env.DISABLE_CRON = saved;
});
});
