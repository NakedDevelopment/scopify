// Browser UAT for record-level route policy. Local only, sandbox-fake, ZZQA.
// Exits non-zero on failure. Does not call production hosts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { mintLink } = require(path.join(root, 'lib/scopify-runtime/access-links.cjs'));
const { assertRemoteUrlAllowed } = require(path.join(root, 'lib/scopify-runtime/forbidden-hosts.cjs'));

const shots = path.join(root, 'qa/2026-12-10-route-authz');
mkdirSync(shots, { recursive: true });

const notes = [];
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
  CLERK_SECRET_KEY: '',
  CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
  VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
};

function start(name, script, port, customerRoutes) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: {
      ...baseEnv,
      PORT: String(port),
      ...(customerRoutes ? { SCOPIFY_CUSTOMER_ROUTES: customerRoutes } : {}),
    },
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
    ['/img', backend],
  ];
  return createServer((req, res) => {
    const hit = targets.find(([prefix]) => (req.url || '').startsWith(prefix));
    const target = hit ? hit[1] : home;
    const upstream = require('node:http').request({
      hostname: '127.0.0.1',
      port: target,
      path: req.url,
      method: req.method,
      headers: req.headers,
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end('upstream');
    });
    req.pipe(upstream);
  });
}

function watch(page, problems) {
  page.on('request', (request) => {
    const url = request.url();
    if (!/^https?:/i.test(url)) return;
    try { assertRemoteUrlAllowed(url); }
    catch (error) {
      if (error.code === 'PRODUCTION_HOST_REFUSED') problems.push(`outbound ${url}`);
    }
  });
  page.on('response', (res) => {
    const url = res.url();
    if (/scopifyapp\.com|sweebearchitecture\.com|netlify\.|api\.hubapi\.com/i.test(url)) {
      problems.push(`live host ${url}`);
    }
  });
}

const homeownerToken = mintLink({
  aud: 'homeowner', purpose: 'report', dealId: 'zzqa-deal-home', email: 'zzqa+homeowner@example.com',
});
const tampered = homeownerToken.slice(0, -4) + (homeownerToken.endsWith('aaaa') ? 'bbbb' : 'aaaa');
const northToken = mintLink({
  aud: 'architect', purpose: 'inbox', dealId: '*', email: 'zzqa.architect.north@example.com',
});
const northLead = mintLink({
  aud: 'architect', purpose: 'lead', dealId: 'zzqa-lead-north', email: 'zzqa.architect.north@example.com',
});

