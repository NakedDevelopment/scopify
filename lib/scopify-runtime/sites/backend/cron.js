// Scheduled functions, copied from the backend netlify.toml. Netlify cron is UTC.
// Set DISABLE_CRON=1 on any copy that must NOT run them (dev Repls, a second
// instance) — two runners would mail homeowners twice.
const cron = require('node-cron');
const { invoke } = require('./lib/netlify-shim');

const SCHEDULES = {
  'idle-qpo-sweep': '0 14 * * *',
  'architect-billing-run': '17 14 * * *',
  'consultation-reminder-sweep': '*/5 * * * *',
  'stage-expiry-sweep': '0 * * * *',
};

module.exports = function startCron(fns) {
  if (process.env.DISABLE_CRON === '1') return console.log('[cron] disabled (DISABLE_CRON=1)');
  const running = new Set();
  for (const [name, expr] of Object.entries(SCHEDULES)) {
    const fn = fns[name];
    if (!fn) { console.warn(`[cron] ${name} not found, not scheduled`); continue; }
    cron.schedule(expr, async () => {
      if (running.has(name)) return console.warn(`[cron] ${name} still running, skipping this tick`);
      running.add(name);
      const t0 = Date.now();
      try {
        const r = await invoke(fn);
        console.log(`[cron] ${name} → ${r && (r.statusCode || r.status)} in ${Date.now() - t0}ms`);
      } catch (e) {
        console.error(`[cron] ${name} failed:`, e);
      } finally { running.delete(name); }
    }, { timezone: 'UTC' });
    console.log(`[cron] ${name} scheduled "${expr}" UTC`);
  }
};
