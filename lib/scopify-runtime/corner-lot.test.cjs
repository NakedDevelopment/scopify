process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const htmlPath = path.join(__dirname, 'sites/homeowner/index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

test('corner-lot card is a labelled radio group with an inline live error', () => {
  assert.match(html, /role="radiogroup"/);
  assert.match(html, /<legend id="corner-lot-legend">Is the house on a corner lot\?<\/legend>/);
  assert.match(html, /aria-describedby="/);
  assert.match(html, /id="corner-lot-error" role="alert" aria-live="assertive"/);
  assert.match(html, /Answer the corner-lot question above/);
  assert.match(html, /applications for variance relief/);
  assert.match(html, /Building into a front yard usually needs special permission/);
});

test('UAT host guard refuses production and Netlify', async () => {
  const { assertSafeUatBase, isRefusedHost } = await import(pathToFileURL(path.join(__dirname, '../../scripts/uat-hosts.mjs')).href);
  for (const host of [
    'app.scopifyapp.com',
    'os.scopifyapp.com',
    'img.scopifyapp.com',
    'beta.scopifyapp.com',
    'scopifyapp.com',
    'www.scopifyapp.com',
    'scopify.sweebearchitecture.com',
    'sweebearchitecture.com',
    'pre-alpha-scopify-backend.netlify.app',
    'netlify.com',
  ]) {
    assert.equal(isRefusedHost(host), true, host);
    assert.throws(() => assertSafeUatBase(`https://${host}/`), new RegExp(host.replace(/\./g, '\\.')));
  }
  assert.equal(isRefusedHost('127.0.0.1'), false);
  assert.doesNotThrow(() => assertSafeUatBase('http://127.0.0.1:4175/'));
});

test('review Property Snapshot focuses the corner-lot question', { timeout: 180000 }, async () => { // pragma: allowlist secret
  const { chromium } = require('playwright');
  const { isRefusedHost } = await import(pathToFileURL(path.join(__dirname, '../../scripts/uat-hosts.mjs')).href);
  const { createHomeownerApp, createBackendApp } = require('./index.cjs');
  const home = await listen(await createHomeownerApp());
  const back = await listen(await createBackendApp());
  const proxy = await listen(proxyApp(home.port, back.port));
  const base = `http://127.0.0.1:${proxy.port}`;
  const leaked = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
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
    await page.getByRole('button', { name: /Start with your goals/ }).click();
    await page.locator('[data-goal="working-kitchen"]').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.locator('[data-ptype="renovation"]').check();
    await page.locator('[data-ptype="addition"]').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('checkbox', { name: 'Kitchen', exact: true }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('checkbox', { name: 'Kitchen', exact: true }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.fill('#zipCode', '07042');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.locator('#budgetRange').waitFor({ timeout: 15000 });
    await page.locator('#budgetRange').evaluate((el) => {
      el.value = '400000';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.getByRole('button', { name: 'Check my budget' }).click();
    await page.getByRole('button', { name: /Fine-tune my project|Bring it within my budget|Find where the money goes/ }).click();
    await page.getByRole('button', { name: /Looks good/ }).click();
    await page.getByRole('button', { name: /These are my renovations for now/ }).click();
    await page.getByRole('button', { name: /Looks good/ }).click();
    await page.getByRole('button', { name: /These are my additions for now/ }).click();
    await page.getByRole('heading', { name: /Review|outline|project/i }).first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.locator('#cornerq').waitFor({ timeout: 15000 });

    await page.locator('[data-hq="numStories"][data-val="2"]').click();
    await page.locator('[data-hq="houseShape"][data-val="story"]').click();
    await page.locator('[data-hq="foundationType"][data-val="slab"]').click();
    await page.evaluate(() => flagAdditions());

    const error = page.locator('#corner-lot-error');
    await error.waitFor({ timeout: 5000 });
    await page.waitForFunction(() => {
      const card = document.getElementById('cornerq');
      const yes = document.getElementById('corner-lot-yes');
      if (!card || !yes || document.activeElement !== yes) return false;
      const rect = card.getBoundingClientRect();
      return rect.top >= -4 && rect.bottom > 0 && rect.top < window.innerHeight;
    });
    const group = page.locator('#cornerq');
    assert.equal(await group.getAttribute('role'), 'radiogroup');
    assert.match(await group.getAttribute('aria-describedby') || '', /corner-lot-error/);
    assert.equal(await group.getAttribute('aria-invalid'), 'true');
    assert.equal(await page.locator('#corner-lot-legend').innerText(), 'Is the house on a corner lot?');
    assert.equal(await error.getAttribute('role'), 'alert');
    assert.equal(await error.getAttribute('aria-live'), 'assertive');
    assert.match(await error.innerText(), /Answer whether the house is on a corner lot first/);
    const jump = page.locator('#corner-lot-bottom a');
    assert.equal((await jump.innerText()).trim(), 'Answer the corner-lot question above');

    await page.evaluate(() => { document.getElementById('corner-lot-yes').blur(); });
    await jump.click();
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'corner-lot-yes');

    await page.locator('#cornerq legend').click();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'corner-lot-yes');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => {
      const no = document.getElementById('corner-lot-no');
      return no && no.checked && !document.getElementById('corner-lot-error') && !document.getElementById('corner-lot-bottom');
    });
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => {
      const yes = document.getElementById('corner-lot-yes');
      return yes && yes.checked && !document.getElementById('corner-lot-error');
    });
    await page.locator('.fy [data-yn="yes"]').click();
    await page.getByText(/usually needs special permission/).waitFor({ timeout: 5000 });
    assert.equal(await page.locator('#corner-lot-error').count(), 0);
    assert.equal(await page.locator('#corner-lot-bottom').count(), 0);

    await page.locator('#corner-lot-yes').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /Show me the number/ }).waitFor({ timeout: 5000 });
    assert.equal(await page.getByRole('button', { name: /Show me the number/ }).isEnabled(), true);
    assert.deepEqual(leaked, []);
  } finally {
    if (browser) await browser.close();
    proxy.server.close();
    home.server.close();
    back.server.close();
  }
});

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function proxyApp(homePort, backPort) {
  return (req, res) => {
    const url = req.url || '/';
    const port = url.startsWith('/backend') || url.startsWith('/api/') || url.startsWith('/.netlify/functions') || url.startsWith('/img/')
      ? backPort
      : homePort;
    const headers = { ...req.headers, host: `127.0.0.1:${port}` };
    headers['x-forwarded-host'] = req.headers.host;
    headers['x-forwarded-proto'] = 'http';
    const upstream = http.request({
      hostname: '127.0.0.1', port, path: url, method: req.method, headers,
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end('upstream unavailable');
    });
    req.pipe(upstream);
  };
}