async function boot(customerRoutes, ports) {
  const children = [
    start('home', 'artifacts/scopify-homeowner/server.mjs', ports.home, customerRoutes),
    start('arch', 'artifacts/scopify-architect/server.mjs', ports.arch, customerRoutes),
    start('api', 'artifacts/api-server/server.mjs', ports.api, customerRoutes),
  ];
  await Promise.all([once(ports.home), once(ports.arch), once(ports.api)]);
  const gate = proxy(ports.home, ports.arch, ports.api);
  await new Promise((resolve) => gate.listen(ports.proxy, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${ports.proxy}`;
  assertRemoteUrlAllowed(`${origin}/`);
  return { children, gate, origin };
}

async function stop(running) {
  running.gate.close();
  for (const child of running.children) child.kill();
  await new Promise((resolve) => setTimeout(resolve, 400));
}

const browser = await chromium.launch({ headless: true });
const sandbox = await boot('sandbox', { home: 24881, arch: 24882, api: 24883, proxy: 24880 });

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  watch(page, problems);

  await page.goto(`${sandbox.origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button[data-go="1"]', { timeout: 15000 });
  const title = await page.title();
  if (!title.includes('Renovation, Remodel & New Home Cost Estimates')) notes.push(`U1 title ${title}`);
  await page.screenshot({ path: path.join(shots, 'u1-landing.png'), fullPage: false });
  await page.click('button[data-go="1"]');
  await page.waitForSelector('text=Property ZIP code', { timeout: 8000 });
  await page.screenshot({ path: path.join(shots, 'u1-calculator.png'), fullPage: false });

  await page.goto(`${sandbox.origin}/myscopify`, { waitUntil: 'domcontentloaded' });
  await page.fill('#email', 'zzqa+homeowner@example.com');
  await page.fill('#last4', '0199');
  await page.click('#gateBtn');
  await page.waitForSelector('#paneProjects', { timeout: 8000 });
  const projects = await page.locator('#paneProjects').innerText();
  if (!/zzqa test lane/i.test(projects)) notes.push(`U2 missing own project: ${projects.slice(0, 240)}`);
  if (projects.includes('9 Other Lane')) notes.push('U2 leaked the other project');
  await page.screenshot({ path: path.join(shots, 'u2-myscopify.png'), fullPage: false });

  await page.goto(`${sandbox.origin}/report.html?t=${encodeURIComponent(tampered)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#status', { timeout: 8000 });
  const tamperText = await page.locator('#status').innerText();
  if (!/not valid/i.test(tamperText)) notes.push(`U2 tamper text ${tamperText}`);
  if (/ZZQA Test Lane/i.test(tamperText)) notes.push('U2 tamper leaked the project');
  await page.screenshot({ path: path.join(shots, 'u2-tampered.png'), fullPage: false });

  await page.goto(`${sandbox.origin}/architect/leads?t=${encodeURIComponent(northToken)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#list article', { timeout: 8000 });
  const northText = await page.locator('#list').innerText();
  if (!northText.includes('ZZQA')) notes.push(`U3 north lead missing: ${northText.slice(0, 240)}`);
  if (northText.includes('Other')) notes.push(`U3 north saw another lead: ${northText.slice(0, 240)}`);
  await page.screenshot({ path: path.join(shots, 'u3-north-leads.png'), fullPage: false });

  const crossed = await page.evaluate(async (token) => {
    const res = await fetch(`/architect/.netlify/functions/get-qpo-detail?t=${encodeURIComponent(token)}&dealId=zzqa-lead-south`);
    return { status: res.status, body: await res.text() };
  }, northLead);
  if (![403, 404].includes(crossed.status) || crossed.body.includes('9 Other Lane') || crossed.body.includes('Other Homeowner')) {
    notes.push(`U3 cross ${crossed.status} ${crossed.body.slice(0, 180)}`);
  }
  await page.goto(`${sandbox.origin}/architect/leads?t=${encodeURIComponent(northLead)}&dealId=zzqa-lead-south`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#status', { timeout: 8000 });
  const denied = await page.locator('#status').innerText();
  if (!/not valid/i.test(denied)) notes.push(`U3 denied text ${denied}`);
  if (denied.includes('9 Other Lane') || denied.includes('Other Homeowner')) notes.push('U3 denial leaked the south lead');
  await page.screenshot({ path: path.join(shots, 'u3-south-denied.png'), fullPage: false });

  const unknownContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const unknownPage = await unknownContext.newPage();
  watch(unknownPage, problems);
  await unknownPage.goto(`${sandbox.origin}/myscopify`, { waitUntil: 'domcontentloaded' });
  await unknownPage.fill('#email', 'nobody@example.com');
  await unknownPage.fill('#last4', '0199');
  await unknownPage.click('#gateBtn');
  await unknownPage.waitForFunction(() => {
    const el = document.querySelector('#gateErr');
    return el && !el.classList.contains('hidden') && el.textContent.includes('No account found');
  }, { timeout: 8000 });
  const unknown = await unknownPage.locator('#gateErr').innerText();
  if (!unknown.includes('No account found')) notes.push(`U5 text ${unknown}`);
  const status = await unknownPage.evaluate(async () => {
    const res = await fetch('/backend/.netlify/functions/homeowner-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com', phoneLast4: '0199' }),
    });
    const body = await res.json();
    return { status: res.status, code: body.code };
  });
  if (status.status !== 404 || status.code !== 'ACCOUNT_NOT_FOUND') notes.push(`U5 api ${JSON.stringify(status)}`);
  await unknownPage.screenshot({ path: path.join(shots, 'u5-unknown-email.png'), fullPage: false });
  await unknownContext.close();

  if (problems.length) notes.push(problems.join(' | '));
  await context.close();
} finally {
  await stop(sandbox);
}

const closed = await boot(undefined, { home: 24891, arch: 24892, api: 24893, proxy: 24890 });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  watch(page, problems);
  await page.goto(`${closed.origin}/api/update-profile`, { waitUntil: 'domcontentloaded' });
  const gateBody = await page.locator('body').innerText();
  // With no Clerk session the request never reaches the migration body.
  // AUTH_UNAVAILABLE, SIGN_IN_REQUIRED, and MIGRATION_SAFE_MODE are all
  // closed. A 200 practice payload would be a failure.
  if (!/AUTH_UNAVAILABLE|SIGN_IN_REQUIRED|MIGRATION_SAFE_MODE|Secure sign-in is required|Customer workflows remain disabled|temporarily unavailable/i.test(gateBody)) {
    notes.push(`U4 gate ${gateBody.slice(0, 240)}`);
  }
  if (/\"qpos\"|practice access|update-profile succeeded/i.test(gateBody)) notes.push('U4 route opened');
  await page.screenshot({ path: path.join(shots, 'u4-closed-gate.png'), fullPage: false });
  await page.goto(`${closed.origin}/backend/`, { waitUntil: 'domcontentloaded' });
  const backendText = await page.locator('body').innerText();
  if (!/migration-safe|Customer actions remain disabled/i.test(backendText)) notes.push(`U4 backend ${backendText.slice(0, 240)}`);
  await page.screenshot({ path: path.join(shots, 'u4-backend-status.png'), fullPage: false });
  if (problems.length) notes.push(`U4 ${problems.join(' | ')}`);
  await context.close();
} finally {
  await stop(closed);
  await browser.close();
}

if (notes.length) {
  console.error(notes.join('\n'));
  process.exit(1);
}
console.log('uat-route-authz ok');
