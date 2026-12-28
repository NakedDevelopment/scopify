// Funnel Test 1: sandbox white-label entry, 50/50 assignment, events, // pragma: allowlist secret
// sandbox leads, and the scoreboard. Never calls HubSpot or a production
// host. Postgres is used only when DATABASE_URL is set; otherwise the
// process keeps events, leads, and spend in memory.

'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./funnel-test1.config.cjs'); // pragma: allowlist secret

const PII_KEYS = /^(email|e-mail|phone|mobile|cell|cellPhone|fullName|firstName|lastName|name|zip|zipCode|address|street)$/i;
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const EVENT_KEYS = new Set([
  'arm', 'event', 'timestamp', 'visitorId', 'qa',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'testId', // pragma: allowlist secret
]);

const memory = {
  events: [],
  leads: [],
  spend: { control: null, challenger: null },
};

let pgPool = null;
let pgReady = null;
let storeKind = process.env.DATABASE_URL ? 'postgres' : 'memory';

function storeDescription() {
  return storeKind === 'postgres'
    ? 'Postgres via DATABASE_URL (tables funnel_events, funnel_leads, funnel_spend)'
    : 'in-process memory (DATABASE_URL is unset)';
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx < 1) return;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try { out[key] = decodeURIComponent(value); } catch { out[key] = value; }
  });
  return out;
}

function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

function utmFromQuery(query) {
  const utm = {};
  for (const key of UTM_KEYS) {
    const raw = query && query[key];
    if (raw == null || raw === '') continue;
    utm[key] = String(Array.isArray(raw) ? raw[raw.length - 1] : raw).slice(0, 200);
  }
  return utm;
}

function parseUtmCookie(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? utmFromQuery(parsed) : {};
  } catch {
    return {};
  }
}

function newVisitorId() {
  return crypto.randomBytes(16).toString('hex');
}

function assignArmRandom(random = Math.random) {
  return random() < 0.5 ? 'control' : 'challenger';
}

function forcedArm(query) {
  const raw = String((query && query.variant) || '').toLowerCase().trim();
  if (raw === 'control' || raw === 'challenger') return raw;
  return '';
}

function resolveAssignment(req, { assignIfMissing = true, random = Math.random } = {}) {
  const cookies = parseCookies(req.headers && req.headers.cookie);
  const query = req.query || {};
  const forced = forcedArm(query);
  let visitorId = cookies[config.cookieVisitor] || '';
  if (!/^[a-f0-9]{32}$/.test(visitorId)) visitorId = newVisitorId(); // pragma: allowlist secret

  let qa = cookies[config.cookieQa] === '1';
  let arm = cookies[config.cookieArm] === 'challenger' || cookies[config.cookieArm] === 'control'
    ? cookies[config.cookieArm]
    : '';

  if (forced) {
    arm = forced;
    qa = true;
  } else if (!arm && assignIfMissing) {
    arm = assignArmRandom(random);
  }

  const incomingUtm = utmFromQuery(query);
  const storedUtm = parseUtmCookie(cookies[config.cookieUtm]);
  const utm = Object.keys(incomingUtm).length ? { ...storedUtm, ...incomingUtm } : storedUtm;

  return { visitorId, arm, qa, utm, assigned: Boolean(arm) };
}

function assignmentCookies(assignment) {
  const age = config.cookieMaxAgeSec;
  const headers = [
    cookie(config.cookieVisitor, assignment.visitorId, age),
  ];
  if (assignment.arm) headers.push(cookie(config.cookieArm, assignment.arm, age));
  headers.push(cookie(config.cookieQa, assignment.qa ? '1' : '0', age));
  if (assignment.utm && Object.keys(assignment.utm).length) {
    headers.push(cookie(config.cookieUtm, JSON.stringify(assignment.utm), age));
  }
  return headers;
}

function armConfig(arm) {
  return config.arms[arm] || config.arms.control;
}

