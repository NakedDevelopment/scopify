#!/usr/bin/env node
// GET-only cutover smoke. Refuses production and Netlify hosts before any request.
// Allowed bases: localhost, 127.0.0.1, https://scopify-starter.replit.app,
// and hosts named in SCOPIFY_EXTRA_PREVIEW_HOSTS. Production hosts stay refused.

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { assertAllowedBase } = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '../lib/scopify-runtime/forbidden-hosts.cjs'));

const baseArg = process.argv[2];
if (!baseArg) {
  console.error('Usage: node scripts/smoke-cutover.mjs <baseUrl>');
  process.exit(1);
}

let base;
try {
  base = assertAllowedBase(baseArg);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const root = base.toString().replace(/\/$/, '');

async function get(pathname) {
  const response = await fetch(root + pathname, { redirect: 'manual' });
  const location = response.headers.get('location') || '';
  if (location) {
    try { assertAllowedBase(new URL(location, root).toString()); }
    catch (error) {
      throw new Error(pathname + ' redirected to a refused host');
    }
  }
  const text = await response.text();
  return { status: response.status, type: response.headers.get('content-type') || '', text };
}

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' ' + detail : ''));
}

try {
  const landing = await get('/');
  check('landing', landing.status === 200 && /scopify/i.test(landing.text), String(landing.status));

  const architects = await get('/architects');
  check('architects', architects.status === 200 && /sign-up/.test(architects.text) && /sign-in/.test(architects.text), String(architects.status));

  const architect = await get('/architect/');
  check('architect', architect.status === 200 || architect.status === 308, String(architect.status));

  const health = await get('/backend/health');
  let healthJson = null;
  try { healthJson = JSON.parse(health.text); } catch { healthJson = null; }
  check('health', health.status === 200 && healthJson
    && healthJson.flags
    && healthJson.flags.SCOPIFY_EXTERNAL_ACTIONS === 'disabled'
    && healthJson.flags.DISABLE_CRON === '1'
    && healthJson.flags.STRIPE_MODE === 'test'
    && healthJson.modes
    && healthJson.modes.scheduler === 'off',
  health.status + ' ' + (healthJson && healthJson.sha ? healthJson.sha : ''));

  const invalid = await get('/report.html?t=not-a-valid-token');
  check('invalid token', invalid.status === 200 && invalid.text.includes('This link is not valid.'), String(invalid.status));

  const image = await get('/img/zzqa-fixture/hero.jpg');
  check('img fixture', image.status === 200 && /image\/jpeg/.test(image.type), image.status + ' ' + image.type);
} catch (error) {
  console.error(error && error.message ? error.message : error);
  process.exit(1);
}

if (checks.some(item => !item.ok)) process.exit(1);
console.log('smoke ok');
