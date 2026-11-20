#!/usr/bin/env node
/**
 * Smoke-test homeowner-login on the local backend app (/backend/.netlify/functions/...).
 * Requires SCOPIFY_EXTERNAL_ACTIONS=enabled and Replit HubSpot connector (as on Replit).
 * Without HubSpot, asserts the route is not LEGACY_AUTH_RETIRED (410).
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireWorkspace = createRequire(path.join(ROOT, 'artifacts/api-server/package.json'));
const { createBackendApp } = requireWorkspace('@workspace/scopify-runtime');
const requireLocal = createRequire(import.meta.url);
const { previewGuard } = requireLocal('../lib/scopify-runtime/shim.cjs');
const CREDS = path.join(ROOT, 'docs/scopify3-design/qa-live/credentials.local.txt');

function parseCreds(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+)=(.+)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const creds = parseCreds(readFileSync(CREDS, 'utf8'));
const email = creds.email;
const last4 = creds.phone_last4 || String(creds.phone || '').replace(/\D/g, '').slice(-4);
if (!email || !last4) throw new Error('Missing email or phone_last4 in credentials.local.txt');

const guardReq = {
  get: () => undefined,
  auth: Object.assign(() => ({ userId: null, sessionId: null, tokenType: 'session_token' }), {
    [Symbol.for('@clerk/express.auth')]: true,
  }),
};
const guardRes = {
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  set() { return this; },
  json(body) { this.body = body; return this; },
  send(body) { this.body = typeof body === 'string' ? JSON.parse(body) : body; return this; },
};
let guardPassed = false;
previewGuard('homeowner-login', guardReq, guardRes, () => { guardPassed = true; });
if (!guardPassed) {
  console.error('FAIL: previewGuard still blocks homeowner-login');
  process.exit(1);
}

const app = await createBackendApp();
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const port = server.address().port;

const url = `http://127.0.0.1:${port}/backend/.netlify/functions/homeowner-login`;
const res = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, phoneLast4: last4 }),
});
const body = await res.json().catch(() => ({}));

server.close();

if (res.status === 410 && body.code === 'LEGACY_AUTH_RETIRED') {
  console.error('FAIL: homeowner-login still retired on /backend path');
  process.exit(1);
}

if (process.env.SCOPIFY_EXTERNAL_ACTIONS === 'enabled') {
  if (body?.code === 'AUTH_UNAVAILABLE') {
    console.log(
      'OK: previewGuard passes; HTTP 503 AUTH_UNAVAILABLE without Clerk keys (full HTTP 200 on Replit with connectors).',
    );
    process.exit(0);
  }
  if (res.status !== 200 || !body.success) {
    console.error('FAIL: expected HTTP 200 success for QA account', res.status, body);
    process.exit(1);
  }
  console.log('OK: homeowner-login HTTP 200 for QA TEST account on /backend path');
  process.exit(0);
}

console.log(
  `OK: /backend homeowner-login is not retired (HTTP ${res.status}); set SCOPIFY_EXTERNAL_ACTIONS=enabled for full HubSpot 200.`,
);
process.exit(0);