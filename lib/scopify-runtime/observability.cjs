// Liveness, readiness, request logs, route counters, and a log-only alert hook.
// No email, Slack, or SMS. No secret values are copied into payloads.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { Writable } = require('node:stream');
const pino = require('pino');
const { bookingServices, webhookConfiguredFlags } = require('./service-modes.cjs');
const { describeTarget } = require('./crm-target.cjs');
const { mode: mailerMode } = require('./mailer.cjs');
const { describeDatabase } = require('./db-mirror.cjs');
const { customerRoutesMode } = require('./route-policy.cjs');

const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;

function readSha() {
  const fromEnv = String(process.env.SCOPIFY_GIT_SHA || '').trim();
  if (fromEnv) return fromEnv;
  try {
    return execSync('git rev-parse --short HEAD', {
      cwd: path.join(__dirname, '../..'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}

const GIT_SHA = readSha();

let capture = null;
const dest = new Writable({
  write(chunk, _enc, cb) {
    const text = chunk.toString();
    if (capture) capture(text);
    else process.stdout.write(text);
    cb();
  },
});

const log = pino({ name: 'scopify-http' }, dest);

function setLogCapture(fn) {
  capture = fn;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi;
const PHONE_RE = /(?<!\d)(?:\+?1[\s.-]*)?(?:\(\d{3}\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}(?!\d)/g;

function redactString(value) {
  return String(value)
    .replace(/([?&#]t=)[^&#\s'"]+/gi, '$1[redacted]')
    .replace(EMAIL_RE, '[redacted-email]')
    .replace(PHONE_RE, '[redacted-phone]')
    .replace(/(?<!\d)\d{15,16}(?!\d)/g, '[redacted-card]');
}

const OPERATIONAL = new Set([
  '/backend/health',
  '/backend/ready',
  '/backend/metrics',
  '/healthz',
  '/api/healthz',
  '/status',
  '/backend/healthz',
  '/backend/api/healthz',
  '/backend/status',
]);

function maintenanceOn() {
  return String(process.env.SCOPIFY_MAINTENANCE || '').trim().toLowerCase() === 'on';
}

const MAINTENANCE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scopify is updating</title>
<style>body{margin:0;background:#f0ede6;color:#1a3d28;font:18px system-ui,sans-serif}main{max-width:640px;margin:12vh auto;padding:32px}h1{font-size:36px;margin:0 0 12px}</style>
</head><body><main><h1>We'll be right back</h1>
<p>Scopify is temporarily unavailable while a short update finishes. Please try again in a few minutes.</p>
</main></body></html>`;

function maintenanceGate(req, res, next) {
  if (!maintenanceOn()) return next();
  if (OPERATIONAL.has(req.path)) return next();
  res.status(503).set('Cache-Control', 'no-store').type('html').send(MAINTENANCE_HTML);
}

function requestLogger(req, res, next) {
  const requestId = req.get('x-request-id') || crypto.randomUUID();
  req.requestId = requestId;
  res.set('x-request-id', requestId);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    let body = '';
    if (req.body != null && req.method !== 'GET' && req.method !== 'HEAD') {
      if (Buffer.isBuffer(req.body)) body = req.body.toString('utf8');
      else body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    }
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    log.info({
      requestId,
      method: req.method,
      path: redactString(req.originalUrl || req.url || ''),
      status: res.statusCode,
      ms: Math.round(ms),
      body: body ? redactString(body).slice(0, 2000) : undefined,
    }, 'request');
  });
  next();
}

const counts = new Map();

function metricsCounter(req, res, next) {
  res.on('finish', () => {
    const key = `${req.method} ${req.path}`;
    if (counts.size > 400 && !counts.has(key)) return;
    const row = counts.get(key) || {};
    const status = String(res.statusCode);
    row[status] = (row[status] || 0) + 1;
    counts.set(key, row);
  });
  next();
}

function metricsSnapshot() {
  return { routes: Object.fromEntries(counts) };
}

function resetMetrics() {
  counts.clear();
}

const alertHooks = [];

function registerAlertHook(fn) {
  alertHooks.push(fn);
  return () => {
    const index = alertHooks.indexOf(fn);
    if (index >= 0) alertHooks.splice(index, 1);
  };
}

function emitAlert(event) {
  const payload = { channel: 'log', at: new Date().toISOString(), ...event };
  log.info({ alert: payload }, 'alert');
  for (const fn of alertHooks) {
    try { fn(payload); } catch (err) { log.warn({ message: err.message }, 'alert hook failed'); }
  }
}

function safetyFlags() {
  return {
    SCOPIFY_EXTERNAL_ACTIONS: process.env.SCOPIFY_EXTERNAL_ACTIONS || 'unset',
    DISABLE_CRON: process.env.DISABLE_CRON || 'unset',
    STRIPE_MODE: process.env.STRIPE_MODE || 'unset',
  };
}

function buildHealth(loaded) {
  const services = bookingServices();
  const crm = describeTarget();
  const failures = loaded && Array.isArray(loaded.failures) ? loaded.failures : [];
  const names = loaded && loaded.functions ? Object.keys(loaded.functions) : [];
  return {
    ok: failures.length === 0,
    sha: GIT_SHA,
    version: VERSION,
    uptimeSeconds: Math.round(process.uptime()),
    flags: safetyFlags(),
    maintenance: maintenanceOn() ? 'on' : 'off',
    modes: {
      crm: crm.mode,
      customerRoutes: customerRoutesMode(),
      payments: services.payments,
      video: services.video,
      mailer: mailerMode(),
      scheduler: process.env.DISABLE_CRON === '0' ? 'on' : 'off',
      database: describeDatabase().mode,
      ...webhookConfiguredFlags(),
    },
    functions: {
      loaded: names.length,
      failures: failures.length,
    },
  };
}

function buildReady(loaded) {
  const failures = loaded && Array.isArray(loaded.failures) ? loaded.failures.length : 0;
  return { ready: failures === 0, functionLoadFailures: failures };
}

function mountBackendOps(app, loaded) {
  app.get('/backend/health', (req, res) => {
    res.set('Cache-Control', 'no-store').json(buildHealth(loaded));
  });
  app.get('/backend/ready', (req, res) => {
    const body = buildReady(loaded);
    if (!body.ready) {
      emitAlert({ code: 'FUNCTION_LOAD_FAILURES', functionLoadFailures: body.functionLoadFailures });
    }
    res.set('Cache-Control', 'no-store').status(body.ready ? 200 : 503).json(body);
  });
  app.get('/backend/metrics', (req, res) => {
    res.set('Cache-Control', 'no-store').json(metricsSnapshot());
  });
}

module.exports = {
  GIT_SHA,
  VERSION,
  redactString,
  setLogCapture,
  requestLogger,
  maintenanceGate,
  maintenanceOn,
  MAINTENANCE_HTML,
  metricsCounter,
  metricsSnapshot,
  resetMetrics,
  registerAlertHook,
  emitAlert,
  buildHealth,
  buildReady,
  mountBackendOps,
  safetyFlags,
};
