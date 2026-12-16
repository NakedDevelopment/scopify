const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const { spawnSync } = require('node:child_process');

const { isWhiteLabelHost } = require('./sites/backend/netlify/functions/white-label');
const { crmMode } = require('./crm-target.cjs');
const { requestContext } = require('./urls.cjs');
const { hubspotFetch, setCrmTransport, clearCrmAuditLog } = require('./connectors.cjs');
const { artifactForHost } = require('./host-router.cjs');
const { assertAllowedBase, extraPreviewHosts, isPreviewHost, previewHostBootstrap } = (() => {
  const hosts = require('./preview-hosts.cjs');
  const forbidden = require('./forbidden-hosts.cjs');
  return {
    assertAllowedBase: forbidden.assertAllowedBase,
    extraPreviewHosts: hosts.extraPreviewHosts,
    isPreviewHost: hosts.isPreviewHost,
    previewHostBootstrap: hosts.previewHostBootstrap,
  };
})();
const { sendFileRewritten } = require('./shim.cjs');

const repo = path.join(__dirname, '../..');
const EXTRA = 'handover.example, https://Handover-Two.example/path, app.scopifyapp.com, scopify.sweebearchitecture.com, other.netlify.app, not-a-netlify-name.example';

function withExtra(fn) {
  const saved = process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS;
  process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS = EXTRA;
  try { return fn(); }
  finally {
    if (saved === undefined) delete process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS;
    else process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS = saved;
  }
}

test('extra preview hosts join the sandbox list and production suffixes are dropped', () => {
  withExtra(() => {
    assert.deepEqual(extraPreviewHosts(), ['handover.example', 'handover-two.example']);
    assert.equal(isPreviewHost('handover.example'), true);
    assert.equal(isPreviewHost('Handover-Two.example:443'), true);
    assert.equal(isPreviewHost('app.scopifyapp.com'), false);
    assert.equal(isPreviewHost('scopify.sweebearchitecture.com'), false);
    assert.equal(isPreviewHost('other.netlify.app'), false);
    assert.equal(isPreviewHost('not-a-netlify-name.example'), false);
    assert.equal(isWhiteLabelHost('handover.example'), false);
    assert.equal(isWhiteLabelHost('another-project.replit.app'), true);
    assert.equal(isWhiteLabelHost('scopify.sweebearchitecture.com'), true);
    assert.equal(artifactForHost('handover.example', '/').artifact, 'homeowner');
    assert.equal(artifactForHost('handover.example', '/').preview, true);
    assert.equal(artifactForHost('handover.example', '/architect/leads').artifact, 'architect');
    assert.equal(artifactForHost('handover.example', '/api/healthz').artifact, 'backend');
    assert.equal(artifactForHost('handover.example', '/img/a.jpg').artifact, 'backend');
    assert.equal(artifactForHost('app.scopifyapp.com', '/').preview, false);
    assert.equal(artifactForHost('unknown.example', '/').artifact, 'unknown');
    const script = previewHostBootstrap();
    assert.match(script, /handover\.example/);
    assert.match(script, /handover-two\.example/);
    assert.equal(script.includes('scopifyapp.com'), false);
    assert.equal(script.includes('netlify'), false);
    assert.equal(script.includes('sweebearchitecture'), false);
  });
});

test('an extra preview host uses the in-process CRM and a listed production host stays closed', async () => {
  const savedToken = process.env.HUBSPOT_SANDBOX_TOKEN;
  const savedMode = process.env.SCOPIFY_CRM_MODE;
  const savedExtra = process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS;
  delete process.env.HUBSPOT_SANDBOX_TOKEN;
  delete process.env.SCOPIFY_CRM_MODE;
  process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS = 'handover.example,app.scopifyapp.com';
  clearCrmAuditLog();
  let calls = 0;
  setCrmTransport(() => { calls += 1; throw new Error('transport should not be called'); });
  try {
    await requestContext.run({ kind: 'backend', origin: 'https://handover.example' }, async () => {
      assert.equal(crmMode(), 'sandbox-fake');
      const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
        method: 'POST',
        body: JSON.stringify({ properties: { dealname: 'extra-preview' } }),
      });
      assert.equal(response.status, 201);
    });
    await requestContext.run({ kind: 'backend', origin: 'https://app.scopifyapp.com' }, async () => {
      assert.equal(crmMode(), 'closed');
      const response = await hubspotFetch('https://api.hubapi.com/crm/v3/objects/deals', {
        method: 'POST',
        body: JSON.stringify({ properties: { dealname: 'listed-production' } }),
      });
      assert.equal(response.status, 403);
    });
    assert.equal(calls, 0);
    setCrmTransport();
  } finally {
    setCrmTransport();
    if (savedToken === undefined) delete process.env.HUBSPOT_SANDBOX_TOKEN;
    else process.env.HUBSPOT_SANDBOX_TOKEN = savedToken;
    if (savedMode === undefined) delete process.env.SCOPIFY_CRM_MODE;
    else process.env.SCOPIFY_CRM_MODE = savedMode;
    if (savedExtra === undefined) delete process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS;
    else process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS = savedExtra;
  }
});