function publicBootstrap(assignment) {
  const arm = assignment.arm || 'control';
  return {
    testId: config.testId, // pragma: allowlist secret
    arm,
    qa: !!assignment.qa,
    visitorId: assignment.visitorId,
    utm: assignment.utm || {},
    brandHost: config.brandHost,
    host: config.host,
    armConfig: armConfig(arm),
    entryPath: config.entryPath,
    scoreboardPath: config.scoreboardPath,
  };
}

function hasPii(payload) {
  if (!payload || typeof payload !== 'object') return false;
  return Object.keys(payload).some((key) => PII_KEYS.test(key)); // pragma: allowlist secret
}

function sanitizeEvent(input, assignment) {
  if (hasPii(input)) {
    const error = new Error('Event payload must not include PII');
    error.code = 'PII_REFUSED';
    throw error;
  }
  const event = String((input && input.event) || '').trim();
  if (!config.events.includes(event)) {
    const error = new Error('Unknown event');
    error.code = 'UNKNOWN_EVENT';
    throw error;
  }
  const arm = assignment.arm;
  if (arm !== 'control' && arm !== 'challenger') {
    const error = new Error('Arm is required');
    error.code = 'ARM_REQUIRED';
    throw error;
  }
  const utm = assignment.utm || {};
  const row = {
    testId: config.testId, // pragma: allowlist secret
    arm,
    event,
    timestamp: new Date().toISOString(),
    visitorId: assignment.visitorId,
    qa: !!assignment.qa,
    utm_source: utm.utm_source || null,
    utm_medium: utm.utm_medium || null,
    utm_campaign: utm.utm_campaign || null,
    utm_content: utm.utm_content || null,
    utm_term: utm.utm_term || null,
  };
  for (const key of Object.keys(row)) {
    if (!EVENT_KEYS.has(key)) delete row[key];
  }
  return row;
}

function assertNoPiiInEvent(row) {
  const blob = JSON.stringify(row).toLowerCase();
  if (/"email"|"phone"|"mobile"|"fullname"|"zipcode"/.test(blob)) { // pragma: allowlist secret
    throw new Error('Event store row contains PII');
  }
  for (const key of Object.keys(row)) {
    if (!EVENT_KEYS.has(key)) throw new Error(`Unexpected event key ${key}`);
  }
}

