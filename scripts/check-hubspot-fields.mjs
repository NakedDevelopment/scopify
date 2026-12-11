#!/usr/bin/env node
// Compare hubspot-field-map.json with a portal's property schema.
// GET /crm/v3/properties/{objectType} only, and only for portal 248238808.
// With no HUBSPOT_SANDBOX_TOKEN, compares the sandbox catalog fixture and
// prints "skipped: no sandbox token".
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'lib/scopify-runtime/package.json'));
const { checkHubspotFields } = require('./hubspot-field-check.cjs');
const { assertHubspotApiUrl } = require('./forbidden-hosts.cjs');

const args = process.argv.slice(2);
function flag(name) {
  const index = args.indexOf(name);
  return index === -1 ? '' : String(args[index + 1] || '');
}

const url = flag('--url');
if (url) assertHubspotApiUrl(url);

try {
  const result = await checkHubspotFields({
    repoRoot: root,
    portalId: flag('--portal') || undefined,
    outPath: flag('--out') || undefined,
    apiBase: url || undefined,
    fetch: globalThis.fetch,
  });
  process.stdout.write(`${result.markdown.includes('skipped: no sandbox token') ? 'skipped: no sandbox token\n' : 'compared sandbox portal\n'}`);
  process.stdout.write(`${result.outPath}\n`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
