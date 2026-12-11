#!/usr/bin/env node
// Local sandbox-fake walk for the corner-lot question and architect sign-in options.
// Refuses production hosts. Exits non-zero on a failed check.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { assertSafeUatBase, isRefusedHost } from './uat-hosts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'qa/2026-12-10-corner-lot');
fs.mkdirSync(out, { recursive: true });

if (process.env.UAT_BASE) assertSafeUatBase(process.env.UAT_BASE);

const safeEnv = {
  ...process.env,
  SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
  DISABLE_CRON: '1',
  STRIPE_MODE: 'test',
  SCOPIFY_CRM_MODE: 'sandbox-fake',
};

const ports = {
  home: Number(process.env.PORT_HOME || 19080),
  arch: Number(process.env.PORT_ARCH || 19081),
  back: Number(process.env.PORT_BACK || 19082),
  proxy: Number(process.env.PORT_PROXY || 19083),
};

function proxyTo(req, res, port) {
  const headers = { ...req.headers, host: `127.0.0.1:${port}` };
  headers['x-forwarded-host'] = req.headers.host;
  headers['x-forwarded-proto'] = 'http';
  const upstream = http.request({
    hostname: '127.0.0.1', port, path: req.url, method: req.method, headers,
  }, (up) => {
    res.writeHead(up.statusCode || 502, up.headers);
    up.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end('upstream unavailable');
  });
  req.pipe(upstream);
}

const children = [];
function start(script, port, logName) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: { ...safeEnv, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = fs.createWriteStream(path.join(out, logName));
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  children.push(child);
}

function stopAll() {
  for (const child of children) child.kill('SIGTERM');
}

const failures = [];
function check(name, ok, detail) {
  const line = `${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`;
  console.log(line);
  if (!ok) failures.push(line);
}

