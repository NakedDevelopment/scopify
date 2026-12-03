#!/usr/bin/env node
// Seed the HubSpot developer test portal named by HUBSPOT_SANDBOX_TOKEN.
// Idempotent. Refuses the live portal (242039746) before any write.
// With no token and SCOPIFY_CRM_MODE=sandbox-fake, exits 0 without a network call.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../lib/scopify-runtime/package.json'));
const { seedSandbox, PRIVATE_APP_SCOPES } = require('./seed-sandbox.cjs');

try {
  const result = await seedSandbox();
  console.log(result.message);
  if (result.mode === 'sandbox') {
    console.log('Private app scopes:', PRIVATE_APP_SCOPES.join(' '));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
