const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const https = require('node:https');
const express = require('express');
const { createHostRouter, refuseRemoteUrl, artifactForHost } = require('./host-router.cjs');

function stub(name) {
  const app = express();
  app.use((req, res) => {
    res.type('text').send(`${name} ${req.url}`);
  });
  return app;
}

function request(port, host, path) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method: 'GET',
      headers: { host },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        artifact: res.headers['x-scopify-artifact'],
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('host router maps the four production hostnames, the preview host, and an unknown host', async () => {
  const router = createHostRouter({
    homeowner: stub('homeowner'),
    architect: stub('architect'),
    backend: stub('backend'),
  });
  const server = await new Promise((resolve) => {
    const listening = http.createServer(router);
    listening.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const port = server.address().port;

  const originalFetch = global.fetch;
  const originalRequest = http.request;
  const originalHttps = https.request;
  let outbound = 0;
  global.fetch = () => {
    outbound += 1;
    throw new Error('outbound fetch');
  };
  http.request = function patched(options, ...rest) {
    const host = typeof options === 'string'
      ? new URL(options).hostname
      : String(options.hostname || options.host || '').replace(/:\d+$/, '');
    if (host && host !== '127.0.0.1' && host !== 'localhost') {
      outbound += 1;
      throw new Error(`outbound http ${host}`);
    }
    return originalRequest.call(this, options, ...rest);
  };
  https.request = function patchedHttps() {
    outbound += 1;
    throw new Error('outbound https');
  };

  try {
    const cases = [
      ['app.scopifyapp.com', '/', 200, 'homeowner', 'homeowner /'],
      ['os.scopifyapp.com', '/', 200, 'architect', 'architect /architect/'],
      ['img.scopifyapp.com', '/img/8800000000001/hero.jpg', 200, 'backend', 'backend /img/8800000000001/hero.jpg'],
      ['beta.scopifyapp.com', '/', 200, 'homeowner', 'homeowner /'],
      ['scopify-starter.replit.app', '/', 200, 'homeowner', 'homeowner /'],
      ['scopify-starter.replit.app', '/architect/leads', 200, 'architect', 'architect /architect/leads'],
      ['localhost', '/backend/healthz', 200, 'backend', 'backend /backend/healthz'],
      ['unknown.example', '/', 404, 'unknown', 'Not found'],
    ];
    for (const [host, path, status, artifact, body] of cases) {
      const result = await request(port, host, path);
      assert.equal(result.status, status, `${host} ${path} status ${result.status} body ${result.body}`);
      assert.equal(result.artifact, artifact, host);
      assert.equal(result.body, body, host);
    }
    assert.equal(outbound, 0);
    assert.equal(artifactForHost('os.scopifyapp.com', '/').artifact, 'architect');
    assert.equal(artifactForHost('not-a-customer.example', '/').artifact, 'unknown');
  } finally {
    global.fetch = originalFetch;
    http.request = originalRequest;
    https.request = originalHttps;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('a script URL is refused for production and Netlify hosts', () => {
  for (const url of [
    'https://app.scopifyapp.com/',
    'https://os.scopifyapp.com/architect',
    'https://img.scopifyapp.com/img/1/hero.jpg',
    'https://beta.scopifyapp.com/',
    'https://scopifyapp.com/',
    'https://www.scopifyapp.com/',
    'https://scopify.sweebearchitecture.com/',
    'https://sweebearchitecture.com/',
    'https://stately-lollipop-4badb0.netlify.app/',
    'https://pre-alpha-scopify-backend.netlify.app/.netlify/functions/get-qpo',
    'https://app.netlify.com/',
  ]) {
    assert.throws(() => refuseRemoteUrl(url), (error) => error.code === 'PRODUCTION_HOST_REFUSED');
  }
  const local = refuseRemoteUrl('http://127.0.0.1:9/healthz');
  assert.equal(local.hostname, '127.0.0.1');
});