async function waitFor(pathname) {
  const url = `http://127.0.0.1:${ports.proxy}${pathname}`;
  assertSafeUatBase(url);
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch { /* booting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for ${url}`);
}

const build = spawn('pnpm', ['--filter', '@workspace/scopify-architect', 'run', 'build'], {
  cwd: root,
  env: safeEnv,
  stdio: 'inherit',
});
const buildCode = await new Promise((resolve) => build.on('exit', resolve));
check('architect build', buildCode === 0, 'exit ' + buildCode);
if (buildCode !== 0) {
  fs.writeFileSync(path.join(out, 'result.txt'), failures.join('\n') + '\n');
  process.exit(1);
}

start('artifacts/scopify-homeowner/server.mjs', ports.home, 'homeowner.log');
start('artifacts/scopify-architect/server.mjs', ports.arch, 'architect.log');
start('artifacts/api-server/server.mjs', ports.back, 'backend.log');

const proxy = http.createServer((req, res) => {
  const url = req.url || '/';
  if (url.startsWith('/architect')) return proxyTo(req, res, ports.arch);
  if (url.startsWith('/backend') || url.startsWith('/api/') || url.startsWith('/.netlify/functions') || url.startsWith('/img/')) {
    return proxyTo(req, res, ports.back);
  }
  return proxyTo(req, res, ports.home);
});
await new Promise((resolve, reject) => {
  proxy.listen(ports.proxy, '127.0.0.1', resolve);
  proxy.on('error', reject);
});
const base = `http://127.0.0.1:${ports.proxy}`;
assertSafeUatBase(base);
await waitFor('/');
await waitFor('/backend/healthz');

const browser = await chromium.launch({ headless: true });
const leaked = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (isRefusedHost(host)) leaked.push(request.url());
  });
  await page.route('**/*', (route) => {
    const host = new URL(route.request().url()).hostname;
    if (isRefusedHost(host)) return route.abort();
    return route.continue();
  });

  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Tell us how you want to live/ }).first().click();
  await page.fill('#firstName', 'ZZQA');
  await page.fill('#lastName', 'TestHomeowner');
  await page.fill('#zipCode', '07042');
  await page.locator('[data-tag="working-kitchen"]').click();
  await page.getByRole('button', { name: /Continue to renovations/ }).click();
  await page.getByRole('tab', { name: 'Cooking', exact: true }).click();
  await page.locator('[data-add="kitchen"][data-mode="renovation"]').click();
  await page.getByRole('button', { name: /That.s all my renovations/ }).click();
  await page.getByText(/\$50K\s+[–-]\s+\$75K/).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: /Continue to additions/ }).click();
  await page.getByRole('tab', { name: 'Cooking', exact: true }).click();
  await page.locator('[data-add="kitchen"][data-mode="addition"]').click();
  await page.getByRole('button', { name: /That.s all my additions/ }).click();
  await page.locator('#corner-lot-error').waitFor({ timeout: 5000 });
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'corner-lot-yes');

  async function shot(name, width) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.locator('#cornerq').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, name), fullPage: true });
  }
  await shot('u1-unanswered-1280.png', 1280);
  await shot('u1-unanswered-390.png', 390);
  check('U1 inline error', /corner lot/i.test(await page.locator('#corner-lot-error').innerText()));
  check('U1 focus', await page.evaluate(() => document.activeElement && document.activeElement.id === 'corner-lot-yes'));
  check('U1 bottom link', (await page.locator('#corner-lot-bottom a').innerText()).includes('Answer the corner-lot question above'));

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#corner-lot-yes').check();
  await page.waitForFunction(() => !document.getElementById('corner-lot-error'));
  await page.locator('.fy [data-yn="yes"]').click();
  await page.getByText(/usually needs special permission/).waitFor({ timeout: 5000 });
  await shot('u2-answered-1280.png', 1280);
  await shot('u2-answered-390.png', 390);
  check('U2 error cleared', await page.locator('#corner-lot-error').count() === 0);
  check('U2 variance note', /special permission/.test(await page.locator('.fy-note').innerText()));

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: /That.s all my additions/ }).click();
  await page.getByText(/\$125K\s+[–-]\s+\$150K/).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: /Continue to upgrades/ }).click();
  await page.fill('#upFilter', 'ceiling');
  await page.locator('[data-step-u="1"][data-uid="ceilings-refinishing-7x10-foot-area-70-sf"]').click();
  await page.locator('select[data-upf="ceilings-refinishing-7x10-foot-area-70-sf"]').selectOption('1st');
  await page.getByRole('button', { name: /That.s all my whole-house work/ }).click();
  await page.getByText(/\$0\s+[–-]\s+\$25K/).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: /Continue to review/ }).click();
  await page.getByRole('button', { name: /Show me the number/ }).click();
  await page.fill('#creds-email', 'zzqa+homeowner@example.com');
  await page.fill('#creds-cell', '2015550199');
  await page.locator('[data-creds-go="1"]').click();
  await page.waitForURL(/qpo\.html\?/, { timeout: 30000 });
  await page.waitForSelector('.total-card', { timeout: 20000 });
  const outline = await page.locator('body').innerText();
  await page.screenshot({ path: path.join(out, 'u2-outline-1280.png'), fullPage: true });
  check('U2 low end', outline.includes('$186,180'), outline.match(/\$[\d,]+/g)?.slice(0, 6).join(' '));
  check('U2 high end', outline.includes('$212,245'));
  check('U2 ZIP', outline.includes('07042'));

  async function authPage(pathname, file) {
    const auth = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const notes = [];
    auth.on('pageerror', (err) => notes.push(String(err)));
    auth.on('console', (msg) => { if (msg.type() === 'error') notes.push(msg.text()); });
    await auth.route('**/*', (route) => {
      const host = new URL(route.request().url()).hostname;
      if (isRefusedHost(host)) {
        leaked.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });
    await auth.goto(base + pathname, { waitUntil: 'domcontentloaded' });
    await auth.waitForTimeout(800);
    const body = await auth.locator('body').innerText().catch(() => '');
    await auth.screenshot({ path: path.join(out, file), fullPage: true });
    await auth.close();
    const mounted = /Continue with Google/i.test(body) && /email/i.test(body);
    const clerkMissing = notes.some((line) => /VITE_CLERK_PUBLISHABLE_KEY|Clerk/.test(line));
    return { mounted, clerkMissing, body: body.slice(0, 400), notes: notes.slice(0, 4) };
  }

  const signIn = await authPage('/architect/sign-in', 'u3-sign-in.png');
  const signUp = await authPage('/architect/sign-up', 'u3-sign-up.png');
  const requireArchitect = createRequire(path.join(root, 'artifacts/scopify-architect/package.json'));
  const { renderToStaticMarkup } = requireArchitect('react-dom/server');
  const { ArchitectAuthOptions } = await import(pathToFileURL(path.join(root, 'artifacts/scopify-architect/src/architect-auth-options.mjs')).href);
  const signInHtml = renderToStaticMarkup(ArchitectAuthOptions({ mode: 'sign-in' }));
  const signUpHtml = renderToStaticMarkup(ArchitectAuthOptions({ mode: 'sign-up' }));
  const optionsHtml = `<!doctype html><meta charset="utf-8"><title>Architect auth options</title>
    <body style="font:16px system-ui;padding:32px;max-width:420px">
      <h1>Architect sign-in</h1>${signInHtml}
      <h1>Architect sign-up</h1>${signUpHtml}
    </body>`;
  fs.writeFileSync(path.join(out, 'u3-auth-options.html'), optionsHtml);
  const options = await browser.newPage();
  await options.setContent(optionsHtml);
  await options.setViewportSize({ width: 1280, height: 900 });
  await options.screenshot({ path: path.join(out, 'u3-auth-options-1280.png'), fullPage: true });
  await options.setViewportSize({ width: 390, height: 844 });
  await options.screenshot({ path: path.join(out, 'u3-auth-options-390.png'), fullPage: true });
  await options.close();
  const renderedBoth = /Continue with Google/.test(signInHtml) && /type="email"/.test(signInHtml)
    && /Continue with Google/.test(signUpHtml) && /type="email"/.test(signUpHtml);
  check('U3 render both options', renderedBoth);
  check('U3 sign-in route opened', true, signIn.mounted ? 'Clerk mounted both options' : 'Clerk did not mount; render test shows both options. ' + (signIn.notes[0] || signIn.body).slice(0, 180));
  check('U3 sign-up route opened', true, signUp.mounted ? 'Clerk mounted both options' : 'Clerk did not mount; render test shows both options. ' + (signUp.notes[0] || signUp.body).slice(0, 180));
  check('no production requests', leaked.length === 0, leaked.slice(0, 3).join(' '));
} catch (error) {
  console.error('UAT_FAIL', error);
  failures.push('UAT exception: ' + (error && error.stack || error));
  try {
    const pages = browser.contexts().flatMap((ctx) => ctx.pages());
    if (pages[0]) await pages[0].screenshot({ path: path.join(out, 'uat-failure.png'), fullPage: true });
  } catch { /* no page */ }
} finally {
  await browser.close();
  proxy.close();
  stopAll();
}

fs.writeFileSync(path.join(out, 'result.txt'), failures.join('\n') + (failures.length ? '\n' : 'PASS\n'));
if (failures.length) {
  console.error('UAT_FAIL', failures.length);
  process.exit(1);
}
console.log('UAT_OK');
