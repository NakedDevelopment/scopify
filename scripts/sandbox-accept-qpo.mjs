#!/usr/bin/env node
// Mark a sandbox QPO accepted. Posts to a running backend when BASE_URL is
// set; otherwise calls the handler in-process (sandbox token or sandbox-fake).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'lib/scopify-runtime/package.json'));
const dealId = process.argv[2];
if (!dealId) {
  console.error('Usage: node scripts/sandbox-accept-qpo.mjs <sourceDealId>');
  process.exit(1);
}

const base = process.env.BASE_URL;
if (base) {
  const response = await fetch(new URL('/backend/.netlify/functions/sandbox-accept-qpo', base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sourceDealId: dealId }),
  });
  const body = await response.json().catch(() => ({}));
  console.log(response.status, JSON.stringify(body));
  process.exitCode = response.ok ? 0 : 1;
} else {
  const { handler } = require('./sites/backend/netlify/functions/sandbox-accept-qpo.js');
  const result = await handler({
    httpMethod: 'POST',
    body: JSON.stringify({ sourceDealId: dealId }),
    headers: {},
  });
  console.log(result.statusCode, result.body);
  process.exitCode = result.statusCode >= 200 && result.statusCode < 300 ? 0 : 1;
}
