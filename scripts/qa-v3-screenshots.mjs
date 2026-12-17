#!/usr/bin/env node
// The v3 visual fixture was reverted to baseline styling.
// This check confirms that restyle is gone and the kept landing still uses its own type.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v3 = path.join(root, 'lib/scopify-runtime/sites/homeowner/brand/v3');
if (existsSync(v3)) {
  console.error('brand/v3 is still present');
  process.exit(1);
}
const qpo = readFileSync(path.join(root, 'lib/scopify-runtime/sites/homeowner/qpo.html'), 'utf8');
const landing = readFileSync(path.join(root, 'lib/scopify-runtime/sites/homeowner/index.html'), 'utf8');
if (qpo.includes('brand/v3') || qpo.includes('v3fixture')) {
  console.error('qpo.html still includes the v3 restyle');
  process.exit(1);
}
if (!landing.includes('Fraunces') || !landing.includes('#1B3B2C')) {
  console.error('landing styling is missing');
  process.exit(1);
}
console.log('v3 visual restyle is absent; landing Fraunces styling remains');
