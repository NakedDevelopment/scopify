#!/usr/bin/env node
// Browser UAT for the database mirror. Sandbox-fake, ZZQA only.
// Runs the homeowner flow once with the mirror off and once with it on
// against a local throwaway Postgres. Exits non-zero on failure.
// Does not call live HubSpot, Stripe, or production hosts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'lib/scopify-runtime/package.json'));
const { Client } = require('pg');
const { applyMigrations } = require('./test-postgres.cjs');

const shots = path.join(root, 'qa/2026-12-10-db-mirror');
mkdirSync(shots, { recursive: true });
const EMAIL = 'zzqa+homeowner@example.com';
const PHONE = '2015550199';
const LAST4 = '0199';
const notes = [];
let failed = false;

function fail(message) {
  failed = true;
  notes.push('FAIL ' + message);
  console.error('FAIL', message);
}

const baseEnv = {
  ...process.env,
  SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
  DISABLE_CRON: '1',
  STRIPE_MODE: 'test',
  SCOPIFY_CRM_MODE: 'sandbox-fake',
  HUBSPOT_SANDBOX_TOKEN: '',
  HUBSPOT_SANDBOX_PORTAL_ID: '',
  HUBSPOT_ACCESS_TOKEN: '',
  HUBSPOT_TOKEN: '',
  HUBSPOT_LIVE_READ_TOKEN: '',
  SCOPIFY_HUBSPOT_LIVE_READ: '',
  CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
  VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
};

function start(name, script, port, extra) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: { ...baseEnv, ...extra, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on('data', (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  return child;
}

function once(port) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const probe = () => {
      const req = require('node:http').get(`http://127.0.0.1:${port}/healthz`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else if (Date.now() - started > 20000) reject(new Error(`port ${port} status ${res.statusCode}`));
        else setTimeout(probe, 200);
      });
      req.on('error', () => {
        if (Date.now() - started > 20000) reject(new Error(`port ${port} did not open`));
        else setTimeout(probe, 200);
      });
    };
    probe();
  });
}

function proxy(home, architect, backend) {
  const targets = [
    ['/architect', architect],
    ['/backend', backend],
    ['/api', backend],
    ['/.netlify/functions', backend],
  ];
  return createServer((req, res) => {
    const hit = targets.find(([prefix]) => (req.url || '').startsWith(prefix));
    const target = hit ? hit[1] : home;
    const upstream = require('node:http').request({
      hostname: '127.0.0.1', port: target, path: req.url, method: req.method, headers: req.headers,
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', () => { res.writeHead(502); res.end('upstream'); });
    req.pipe(upstream);
  });
}

async function boot(mirror, databaseUrl) {
  const extra = {
    SCOPIFY_DB_MIRROR: mirror,
    DATABASE_URL: databaseUrl || '',
  };
  const children = [
    start('home', 'artifacts/scopify-homeowner/server.mjs', 4191, extra),
    start('arch', 'artifacts/scopify-architect/server.mjs', 4192, extra),
    start('api', 'artifacts/api-server/server.mjs', 4193, extra),
  ];
  await Promise.all([
    once(4191),
    once(4192).catch(() => oncePath(4192, '/architect/healthz')),
    once(4193),
  ]);
  const gate = proxy(4191, 4192, 4193);
  await new Promise((resolve) => gate.listen(4190, '127.0.0.1', resolve));
  return { children, gate };
}

function oncePath(port, pathName) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const probe = () => {
      const req = require('node:http').get(`http://127.0.0.1:${port}${pathName}`, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > 20000) reject(new Error(`port ${port} did not open`));
        else setTimeout(probe, 200);
      });
    };
    probe();
  });
}

async function stop(stack) {
  stack.gate.close();
  for (const child of stack.children) child.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 400));
}

