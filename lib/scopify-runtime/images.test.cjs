process.env.BLOBS_BACKEND = 'disk';
process.env.BLOBS_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'scopify-blobs-'));
process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getStore } = require('@netlify/blobs');
const { handleImageRequest } = require('./images.cjs');
const { previewGuard } = require('./shim.cjs');

const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/9oACAABAAEAAD8A+//Z',
  'base64',
);

function guard(name) {
  const req = {
    get() { return undefined; },
    query: {},
    auth: Object.assign(() => ({ userId: null, sessionId: null }), { [Symbol.for('@clerk/express.auth')]: true }),
  };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = JSON.parse(body); return this; },
  };
  let passed = false;
  previewGuard(name, req, res, () => { passed = true; });
  return { status: res.statusCode, body: res.body, passed };
}

async function read(url, method = 'GET') {
  const response = await handleImageRequest({ method, url, headers: {} });
  const text = response.status === 200 && method !== 'HEAD' ? Buffer.from(await response.arrayBuffer()) : await response.text();
  return { status: response.status, type: response.headers.get('content-type'), cache: response.headers.get('cache-control'), text };
}

test('public image route serves a ZZQA fixture and rejects traversal', async () => {
  await getStore('architect-images').set('zzqa-fixture/hero.jpg', JPEG, { metadata: { contentType: 'image/jpeg' } });
  const ok = await read('http://127.0.0.1/img/zzqa-fixture/hero.jpg');
  assert.equal(ok.status, 200);
  assert.equal(ok.type, 'image/jpeg');
  assert.match(ok.cache, /public/);
  assert.equal(Buffer.compare(ok.text, JPEG), 0);
  const head = await read('http://127.0.0.1/img/zzqa-fixture/hero.jpg', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.type, 'image/jpeg');
  const missing = await read('http://127.0.0.1/img/zzqa-missing/hero.jpg');
  assert.equal(missing.status, 404);
  assert.match(missing.type, /json/);
  assert.equal(JSON.parse(missing.text).error, 'Not found');
  const traversal = await read('http://127.0.0.1/img/zzqa-fixture/../../etc/passwd');
  assert.equal(traversal.status, 400);
  const encoded = await read('http://127.0.0.1/img/%2e%2e/hero.jpg');
  assert.equal(encoded.status, 400);
  const badExt = await read('http://127.0.0.1/img/zzqa-fixture/hero.exe');
  assert.equal(badExt.status, 400);
  assert.equal(JSON.parse(badExt.text).error, 'Extension not allowed');
  assert.equal(guard('serve-image').passed, true);
  assert.equal(guard('get-qpos').status, 401);
  assert.equal(guard('update-profile').status, 401);
  assert.equal(guard('cancel-account').body.code, 'SIGN_IN_REQUIRED');
  const signedIn = {
    get() { return undefined; },
    query: {},
    auth: Object.assign(
      () => ({ userId: 'user_local_test', sessionId: 'sess_local_test', tokenType: 'session_token' }),
      { [Symbol.for('@clerk/express.auth')]: true },
    ),
  };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(body) { this.body = body; return this; },
  };
  previewGuard('update-profile', signedIn, res, () => { throw new Error('gate opened'); });
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'MIGRATION_SAFE_MODE');
});