test('smoke and uat accept an extra host and still refuse production hosts', () => {
  const env = { ...process.env, SCOPIFY_EXTRA_PREVIEW_HOSTS: EXTRA };
  withExtra(() => {
    assert.equal(assertAllowedBase('https://handover.example').hostname, 'handover.example');
    assert.equal(assertAllowedBase('https://scopify-starter.replit.app').hostname, 'scopify-starter.replit.app');
    for (const base of [
      'https://app.scopifyapp.com',
      'https://os.scopifyapp.com',
      'https://scopify.sweebearchitecture.com',
      'https://other.netlify.app',
      'https://example.com',
    ]) {
      assert.throws(() => assertAllowedBase(base), (error) => error.code === 'FORBIDDEN_HOST', base);
    }
  });

  const smoke = path.join(repo, 'scripts/smoke-cutover.mjs');
  const allowedSmoke = spawnSync(process.execPath, [smoke, 'https://handover.example/'], { env, encoding: 'utf8' });
  assert.doesNotMatch(`${allowedSmoke.stdout}${allowedSmoke.stderr}`, /Refusing host/);
  assert.notEqual(allowedSmoke.status, 0);

  const refusedSmoke = spawnSync(process.execPath, [smoke, 'https://app.scopifyapp.com'], { env, encoding: 'utf8' });
  assert.notEqual(refusedSmoke.status, 0);
  assert.match(`${refusedSmoke.stdout}${refusedSmoke.stderr}`, /Refusing host/);

  const uat = path.join(repo, 'scripts/uat-full.mjs');
  const allowedUat = spawnSync(process.execPath, [uat, '--check-base-only', '--base', 'https://handover.example'], { env, encoding: 'utf8' });
  assert.equal(allowedUat.status, 0, allowedUat.stderr);
  assert.match(allowedUat.stdout, /base ok/);

  const refusedUat = spawnSync(process.execPath, [uat, '--check-base-only', '--base', 'https://os.scopifyapp.com'], { env, encoding: 'utf8' });
  assert.notEqual(refusedUat.status, 0);
  assert.match(`${refusedUat.stdout}${refusedUat.stderr}`, /Refusing host/);

  const netlifyUat = spawnSync(process.execPath, [uat, '--check-base-only', '--base', 'https://other.netlify.app'], { env, encoding: 'utf8' });
  assert.notEqual(netlifyUat.status, 0);
  assert.match(`${netlifyUat.stdout}${netlifyUat.stderr}`, /Refusing host/);
});

test('served homeowner HTML receives only the safe extra hosts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-extra-html-'));
  const file = path.join(dir, 'page.html');
  fs.writeFileSync(file, '<!doctype html><html><head><title>t</title></head><body></body></html>');
  const saved = process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS;
  const savedExternal = process.env.SCOPIFY_EXTERNAL_ACTIONS;
  process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS = EXTRA;
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
  let sent = '';
  const res = {
    set() { return this; },
    type() { return this; },
    send(text) { sent = text; return this; },
  };
  try {
    sendFileRewritten(res, file);
    assert.match(sent, /window\.SCOPIFY_EXTRA_PREVIEW_HOSTS=\["handover\.example","handover-two\.example"\]/);
    assert.equal(sent.includes('scopifyapp.com'), false);
    assert.equal(sent.includes('sweebearchitecture'), false);
    assert.equal(sent.includes('netlify'), false);
  } finally {
    if (saved === undefined) delete process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS;
    else process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS = saved;
    if (savedExternal === undefined) delete process.env.SCOPIFY_EXTERNAL_ACTIONS;
    else process.env.SCOPIFY_EXTERNAL_ACTIONS = savedExternal;
  }
});