async function runFlow(page, label) {
  const shot = async (name) => {
    const file = path.join(shots, `${label}-${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    notes.push(file);
    console.log('screenshot', file);
  };
  await page.goto('http://127.0.0.1:4190/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Tell us how you want to live/ }).first().click();
  await page.fill('#firstName', 'ZZQA');
  await page.fill('#lastName', 'TestHomeowner');
  await page.fill('#zipCode', '07042');
  await page.locator('[data-tag="open-concept-living"]').click();
  await page.locator('[data-tag="working-kitchen"]').click();
  await page.getByRole('button', { name: /Continue to renovations/ }).click();
  await page.getByRole('tab', { name: 'Cooking', exact: true }).click();
  await page.locator('[data-add="kitchen"][data-mode="renovation"]').click();
  const bandResponse = page.waitForResponse((response) => response.url().includes('/section-band') && response.request().method() === 'POST');
  await page.getByRole('button', { name: /That’s all my renovations|That's all my renovations/ }).click();
  const band = await bandResponse;
  if (band.status() !== 200) fail(`${label} section-band HTTP ${band.status()}`);
  await page.getByRole('button', { name: /Continue to additions/ }).click();
  await page.getByRole('button', { name: /No additions/ }).click();
  await page.getByRole('button', { name: /Continue to upgrades/ }).click();
  await page.getByRole('button', { name: /No whole-house work/ }).click();
  await page.getByRole('button', { name: /Continue to review/ }).click();
  await page.getByRole('button', { name: /Show me the number/ }).click();
  await page.fill('#creds-email', EMAIL);
  await page.fill('#creds-cell', PHONE);
  let dealId = '';
  page.on('response', async (res) => {
    if (!res.url().includes('/get-qpo') || !res.ok()) return;
    try {
      const body = await res.json();
      if (body && body.dealId) dealId = String(body.dealId);
    } catch { /* a later reader owns the body */ }
  });
  await page.locator('[data-creds-go="1"]').click();
  await page.waitForURL(/\/qpo\.html/, { timeout: 25000 });
  await page.waitForSelector('.total-card', { timeout: 20000 });
  if (!dealId) fail(`${label} outline loaded without a deal id`);
  const outline = await page.locator('body').innerText();
  if (!/07042/.test(outline)) fail(`${label} outline missing ZIP`);
  await shot('outline');
  await page.locator('#btn-find-architects').click();
  await page.waitForSelector('.architect-card-v2', { timeout: 20000 });
  const north = page.locator('.architect-card-v2', { hasText: 'ZZQA North' });
  if (await north.count() < 1) fail(`${label} ZZQA North was not matched`);
  await north.first().click();
  await shot('architects');
  await page.locator('#btn-send-all').click();
  await page.fill('#street-address', '1 ZZQA Test Lane');
  await page.fill('#city', 'Montclair');
  await page.locator('#hq-floors [data-val="2"]').click();
  await page.locator('#hq-shape [data-val="story"]').click();
  await page.locator('#hq-foundation [data-val="fullBasement"]').click();
  await page.locator('#btn-confirm-send').click();
  await page.locator('.snd-go').click({ timeout: 20000 });
  await page.waitForURL(/\/(qpo\.html|myscopify)/, { timeout: 20000 });
  const accepted = await page.evaluate(async (id) => {
    const response = await fetch('/backend/.netlify/functions/sandbox-accept-qpo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceDealId: id }),
    });
    return { status: response.status, body: await response.json() };
  }, dealId);
  console.log(label, 'accept', accepted.status, accepted.body && accepted.body.status);
  if (accepted.status !== 200) fail(`${label} accept ${accepted.status}`);
  const northAccepted = (accepted.body.accepted || []).some((row) => /zzqa\.architect\.north@example.com/.test(row.architect || ''));
  if (!northAccepted) fail(`${label} ZZQA North did not accept`);
  await page.goto('http://127.0.0.1:4190/myscopify', { waitUntil: 'domcontentloaded' });
  const projectButton = page.getByRole('link', { name: 'View Project Outline' }).or(page.getByRole('button', { name: 'View Project Outline' }));
  await page.waitForFunction(() => {
    const shown = (el) => el && el.offsetParent !== null;
    const ready = [...document.querySelectorAll('a,button')].some((button) => shown(button) && /View Project Outline/.test(button.textContent || ''));
    return ready || shown(document.querySelector('#email'));
  }, { timeout: 15000 });
  if (!await projectButton.first().isVisible().catch(() => false)) {
    await page.fill('#email', EMAIL);
    await page.fill('#last4', LAST4);
    await page.locator('#gateBtn').click();
  }
  await projectButton.first().waitFor({ state: 'visible', timeout: 15000 });
  const projects = await page.locator('#paneProjects').innerText();
  console.log(label, 'myscopify', projects.replace(/\s+/g, ' ').slice(0, 240));
  if (!/07042|ZZQA|outline|Test Lane/i.test(projects)) fail(`${label} myScopify did not show the outline`);
  await shot('myscopify');
  return dealId;
}

async function backendShot(page, label, expected) {
  await page.goto('http://127.0.0.1:4190/backend/', { waitUntil: 'domcontentloaded' });
  const text = await page.locator('body').innerText();
  const file = path.join(shots, `${label}-backend.png`);
  await page.screenshot({ path: file, fullPage: true });
  notes.push(file);
  if (!/sandbox-fake/i.test(text)) fail(`${label} backend missing sandbox-fake`);
  if (!new RegExp(`Database\\s+${expected}`, 'i').test(text)) fail(`${label} database line wanted ${expected}`);
  if (/postgres:\/\/|HUBSPOT_|sk_live_|sk_test_|Bearer /i.test(text)) fail(`${label} backend showed a secret`);
  console.log(label, 'backend database', expected);
}

async function queryMirror(databaseUrl, dealId) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const totals = await client.query(
      `SELECT (SELECT count(*)::int FROM crm_mirror_contacts) AS contacts,
              (SELECT count(*)::int FROM crm_mirror_deals) AS deals`,
    );
    const contacts = await client.query(
      `SELECT hubspot_id FROM crm_mirror_contacts
       WHERE portal_id = 'sandbox-fake' AND lower(properties->>'email') = $1`,
      [EMAIL],
    );
    const deals = dealId ? await client.query(
      `SELECT hubspot_id FROM crm_mirror_deals
       WHERE portal_id = 'sandbox-fake' AND hubspot_id = $1`,
      [dealId],
    ) : { rowCount: 0 };
    const dupes = await client.query(
      `SELECT hubspot_id FROM crm_mirror_deals
       GROUP BY portal_id, hubspot_id HAVING count(*) > 1`,
    );
    await client.query('COMMIT');
    return {
      contacts: contacts.rowCount,
      deals: deals.rowCount,
      dupes: dupes.rowCount,
      totalContacts: totals.rows[0].contacts,
      totalDeals: totals.rows[0].deals,
    };
  } finally {
    await client.end();
  }
}

const admin = new Client({
  host: '127.0.0.1', port: 5432, user: 'scopify', password: 'scopify', database: 'postgres',
});
await admin.connect();
const dbName = `scopify_uat_${process.pid}`;
await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
await admin.query(`CREATE DATABASE ${dbName}`);
const databaseUrl = `postgres://scopify:scopify@127.0.0.1:5432/${dbName}`;
const schema = new Client({ connectionString: databaseUrl });
await schema.connect();
await applyMigrations(schema);
await schema.end();

const browser = await chromium.launch({ headless: true });
try {
  let stack = await boot('off', '');
  let page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('response', (res) => {
    if (/scopifyapp\.com|netlify\.app|api\.hubapi\.com/i.test(res.url())) fail('live host ' + res.url());
  });
  try {
    await backendShot(page, 'off', 'off');
    await runFlow(page, 'off');
    const empty = await queryMirror(databaseUrl, '');
    if (empty.totalContacts !== 0 || empty.totalDeals !== 0) {
      fail(`mirror off wrote rows contacts=${empty.totalContacts} deals=${empty.totalDeals}`);
    } else notes.push('mirror off left the local database empty');
  } catch (error) {
    fail(String(error && error.stack || error));
    await page.screenshot({ path: path.join(shots, 'off-failure.png'), fullPage: true }).catch(() => {});
  } finally {
    await page.close();
    await stop(stack);
  }

  stack = await boot('on', databaseUrl);
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('response', (res) => {
    if (/scopifyapp\.com|netlify\.app|api\.hubapi\.com/i.test(res.url())) fail('live host ' + res.url());
  });
  try {
    await backendShot(page, 'on', 'mirror');
    const dealId = await runFlow(page, 'on');
    const rows = await queryMirror(databaseUrl, dealId);
    console.log('mirror rows', rows, 'deal', dealId);
    notes.push(`mirror on deal ${dealId} contacts ${rows.contacts} deals ${rows.deals}`);
    if (rows.contacts !== 1) fail(`expected one ZZQA contact mirror row, saw ${rows.contacts}`);
    if (rows.deals !== 1) fail(`expected one ZZQA deal mirror row, saw ${rows.deals}`);
    if (rows.dupes !== 0) fail('duplicate deal mirror rows');
  } catch (error) {
    fail(String(error && error.stack || error));
    await page.screenshot({ path: path.join(shots, 'on-failure.png'), fullPage: true }).catch(() => {});
  } finally {
    await page.close();
    await stop(stack);
  }
} finally {
  await browser.close();
  await admin.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [dbName],
  ).catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${dbName}`).catch(() => {});
  await admin.end();
}

console.log(notes.join('\n'));
if (failed) {
  console.error('UAT_FAIL');
  process.exit(1);
}
console.log('UAT_OK');
