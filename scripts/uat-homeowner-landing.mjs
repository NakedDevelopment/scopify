/**
 * Read-only landing parity check.
 * Production (app.scopifyapp.com) is loaded and screenshotted only.
 * No forms are submitted and no accounts are created there.
 *
 * Local servers:
 *   PORT_HOME, PORT_ARCH, PORT_BACK, PORT_PROXY
 */
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const out = process.env.UAT_OUT || '/tmp/landing-uat';
fs.mkdirSync(out, { recursive: true });

const ports = {
  home: Number(process.env.PORT_HOME || 18080),
  arch: Number(process.env.PORT_ARCH || 18081),
  back: Number(process.env.PORT_BACK || 18082),
  proxy: Number(process.env.PORT_PROXY || 18083),
};

const children = [];
function start(script, port, logName) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
      DISABLE_CRON: '1',
      STRIPE_MODE: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = fs.createWriteStream(path.join(out, logName));
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  children.push(child);
}

if (process.env.UAT_REUSE_SERVERS !== '1') {
  start('artifacts/scopify-homeowner/server.mjs', ports.home, 'homeowner.log');
  start('artifacts/scopify-architect/server.mjs', ports.arch, 'architect.log');
  start('artifacts/api-server/server.mjs', ports.back, 'backend.log');
}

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

async function waitFor(pathname, accept) {
  const url = `http://127.0.0.1:${ports.proxy}${pathname}`;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(url);
      if (accept(res.status)) return;
    } catch { /* booting */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`timed out waiting for ${url}`);
}
await waitFor('/', (status) => status === 200);
await waitFor('/architect/', (status) => status === 200 || status === 503);
await waitFor('/backend/', (status) => status === 200 || status === 503);

const browser = await chromium.launch({ headless: true });
const failures = [];
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures.push(name + (detail ? ': ' + detail : ''));
}

async function snap(page, file) {
  await page.screenshot({ path: path.join(out, file), fullPage: true });
}

async function collect(page) {
  return page.evaluate(() => {
    const text = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim();
    const h1 = document.querySelector('h1');
    const ctas = [...document.querySelectorAll('a, button')].map((el) => ({
      tag: el.tagName,
      text: text(el).slice(0, 180),
      href: el.getAttribute('href') || '',
      go: el.getAttribute('data-go') || '',
    })).filter((x) => x.text || x.href);
    const sections = [...document.querySelectorAll('h2, .eyebrow, .lp-band-h, #sc-legal')].map(text).filter(Boolean);
    const imgs = [...document.querySelectorAll('img')].map((img) => ({
      src: img.currentSrc || img.src,
      w: img.naturalWidth,
      broken: img.complete && img.naturalWidth === 0,
    }));
    return {
      url: location.href,
      title: document.title,
      h1: h1 ? h1.innerText : '',
      ctas, sections, imgs,
      bodyFont: getComputedStyle(document.body).fontFamily,
      bg: getComputedStyle(document.body).backgroundColor,
    };
  });
}

async function shootLocal(width, name) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
  const consoleErrors = [];
  const failed = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) failed.push({ status: res.status(), url: res.url() });
  });
  await page.goto(`http://127.0.0.1:${ports.proxy}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.locator('h1').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const info = await collect(page);
  await snap(page, `${name}.png`);
  // Primary CTA stays on the sandbox and opens the homeowner calculator.
  await page.locator('button.go').first().click();
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({
    url: location.href,
    h1: (document.querySelector('h1')?.innerText || '').replace(/\s+/g, ' ').trim(),
  }));
  await page.goBack().catch(() => {});
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ info, after, consoleErrors, failed }, null, 2));
  await page.close();
  return { info, after, consoleErrors, failed };
}

async function shootProd(width, name) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
  await page.goto('https://app.scopifyapp.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2500);
  const info = await collect(page);
  await snap(page, `${name}.png`);
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(info, null, 2));
  await page.close();
  return info;
}

const local1440 = await shootLocal(1440, 'local-1440');
const prod1440 = await shootProd(1440, 'prod-1440');
const local390 = await shootLocal(390, 'local-390');
const prod390 = await shootProd(390, 'prod-390');

function norm(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}
check('headline 1440', norm(local1440.info.h1) === norm(prod1440.h1), norm(local1440.info.h1).slice(0, 120));
check('headline 390', norm(local390.info.h1) === norm(prod390.h1));
check('sections 1440', JSON.stringify(local1440.info.sections) === JSON.stringify(prod1440.sections));
check('sections 390', JSON.stringify(local390.info.sections) === JSON.stringify(prod390.sections));
check('title', local1440.info.title === prod1440.title);
check('font', local1440.info.bodyFont === prod1440.bodyFont, local1440.info.bodyFont);

const prodLabels = prod1440.ctas.map(c => c.text);
const localLabels = local1440.info.ctas.map(c => c.text).filter(t => !t.startsWith('Preview ·'));
check('cta labels', JSON.stringify(localLabels) === JSON.stringify(prodLabels), localLabels.join(' | '));

const badHost = local1440.info.ctas.filter(c => /^https?:\/\/([^/]*\.)?scopifyapp\.com/i.test(c.href));
check('cta hosts', badHost.length === 0, badHost.map(c => c.href).join(', '));
check('architect cta', local1440.info.ctas.some(c => c.text.includes('Scopify OS') && c.href.includes('/architect') && !/scopifyapp\.com/i.test(c.href)));
check('sign in', local1440.info.ctas.some(c => c.href === '/myscopify'));
check('calculator cta', local1440.after.h1.includes('work') && local1440.after.url.includes('127.0.0.1'), local1440.after.h1);

const broken = local1440.info.imgs.filter(i => i.src && i.broken);
check('images painted', broken.length === 0, broken.map(i => i.src).join(' '));
check('no console errors 1440', local1440.consoleErrors.length === 0, local1440.consoleErrors.slice(0, 4).join(' || '));
check('no console errors 390', local390.consoleErrors.length === 0, local390.consoleErrors.slice(0, 4).join(' || '));
check('no 4xx 1440', local1440.failed.length === 0, local1440.failed.map(f => f.status + ' ' + f.url).slice(0, 8).join(' || '));
check('no 4xx 390', local390.failed.length === 0, local390.failed.map(f => f.status + ' ' + f.url).slice(0, 8).join(' || '));

const arch = await fetch(`http://127.0.0.1:${ports.proxy}/architect/`);
const back = await fetch(`http://127.0.0.1:${ports.proxy}/backend/`);
const archText = await arch.text();
const backText = await back.text();
// Without Clerk keys this environment's existing auth middleware answers 503
// before HTML. With keys, the pages render. Either response is the pre-landing
// behavior; a connection failure or 404 would be a regression.
const shellOk = (status, text) => (status === 200 && /Scopify|Backend/i.test(text))
  || (status === 503 && text.includes('AUTH_UNAVAILABLE'));
check('architect loads', shellOk(arch.status, archText), arch.status + ' ' + archText.slice(0, 120));
check('backend loads', shellOk(back.status, backText), back.status + ' ' + backText.slice(0, 120));

await browser.close();
await new Promise((resolve) => proxy.close(resolve));
for (const child of children) child.kill('SIGTERM');

if (failures.length) {
  console.log('\nFAILED\n' + failures.join('\n'));
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
console.log('artifacts', out);