test('browser host checks treat an injected extra host as Scopify and leave a production host alone', () => {
  const html = fs.readFileSync(path.join(__dirname, 'sites/homeowner/index.html'), 'utf8');
  const session = fs.readFileSync(path.join(__dirname, 'sites/homeowner/homeowner-session.js'), 'utf8');
  assert.equal((html.match(/\(window\.SCOPIFY_EXTRA_PREVIEW_HOSTS \|\| \[\]\)\.indexOf/g) || []).length, 3);
  assert.equal((session.match(/\(window\.SCOPIFY_EXTRA_PREVIEW_HOSTS \|\| \[\]\)\.indexOf/g) || []).length, 2);
  const own = html.match(/var scopifyOwn = ([\s\S]*?);/)[1];
  const sandboxFn = html.match(/function sandboxLandingHost\(\)\{[\s\S]*?\n\}/)[0];
  function ownHost(hostname, extra) {
    return vm.runInNewContext(`Boolean(${own})`, {
      wlh: hostname,
      window: { SCOPIFY_EXTRA_PREVIEW_HOSTS: extra },
    });
  }
  function sandboxHost(hostname, extra) {
    return vm.runInNewContext(`${sandboxFn}\nsandboxLandingHost()`, {
      location: { hostname },
      window: { SCOPIFY_EXTRA_PREVIEW_HOSTS: extra },
    });
  }
  assert.equal(ownHost('handover.example', ['handover.example']), true);
  assert.equal(ownHost('another-project.replit.app', ['handover.example']), false);
  assert.equal(ownHost('app.scopifyapp.com', []), true);
  assert.equal(sandboxHost('handover.example', ['handover.example']), true);
  assert.equal(sandboxHost('renovations.example.com', ['handover.example']), false);
  assert.equal(sandboxHost('scopify-starter.replit.app', []), true);
});

