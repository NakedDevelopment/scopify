// One scheduler for the artifact backend.
//
// It starts only when DISABLE_CRON=0 and SCHEDULER_OWNER=replit.
// Committed defaults keep DISABLE_CRON=1, so this process does nothing.
// Netlify still owns the four schedules. Stopping those is Mike's action
// and is BLOCKED — see docs/cutover/cron-inventory.md.
//
// Lock seam: createJobLock() returns an in-memory lock. A Postgres
// implementation using table job_runs belongs to the database package,
// which is not in this build:
//
//   CREATE TABLE job_runs (
//     window_key text PRIMARY KEY,
//     job_name text NOT NULL,
//     owner text NOT NULL,
//     started_at timestamptz NOT NULL
//   );
//   INSERT INTO job_runs (window_key, job_name, owner, started_at)
//   VALUES ($1, $2, $3, now())
//   ON CONFLICT (window_key) DO NOTHING
//   RETURNING window_key;
//
// A returned row means this runner owns the window. No row means another
// runner already took it. Set SCHEDULER_LOCK=postgres to hit the seam;
// this build throws rather than pretending a table exists.

const { requireClass } = require('./internal-auth.cjs');
const { sendMail } = require('./mailer.cjs');

const JOBS = [
  {
    name: 'idle-qpo-sweep',
    cron: '0 14 * * *',
    emails: 'homeowner-idle-1, homeowner-idle-2, homeowner-idle-expiry',
    bills: 'nothing',
    idempotency: 'qpo_idle_1_sent_at, qpo_idle_2_sent_at, qpo_idle_expiry_sent_at, qpo_idle_expired_at',
    summary: 'Would email homeowners who generated a QPO and never sent it. No charge.',
  },
  {
    name: 'architect-billing-run',
    cron: '17 14 * * *',
    emails: 'none in architect-billing-run.js',
    bills: 'closes architect statements when ARCHITECT_BILLING_EPOCH is set (Stripe). Does nothing while that epoch is unset.',
    idempotency: 'scopify_billing_next_close on the architect contact (a period closes once, then the stamp moves forward)',
    summary: 'Would close due architect billing statements. No statement and no charge in this dry run.',
  },
  {
    name: 'consultation-reminder-sweep',
    cron: '*/5 * * * *',
    emails: 'consultation-reminder-24h, consultation-joinable-homeowner, consultation-joinable-architect, hold and no-show templates',
    bills: '$199 hold release or re-authorize, $199 architect no-show fee, $149 homeowner no-show credit',
    idempotency: 'qpo_reminder_24h_sent_at and qpo_reminder_15m_sent_at, plus the per-window lock',
    summary: 'Would send due consultation reminders and resolve holds. Nothing sent and nothing billed.',
  },
  {
    name: 'stage-expiry-sweep',
    cron: '0 * * * *',
    emails: 'scheduling-window-closed, scheduling-halfway, draft and contract nudges, light reminders',
    bills: 'no direct charge; a missed scheduling window wipes the architect view and emails the homeowner',
    idempotency: 'qpo_scheduling_expired_at and the qpo_*_nudged_at stamps, plus the per-window lock',
    summary: 'Would enforce expired stage clocks and send the matching nudge once. Nothing sent.',
  },
];

const byName = new Map(JOBS.map(job => [job.name, job]));
let processLock = null;

function createMemoryLock() {
  const held = new Set();
  return {
    kind: 'memory',
    tryAcquire(key) {
      if (held.has(key)) return false;
      held.add(key);
      return true;
    },
  };
}

function createJobLock() {
  const kind = process.env.SCHEDULER_LOCK || 'memory';
  if (kind === 'postgres') {
    const error = new Error('Postgres job lock (table job_runs) is not in this build. It lands with the database package.');
    error.code = 'JOB_LOCK_NOT_IN_BUILD';
    throw error;
  }
  return createMemoryLock();
}

function sharedLock() {
  if (!processLock) processLock = createJobLock();
  return processLock;
}

function windowKey(cron, date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) throw new Error('bad clock');
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = d.getUTCMinutes();
  if (cron === '*/5 * * * *') {
    const floored = mm - (mm % 5);
    return `${y}-${mo}-${da}T${hh}:${String(floored).padStart(2, '0')}Z`;
  }
  if (cron === '0 * * * *') return `${y}-${mo}-${da}T${hh}Z`;
  return `${y}-${mo}-${da}`;
}

function ownerEnabled() {
  if (process.env.DISABLE_CRON !== '0') return { ok: false, reason: 'DISABLE_CRON' };
  if (process.env.SCHEDULER_OWNER !== 'replit') return { ok: false, reason: 'SCHEDULER_OWNER' };
  return { ok: true, reason: '' };
}

function defaultDryRun() {
  return process.env.SCOPIFY_EXTERNAL_ACTIONS !== 'enabled';
}

function planFor(job) {
  return {
    name: job.name,
    emails: job.emails,
    bills: job.bills,
    idempotency: job.idempotency,
    summary: job.summary,
    messages: [{
      to: 'zzqa+homeowner@example.com',
      template: job.name,
      subject: `[dry-run] ${job.name}`,
      note: job.summary,
    }],
  };
}

