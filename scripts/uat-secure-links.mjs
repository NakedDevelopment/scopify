// Local UAT for read-only login, opaque links, and the architect landing.
// Sandbox-fake only. Does not call live hosts.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const links = require(path.join(root, 'lib/scopify-runtime/access-links.cjs'));
const shots = '/opt/cursor/artifacts';
mkdirSync(shots, { recursive: true });

const env = {
  ...process.env,
  SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
  DISABLE_CRON: '1',
  STRIPE_MODE: 'test',
  SCOPIFY_CRM_MODE: 'sandbox-fake',
  HUBSPOT_SANDBOX_TOKEN: '',
  HUBSPOT_SANDBOX_PORTAL_ID: '',
  HUBSPOT_ACCESS_TOKEN: '',
  HUBSPOT_TOKEN: '',
};

function start(name, script, port) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: {
      ...env,
      PORT: String(port),
      CLERK_PUBLISHABLE_KEY: env.CLERK_PUBLISHABLE_KEY || 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
      VITE_CLERK_PUBLISHABLE_KEY: env.VITE_CLERK_PUBLISHABLE_KEY || 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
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
      const req = require('node:http').get(`http://127.0.0.1:${port}/`, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > 15000) reject(new Error(`port ${port} did not open`));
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

const homeownerToken = links.mintLink({
  aud: 'homeowner', purpose: 'report', dealId: 'zzqa-deal-home', email: 'zzqa+homeowner@example.com',
});
const tampered = homeownerToken.slice(0, -4) + (homeownerToken.endsWith('aaaa') ? 'bbbb' : 'aaaa');
const northToken = links.mintLink({
  aud: 'architect', purpose: 'inbox', dealId: '*', email: 'zzqa.architect.north@example.com',
});
const southToken = links.mintLink({
  aud: 'architect', purpose: 'lead', dealId: 'zzqa-lead-south', email: 'zzqa.architect.south@example.com',
});

const children = [
  start('home', 'artifacts/scopify-homeowner/server.mjs', 24771),
  start('arch', 'artifacts/scopify-architect/server.mjs', 24772),
  start('api', 'artifacts/api-server/server.mjs', 24773),
];
const gate = proxy(24771, 24772, 24773);
await Promise.all([once(24771), once(24772), once(24773)]);
await new Promise((resolve) => gate.listen(24770, '127.0.0.1', resolve));

const browser = await chromium.launch();
const notes = [];
async function pageOf(width, height) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => {
    if (/\/architect\/sign-(in|up)/.test(page.url())) return;
    problems.push(String(error));
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const where = page.url();
    if (/\/architect\/sign-(in|up)/.test(where)) return;
    const text = msg.text();
    if (/status of 40[13]/.test(text)) return;
    problems.push(text);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (/scopifyapp\.com|netlify\.app|api\.hubapi\.com/i.test(url)) problems.push('live host ' + url);
    if (res.request().resourceType() === 'image' && res.status() >= 400) problems.push('broken image ' + url);
  });
  return { context, page, problems };
}

const desktop = await pageOf(1280, 800);
await desktop.page.goto('http://127.0.0.1:24770/myscopify', { waitUntil: 'networkidle' });
await desktop.page.fill('#email', 'zzqa+homeowner@example.com');
await desktop.page.fill('#last4', '0199');
await desktop.page.click('#gateBtn');
await desktop.page.waitForSelector('#paneProjects [data-report]', { timeout: 8000 });
const projects = await desktop.page.locator('#paneProjects .card.row').count();
const listText = await desktop.page.locator('#paneProjects').innerText();
if (projects !== 1) notes.push('expected one project, saw ' + projects);
if (!/zzqa test lane/i.test(listText)) notes.push('missing own address');
if (listText.includes('9 Other Lane')) notes.push('other homeowner leaked');
await desktop.page.screenshot({ path: path.join(shots, 'uat-homeowner-project.png'), fullPage: true });