async function ensurePg() {
  if (!process.env.DATABASE_URL) {
    storeKind = 'memory';
    return null;
  }
  if (pgReady) return pgReady;
  pgReady = (async () => {
    const { Pool } = require('pg');
    pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS funnel_events (
        id SERIAL PRIMARY KEY,
        test_id TEXT NOT NULL, // pragma: allowlist secret
        arm TEXT NOT NULL,
        event TEXT NOT NULL,
        visitor_id TEXT NOT NULL,
        qa BOOLEAN NOT NULL DEFAULT FALSE,
        utm_source TEXT,
        utm_medium TEXT,
        utm_campaign TEXT,
        utm_content TEXT,
        utm_term TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS funnel_leads (
        id SERIAL PRIMARY KEY,
        test_id TEXT NOT NULL, // pragma: allowlist secret
        visitor_id TEXT NOT NULL,
        arm TEXT NOT NULL,
        qa BOOLEAN NOT NULL DEFAULT FALSE,
        full_name TEXT NOT NULL,
        zip TEXT NOT NULL,
        email TEXT NOT NULL,
        mobile TEXT NOT NULL,
        utm_source TEXT,
        utm_medium TEXT,
        utm_campaign TEXT,
        utm_content TEXT,
        utm_term TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS funnel_spend (
        arm TEXT PRIMARY KEY,
        amount DOUBLE PRECISION,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    storeKind = 'postgres';
    return pgPool;
  })().catch((error) => {
    pgReady = null;
    storeKind = 'memory';
    console.error('funnel store: Postgres unavailable, using in-process memory:', error.message);
    return null;
  });
  return pgReady;
}

async function recordEvent(row) {
  assertNoPiiInEvent(row);
  const pool = await ensurePg();
  if (pool) {
    await pool.query(
      `INSERT INTO funnel_events
        (test_id, arm, event, visitor_id, qa, utm_source, utm_medium, utm_campaign, utm_content, utm_term, created_at) // pragma: allowlist secret
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [row.testId, row.arm, row.event, row.visitorId, row.qa, row.utm_source, row.utm_medium, row.utm_campaign, row.utm_content, row.utm_term, row.timestamp], // pragma: allowlist secret
    );
    return row;
  }
  memory.events.push(row);
  return row;
}

function validLead(body) {
  const fullName = String((body && body.fullName) || '').trim().replace(/\s+/g, ' ');
  const zip = String((body && body.zip) || '').replace(/\D/g, '').slice(0, 5);
  const email = String((body && body.email) || '').trim().toLowerCase();
  let mobile = String((body && body.mobile) || '').replace(/\D/g, '');
  if (mobile.length === 11 && mobile.startsWith('1')) mobile = mobile.slice(1);
  const parts = fullName.split(' ');
  if (parts.length < 2 || parts[0].length < 2 || parts.slice(1).join(' ').length < 2) {
    return { ok: false, error: 'Please enter your first and last name.' };
  }
  if (!/^\d{5}$/.test(zip)) return { ok: false, error: 'Please enter a 5-digit ZIP Code.' }; // pragma: allowlist secret
  const prefix = zip.slice(0, 3);
  if (!config.host.zipPatterns.includes(prefix)) {
    return { ok: false, error: 'That ZIP Code is outside the service area.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please enter a valid email address.' }; // pragma: allowlist secret
  if (mobile.length !== 10) return { ok: false, error: 'Please enter a 10-digit US mobile number.' };
  return { ok: true, fullName, zip, email, mobile };
}

async function recordLead(body, assignment) {
  const checked = validLead(body);
  if (!checked.ok) {
    const error = new Error(checked.error);
    error.code = 'LEAD_INVALID';
    throw error;
  }
  const utm = assignment.utm || {};
  const row = {
    testId: config.testId, // pragma: allowlist secret
    visitorId: assignment.visitorId,
    arm: assignment.arm,
    qa: !!assignment.qa,
    fullName: checked.fullName,
    zip: checked.zip,
    email: checked.email,
    mobile: checked.mobile,
    utm_source: utm.utm_source || null,
    utm_medium: utm.utm_medium || null,
    utm_campaign: utm.utm_campaign || null,
    utm_content: utm.utm_content || null,
    utm_term: utm.utm_term || null,
    timestamp: new Date().toISOString(),
    crm: 'sandbox-local',
  };
  const pool = await ensurePg();
  if (pool) {
    await pool.query(
      `INSERT INTO funnel_leads
        (test_id, visitor_id, arm, qa, full_name, zip, email, mobile, utm_source, utm_medium, utm_campaign, utm_content, utm_term, created_at) // pragma: allowlist secret
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [row.testId, row.visitorId, row.arm, row.qa, row.fullName, row.zip, row.email, row.mobile, row.utm_source, row.utm_medium, row.utm_campaign, row.utm_content, row.utm_term, row.timestamp], // pragma: allowlist secret
    );
  } else {
    memory.leads.push(row);
  }
  return row;
}

async function setSpend(arm, amount) {
  if (arm !== 'control' && arm !== 'challenger') {
    const error = new Error('Unknown arm');
    error.code = 'UNKNOWN_ARM';
    throw error;
  }
  const value = amount === '' || amount == null ? null : Number(amount);
  if (value != null && (!Number.isFinite(value) || value < 0)) {
    const error = new Error('Spend must be a non-negative number');
    error.code = 'SPEND_INVALID';
    throw error;
  }
  const pool = await ensurePg();
  if (pool) {
    await pool.query(
      `INSERT INTO funnel_spend (arm, amount, updated_at) VALUES ($1,$2,NOW())
       ON CONFLICT (arm) DO UPDATE SET amount = EXCLUDED.amount, updated_at = NOW()`,
      [arm, value],
    );
  } else {
    memory.spend[arm] = value;
  }
  return value;
}

async function loadEvents() {
  const pool = await ensurePg();
  if (!pool) return memory.events.slice();
  const result = await pool.query(
    `SELECT arm, event, visitor_id AS "visitorId", qa, utm_source, utm_medium, utm_campaign, utm_content, utm_term, created_at AS timestamp
     FROM funnel_events WHERE test_id = $1`, // pragma: allowlist secret
    [config.testId], // pragma: allowlist secret
  );
  return result.rows;
}

async function loadLeads() {
  const pool = await ensurePg();
  if (!pool) return memory.leads.slice();
  const result = await pool.query(
    `SELECT visitor_id AS "visitorId", arm, qa, full_name AS "fullName", zip, email, mobile,
            utm_source, utm_medium, utm_campaign, utm_content, utm_term, created_at AS timestamp
     FROM funnel_leads WHERE test_id = $1 ORDER BY id`, // pragma: allowlist secret
    [config.testId], // pragma: allowlist secret
  );
  return result.rows;
}

async function loadSpend() {
  const pool = await ensurePg();
  if (!pool) return { ...memory.spend };
  const result = await pool.query('SELECT arm, amount FROM funnel_spend');
  const spend = { control: null, challenger: null };
  for (const row of result.rows) spend[row.arm] = row.amount == null ? null : Number(row.amount);
  return spend;
}

function uniqueVisitors(events, arm, eventName) {
  const ids = new Set();
  for (const row of events) {
    if (row.arm === arm && row.event === eventName) ids.add(row.visitorId);
  }
  return ids.size;
}

function rate(numer, denom) {
  if (!denom) return null;
  return numer / denom;
}

function normalCdf(z) {
  // Abramowitz and Stegun 7.1.26
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

function twoProportionPValue(x1, n1, x2, n2) {
  if (!n1 || !n2) return 1;
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const p = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return 1;
  const z = (p1 - p2) / se;
  return 2 * (1 - normalCdf(Math.abs(z)));
}

function armFunnel(events, arm) {
  const visitors = uniqueVisitors(events, arm, 'visit');
  const wizardStarts = uniqueVisitors(events, arm, 'wizard_start');
  const step4 = uniqueVisitors(events, arm, 'step4_zip');
  const step7 = uniqueVisitors(events, arm, 'step7_review');
  const gateSubmits = uniqueVisitors(events, arm, 'gate_submit');
  const callsBooked = uniqueVisitors(events, arm, 'call_booked');
  return {
    arm,
    visitors,
    wizardStarts,
    step4,
    step7,
    gateSubmits,
    callsBooked,
    rates: {
      wizardStart: rate(wizardStarts, visitors),
      step4: rate(step4, wizardStarts),
      step7: rate(step7, step4),
      gateSubmit: rate(gateSubmits, visitors),
      callBooked: rate(callsBooked, gateSubmits),
      overall: rate(callsBooked, visitors),
    },
  };
}

function costPer(spend, count) {
  if (spend == null || spend === '') return null;
  if (!count) return null;
  return spend / count;
}

function evaluateGuardrail(control, challenger) {
  const need = config.guardrail;
  const reasons = [];
  for (const arm of [control, challenger]) {
    if (arm.visitors < need.minVisitors) {
      reasons.push(`${arm.arm} needs ${need.minVisitors - arm.visitors} more visitors`);
    }
    if (arm.gateSubmits < need.minGateSubmits) {
      reasons.push(`${arm.arm} needs ${need.minGateSubmits - arm.gateSubmits} more gate submits`);
    }
  }
  const pValue = twoProportionPValue(control.gateSubmits, control.visitors, challenger.gateSubmits, challenger.visitors);
  const ready = reasons.length === 0;
  const significant = ready && pValue < need.alpha;
  let winner = null;
  if (significant) {
    const cRate = control.visitors ? control.gateSubmits / control.visitors : 0;
    const hRate = challenger.visitors ? challenger.gateSubmits / challenger.visitors : 0;
    winner = hRate === cRate ? null : (hRate > cRate ? 'challenger' : 'control');
  }
  return {
    ready: significant && !!winner,
    status: significant && winner ? 'winner' : 'not-enough',
    message: significant && winner ? `${winner} leads on gate-submit rate` : 'Not enough data yet',
    pValue,
    winner: significant ? winner : null,
    reasons: significant && winner ? [] : (reasons.length ? reasons : ['two-proportion z-test is not significant at p < 0.05']), // pragma: allowlist secret
    needed: {
      visitorsPerArm: need.minVisitors,
      gateSubmitsPerArm: need.minGateSubmits,
    },
  };
}

async function scoreboardData({ includeQa = false } = {}) {
  const events = (await loadEvents()).filter((row) => includeQa || !row.qa);
  const spend = await loadSpend();
  const control = armFunnel(events, 'control');
  const challenger = armFunnel(events, 'challenger');
  control.spend = spend.control;
  challenger.spend = spend.challenger;
  control.costPerLead = costPer(spend.control, control.gateSubmits);
  challenger.costPerLead = costPer(spend.challenger, challenger.gateSubmits);
  control.costPerCall = costPer(spend.control, control.callsBooked);
  challenger.costPerCall = costPer(spend.challenger, challenger.callsBooked);
  return {
    testId: config.testId, // pragma: allowlist secret
    store: storeDescription(),
    includeQa: !!includeQa,
    arms: { control, challenger },
    guardrail: evaluateGuardrail(control, challenger),
  };
}

function resetMemoryStore() {
  memory.events = [];
  memory.leads = [];
  memory.spend = { control: null, challenger: null };
}

function seedMemoryEvents(rows) {
  for (const row of rows) memory.events.push(row);
}

function injectHtml(html, assignment, previewBootstrap) {
  const boot = `<script>window.SCOPIFY_FUNNEL=${JSON.stringify(publicBootstrap(assignment))};</script>`;
  let text = html;
  if (previewBootstrap) text = text.replace(/<head(\s[^>]*)?>/i, (match) => match + previewBootstrap);
  text = text.replace(/<head(\s[^>]*)?>/i, (match) => match + boot);
  if (!text.includes('/funnel-experiment.js')) {
    text = text.replace('</body>', '<script src="/funnel-experiment.js"></script></body>');
  }
  return text;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      resolve(req.body);
      return;
    }
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) { resolve({}); return; }
      try { resolve(JSON.parse(raw)); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

function mountFunnelExperiment(app, { root, rewriteHtml }) {
  const indexFile = path.join(root, 'index.html');
  const scoreboardFile = path.join(root, 'scoreboard.html');

  app.get([config.trafficPath, `${config.trafficPath}/`], (req, res) => {
    const assignment = resolveAssignment(req, { assignIfMissing: true });
    res.setHeader('Set-Cookie', assignmentCookies(assignment));
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query || {})) {
      if (value == null) continue;
      params.set(key, String(Array.isArray(value) ? value[value.length - 1] : value));
    }
    const qs = params.toString();
    res.redirect(302, config.entryPath + (qs ? `?${qs}` : ''));
  });

  app.get([config.entryPath, `${config.entryPath}/`], async (req, res) => {
    const assignment = resolveAssignment(req, { assignIfMissing: true });
    res.setHeader('Set-Cookie', assignmentCookies(assignment));
    let html = fs.readFileSync(indexFile, 'utf8');
    if (typeof rewriteHtml === 'function') html = rewriteHtml(html);
    const { previewHostBootstrap } = require('./preview-hosts.cjs');
    html = injectHtml(html, assignment, previewHostBootstrap());
    if (process.env.SCOPIFY_EXTERNAL_ACTIONS !== 'enabled') {
      html = html.replace('</body>', '<a href="/backend/" style="position:fixed;bottom:12px;left:12px;z-index:2147483646;padding:8px 12px;background:#fff8e8;color:#5e4821;border:1px solid #d4a76a;border-radius:8px;font:12px system-ui,sans-serif;text-decoration:none;box-shadow:0 2px 8px #0001" aria-label="Preview mode: customer actions disabled. Open migration status.">Preview · Customer actions disabled</a></body>'); // pragma: allowlist secret
    }
    res.set('Cache-Control', 'no-store').type('html').send(html);
    try {
      await recordEvent(sanitizeEvent({ event: 'visit' }, assignment));
    } catch (error) {
      console.error('funnel visit event failed:', error.message);
    }
  });

  app.get([config.scoreboardPath, `${config.scoreboardPath}/`], (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    res.sendFile(scoreboardFile);
  });

  app.get('/funnel/config.json', (req, res) => {
    res.json({
      testId: config.testId, // pragma: allowlist secret
      arms: config.arms,
      guardrail: config.guardrail,
      store: storeDescription(),
    });
  });

  app.get('/funnel/scoreboard.json', async (req, res) => {
    try {
      const includeQa = String(req.query.includeQa || '') === '1';
      res.set('Cache-Control', 'no-store');
      res.json(await scoreboardData({ includeQa }));
    } catch (error) {
      res.status(500).json({ error: 'Scoreboard unavailable' });
    }
  });

  app.post('/funnel/event', async (req, res) => {
    try {
      const body = await readJson(req);
      const assignment = resolveAssignment(req, { assignIfMissing: true });
      res.setHeader('Set-Cookie', assignmentCookies(assignment));
      const row = sanitizeEvent(body, assignment);
      await recordEvent(row);
      res.json({ ok: true });
    } catch (error) {
      const status = error.code === 'PII_REFUSED' || error.code === 'UNKNOWN_EVENT' ? 400 : 500;
      res.status(status).json({ ok: false, error: error.message });
    }
  });

  app.post('/funnel/lead', async (req, res) => {
    try {
      const body = await readJson(req);
      const assignment = resolveAssignment(req, { assignIfMissing: true });
      res.setHeader('Set-Cookie', assignmentCookies(assignment));
      const lead = await recordLead(body, assignment);
      await recordEvent(sanitizeEvent({ event: 'gate_submit' }, assignment));
      res.json({
        ok: true,
        crm: 'sandbox-local',
        utm: {
          utm_source: lead.utm_source,
          utm_medium: lead.utm_medium,
          utm_campaign: lead.utm_campaign,
          utm_content: lead.utm_content,
          utm_term: lead.utm_term,
        },
      });
    } catch (error) {
      const status = error.code === 'LEAD_INVALID' ? 400 : 500;
      res.status(status).json({ ok: false, error: error.message });
    }
  });

  app.get('/funnel/lead-utm.json', async (req, res) => {
    const assignment = resolveAssignment(req, { assignIfMissing: false });
    const leads = await loadLeads();
    const mine = leads.filter((row) => row.visitorId === assignment.visitorId);
    const last = mine[mine.length - 1];
    if (!last) return res.status(404).json({ ok: false });
    res.json({
      ok: true,
      arm: last.arm,
      utm_source: last.utm_source,
      utm_medium: last.utm_medium,
      utm_campaign: last.utm_campaign,
      utm_content: last.utm_content,
      utm_term: last.utm_term,
    });
  });

  app.post('/funnel/spend', async (req, res) => {
    try {
      const body = await readJson(req);
      await setSpend(String(body.arm || ''), body.amount);
      res.json({ ok: true, spend: await loadSpend() });
    } catch (error) {
      res.status(400).json({ ok: false, error: error.message });
    }
  });
}

module.exports = {
  config,
  parseCookies,
  assignArmRandom,
  resolveAssignment,
  assignmentCookies,
  publicBootstrap,
  sanitizeEvent,
  hasPii,
  recordEvent,
  recordLead,
  validLead,
  setSpend,
  scoreboardData,
  evaluateGuardrail,
  twoProportionPValue,
  resetMemoryStore,
  seedMemoryEvents,
  loadLeads,
  loadEvents,
  storeDescription,
  mountFunnelExperiment,
  injectHtml,
};