async function runJob(name, options = {}) {
  const job = byName.get(name);
  if (!job) {
    const error = new Error(`Unknown job ${name}`);
    error.code = 'UNKNOWN_JOB';
    throw error;
  }
  const now = options.now || new Date();
  const key = `${job.name}:${windowKey(job.cron, now)}`;
  const lock = options.lock || sharedLock();
  if (!lock.tryAcquire(key)) {
    return { ran: false, duplicate: true, dryRun: true, sent: false, windowKey: key, name: job.name, wouldSend: [] };
  }
  const dryRun = options.dryRun !== undefined ? options.dryRun !== false : defaultDryRun();
  if (!dryRun) {
    const error = new Error('Live job execution is not enabled in this build.');
    error.code = 'JOB_LIVE_DISABLED';
    throw error;
  }
  const plan = planFor(job);
  await sendMail({
    to: 'zzqa+homeowner@example.com',
    subject: `[dry-run] ${job.name} ${key}`,
    html: `<p>${plan.summary}</p><p>Window ${key}. Nothing was sent and nothing was billed.</p>`,
    text: `${plan.summary} Window ${key}.`,
    template: `job:${job.name}`,
    idempotencyKey: key,
    dryRun: true,
  });
  console.log(`[scheduler] dry-run ${job.name} ${key}`);
  return {
    ran: true,
    duplicate: false,
    dryRun: true,
    sent: false,
    windowKey: key,
    name: job.name,
    wouldSend: plan.messages,
    emails: plan.emails,
    bills: plan.bills,
  };
}

async function tick(handle, now) {
  if (!handle.started) return { ran: 0, results: [], reason: handle.reason };
  const results = [];
  for (const job of JOBS) {
    results.push(await runJob(job.name, { now, lock: handle.lock, dryRun: true }));
  }
  return { ran: results.filter(row => row.ran).length, results };
}

function startScheduler(options = {}) {
  const gate = ownerEnabled();
  const handle = {
    started: false,
    reason: gate.reason,
    lock: options.lock || sharedLock(),
    tasks: [],
    stop() {
      for (const task of this.tasks) task.stop();
      this.tasks = [];
      this.started = false;
    },
    tick(now) { return tick(this, now || new Date()); },
  };
  if (!gate.ok) {
    console.log(`[scheduler] off (${gate.reason})`);
    return handle;
  }
  handle.started = true;
  handle.reason = '';
  if (options.timers === false) return handle;
  const cron = require('node-cron');
  for (const job of JOBS) {
    const task = cron.schedule(job.cron, () => {
      runJob(job.name, { lock: handle.lock, dryRun: true }).catch(error => {
        console.error(`[scheduler] ${job.name} failed:`, error.message);
      });
    }, { timezone: 'UTC' });
    handle.tasks.push(task);
    console.log(`[scheduler] ${job.name} scheduled "${job.cron}" UTC (dry-run)`);
  }
  return handle;
}

function describeScheduler(handle) {
  const current = handle || { started: false, reason: ownerEnabled().reason };
  return {
    scheduler: current.started ? 'on' : 'off',
    reason: current.started ? '' : (current.reason || ownerEnabled().reason),
    owner: process.env.SCHEDULER_OWNER || '',
    disableCron: process.env.DISABLE_CRON || '',
    jobs: JOBS.map(job => job.name),
  };
}

function mountJobRoutes(app) {
  app.post('/jobs/:name/run', async (req, res) => {
    if (!requireClass(req, res, 'admin', 'console')) return;
    if (!byName.has(req.params.name)) {
      return res.status(404).json({ error: 'Unknown job', code: 'UNKNOWN_JOB' });
    }
    const askedLive = req.query.dryRun === '0' || req.query.dryRun === 'false';
    try {
      const result = await runJob(req.params.name, { dryRun: true, now: new Date() });
      const body = {
        ...result,
        blocked: askedLive ? 'Live job execution is not enabled in this build.' : undefined,
      };
      if (req.query.view === 'html') {
        const lines = (result.wouldSend || []).map(row => `<li>${row.subject}: ${row.note}</li>`).join('');
        return res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${result.name}</title>
<style>body{font:16px system-ui,sans-serif;background:#f0ede6;color:#1a3d28;margin:0}main{max-width:720px;margin:8vh auto;padding:24px}</style>
</head><body><main>
<h1>${result.name}</h1>
<p>Dry run. Sent: ${result.sent ? 'yes' : 'no'}. Duplicate: ${result.duplicate ? 'yes' : 'no'}.</p>
<p>${result.bills || ''}</p>
<ul>${lines}</ul>
${body.blocked ? `<p>${body.blocked}</p>` : ''}
</main></body></html>`);
      }
      return res.json(body);
    } catch (error) {
      return res.status(409).json({ error: error.message, code: error.code || 'JOB_FAILED' });
    }
  });
}

module.exports = {
  JOBS,
  createMemoryLock,
  createJobLock,
  windowKey,
  runJob,
  startScheduler,
  describeScheduler,
  mountJobRoutes,
  ownerEnabled,
};