const reportHref = await desktop.page.locator('#paneProjects a[data-report]').first().getAttribute('href');
if (!reportHref || !reportHref.includes('t=') || reportHref.includes('dealId=')) notes.push('report href ' + reportHref);
await desktop.page.goto('http://127.0.0.1:24770' + reportHref, { waitUntil: 'networkidle' });
await desktop.page.waitForSelector('#facts', { timeout: 8000 });
const reportText = await desktop.page.locator('body').innerText();
if (!reportText.includes('1 ZZQA Test Lane')) notes.push('report missing address');
if (reportText.includes('9 Other Lane')) notes.push('report leaked other project');
await desktop.page.screenshot({ path: path.join(shots, 'uat-homeowner-report.png'), fullPage: true });

await desktop.page.goto('http://127.0.0.1:24770/report.html?t=' + encodeURIComponent(tampered), { waitUntil: 'networkidle' });
const denied = await desktop.page.locator('#status').innerText();
if (!/not valid|no longer valid|could not open/i.test(denied)) notes.push('tamper text ' + denied);
if (denied.includes('ZZQA Test Lane')) notes.push('tamper leaked data');
await desktop.page.screenshot({ path: path.join(shots, 'uat-tampered-link.png'), fullPage: true });

await desktop.page.goto('http://127.0.0.1:24770/architect/leads?t=' + encodeURIComponent(northToken), { waitUntil: 'networkidle' });
await desktop.page.waitForSelector('#list article', { timeout: 8000 });
const northText = await desktop.page.locator('#list').innerText();
if (!northText.includes('ZZQA')) notes.push('north lead missing');
if (northText.includes('Other')) notes.push('north saw south lead');
await desktop.page.screenshot({ path: path.join(shots, 'uat-architect-leads.png'), fullPage: true });

const southDenied = await desktop.page.evaluate(async (token) => {
  const res = await fetch('/architect/.netlify/functions/get-qpo-detail?t=' + encodeURIComponent(token) + '&dealId=zzqa-lead-south');
  return { status: res.status, body: await res.text() };
}, southToken);
const northOnSouth = await desktop.page.evaluate(async (token) => {
  const res = await fetch('/architect/.netlify/functions/get-qpo-detail?t=' + encodeURIComponent(token) + '&dealId=zzqa-lead-south');
  return { status: res.status, body: await res.text() };
}, northToken);
if (southDenied.status !== 200 || !southDenied.body.includes('Other')) notes.push('south own lead ' + southDenied.status + ' ' + southDenied.body.slice(0, 160));
if (![401, 403, 404].includes(northOnSouth.status) || northOnSouth.body.includes('9 Other Lane')) {
  notes.push('cross architect ' + northOnSouth.status + ' ' + northOnSouth.body.slice(0, 180));
}

const landing = await pageOf(1280, 900);
await landing.page.goto('http://127.0.0.1:24770/architects', { waitUntil: 'networkidle' });
await landing.page.screenshot({ path: path.join(shots, 'uat-architects-desktop.png'), fullPage: true });
const home = await pageOf(1280, 900);
await home.page.goto('http://127.0.0.1:24770/', { waitUntil: 'networkidle' });
const title = await home.page.title();
if (!title.includes('Renovation, Remodel & New Home Cost Estimates')) notes.push('home title ' + title);
await home.page.screenshot({ path: path.join(shots, 'uat-homeowner-landing.png'), fullPage: true });

const mobile = await pageOf(390, 844);
await mobile.page.goto('http://127.0.0.1:24770/architects', { waitUntil: 'networkidle' });
await mobile.page.screenshot({ path: path.join(shots, 'uat-architects-mobile.png'), fullPage: true });
await mobile.page.click('a.btn');
await mobile.page.waitForURL('**/architect/sign-up**', { timeout: 8000 });
await mobile.page.screenshot({ path: path.join(shots, 'uat-architect-signup.png'), fullPage: true });
await mobile.page.goto('http://127.0.0.1:24770/architects');
await mobile.page.click('a.ghost');
await mobile.page.waitForURL('**/architect/sign-in**', { timeout: 8000 });

const problems = [...desktop.problems, ...landing.problems, ...home.problems, ...mobile.problems];
if (problems.length) notes.push('console ' + problems.join(' | '));

await browser.close();
gate.close();
for (const child of children) child.kill();
if (notes.length) {
  console.error(notes.join('\n'));
  process.exit(1);
}
console.log('uat ok');