test('post-merge skips db push when DATABASE_URL is empty and runs it when set', () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-pnpm-stub-'));
  const log = path.join(bin, 'pnpm.log');
  fs.writeFileSync(path.join(bin, 'pnpm'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$LOG"\nexit 0\n');
  fs.chmodSync(path.join(bin, 'pnpm'), 0o755);
  const script = path.join(repo, 'scripts/post-merge.sh');
  const baseEnv = {
    PATH: `${bin}:${process.env.PATH}`,
    HOME: process.env.HOME || '/tmp',
    LOG: log,
  };
  fs.writeFileSync(log, '');
  const empty = spawnSync('bash', [script], { env: { ...baseEnv, DATABASE_URL: '' }, encoding: 'utf8' });
  assert.equal(empty.status, 0, empty.stderr);
  const emptyLog = fs.readFileSync(log, 'utf8');
  assert.match(empty.stdout, /DATABASE_URL is empty/);
  assert.doesNotMatch(emptyLog, /--filter db push/);
  assert.match(emptyLog, /--filter @workspace\/scopify-architect run build/);

  fs.writeFileSync(log, '');
  const set = spawnSync('bash', [script], {
    env: { ...baseEnv, DATABASE_URL: 'postgres://127.0.0.1:9/scopify_unused' },
    encoding: 'utf8',
  });
  assert.equal(set.status, 0, set.stderr);
  const setLog = fs.readFileSync(log, 'utf8');
  assert.match(setLog, /--filter db push/);
  assert.doesNotMatch(set.stdout, /DATABASE_URL is empty/);
});

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function get(port, host, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: pathname,
      method: 'GET',
      headers: { host },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        body: Buffer.concat(chunks).toString('utf8'),
        forwarded: res.headers['x-test-forwarded-host'] || '',
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('run-all path proxy routes the three services and --print hides the environment', async () => {
  const { createPathProxy, serviceForPath, describePlan, childEnv, SAFETY_ENV, SERVICES } = require('./run-all.cjs');
  const savedSafety = {
    external: process.env.SCOPIFY_EXTERNAL_ACTIONS,
    cron: process.env.DISABLE_CRON,
    stripe: process.env.STRIPE_MODE,
  };
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'enabled';
  process.env.DISABLE_CRON = '0';
  process.env.STRIPE_MODE = 'live';
  try {
    const forced = childEnv(SERVICES[0]);
    assert.equal(forced.SCOPIFY_EXTERNAL_ACTIONS, 'disabled');
    assert.equal(forced.DISABLE_CRON, '1');
    assert.equal(forced.STRIPE_MODE, 'test');
    assert.equal(forced.PORT, '20847');
    assert.equal(childEnv(SERVICES[1]).BASE_PATH, '/architect/');
  } finally {
    for (const [key, value] of [
      ['SCOPIFY_EXTERNAL_ACTIONS', savedSafety.external],
      ['DISABLE_CRON', savedSafety.cron],
      ['STRIPE_MODE', savedSafety.stripe],
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  assert.equal(serviceForPath('/'), 'homeowner');
  assert.equal(serviceForPath('/architects'), 'homeowner');
  assert.equal(serviceForPath('/.netlify/images?url=/a.jpg'), 'homeowner');
  assert.equal(serviceForPath('/architect'), 'architect');
  assert.equal(serviceForPath('/architect/leads?t=1'), 'architect');
  assert.equal(serviceForPath('/api/healthz'), 'backend');
  assert.equal(serviceForPath('/backend/health'), 'backend');
  assert.equal(serviceForPath('/.netlify/functions/get-qpo'), 'backend');
  assert.equal(serviceForPath('/img/zzqa/hero.jpg'), 'backend');

  const plan = describePlan();
  assert.equal(plan.frontDoor.port, 5000);
  assert.deepEqual(plan.services.map((service) => [service.id, service.port, service.paths.join(',')]), [
    ['homeowner', 20847, '/'],
    ['architect', 24874, '/architect'],
    ['backend', 8080, '/api,/backend,/.netlify/functions,/img'],
  ]);
  assert.equal(plan.services[0].env.SCOPIFY_EXTERNAL_ACTIONS, SAFETY_ENV.SCOPIFY_EXTERNAL_ACTIONS);
  assert.equal(plan.services[0].env.DISABLE_CRON, '1');
  assert.equal(plan.services[0].env.STRIPE_MODE, 'test');
  assert.equal(plan.services[1].env.BASE_PATH, '/architect/');
  assert.equal(JSON.stringify(plan).includes('sk_'), false);

  function stub(name) {
    return http.createServer((req, res) => {
      res.setHeader('x-test-forwarded-host', req.headers['x-forwarded-host'] || '');
      res.end(`${name} ${req.url}`);
    });
  }
  const home = stub('homeowner');
  const arch = stub('architect');
  const back = stub('backend');
  const ports = {
    homeowner: await listen(home),
    architect: await listen(arch),
    backend: await listen(back),
  };
  const proxy = createPathProxy(ports);
  const proxyPort = await listen(proxy);
  try {
    const cases = [
      ['/', 'homeowner /'],
      ['/architect/leads', 'architect /architect/leads'],
      ['/api/healthz', 'backend /api/healthz'],
      ['/backend/health', 'backend /backend/health'],
      ['/.netlify/functions/get-qpo', 'backend /.netlify/functions/get-qpo'],
      ['/img/a.jpg', 'backend /img/a.jpg'],
      ['/.netlify/images?url=/a.jpg', 'homeowner /.netlify/images?url=/a.jpg'],
    ];
    for (const [pathname, body] of cases) {
      const result = await get(proxyPort, 'handover.example', pathname);
      assert.equal(result.status, 200, pathname);
      assert.equal(result.body, body, pathname);
      assert.equal(result.forwarded, 'handover.example', pathname);
    }
  } finally {
    await Promise.all([proxy, home, arch, back].map((server) => new Promise((resolve) => server.close(resolve))));
  }

  const saved = process.env.SCOPIFY_LINK_SECRET;
  process.env.SCOPIFY_LINK_SECRET = 'should-not-print';
  try {
    const printed = spawnSync(process.execPath, [path.join(repo, 'scripts/run-all.mjs'), '--print'], {
      env: process.env,
      encoding: 'utf8',
    });
    assert.equal(printed.status, 0, printed.stderr);
    assert.equal(printed.stdout.includes('should-not-print'), false);
    const parsed = JSON.parse(printed.stdout);
    assert.equal(parsed.services[2].port, 8080);
    assert.match(parsed.services[0].command, /scopify-homeowner/);
  } finally {
    if (saved === undefined) delete process.env.SCOPIFY_LINK_SECRET;
    else process.env.SCOPIFY_LINK_SECRET = saved;
  }

  const replit = fs.readFileSync(path.join(repo, '.replit'), 'utf8');
  assert.match(replit, /node scripts\/run-all\.mjs/);
  assert.match(replit, /localPort = 5000/);
  assert.match(replit, /SCOPIFY_EXTERNAL_ACTIONS = "disabled"/);
  assert.match(replit, /DISABLE_CRON = "1"/);
  assert.match(replit, /STRIPE_MODE = "test"/);
});
