#!/usr/bin/env node
// Read-only export used to rehearse a data copy.
// Sandbox portal 248238808 only. Refuses the live portal and any
// production host. With no HUBSPOT_SANDBOX_TOKEN, writes the in-process
// sandbox-fake records and does not call HubSpot.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'lib/scopify-runtime/package.json'));
const { exportHubspotReadonly } = require('./hubspot-export.cjs');
const { assertHubspotApiUrl } = require('./forbidden-hosts.cjs');

const args = process.argv.slice(2);
function flag(name) {
  const index = args.indexOf(name);
  return index === -1 ? '' : String(args[index + 1] || '');
}

const url = flag('--url');
if (url) assertHubspotApiUrl(url);

try {
  const result = await exportHubspotReadonly({
    repoRoot: root,
    portalId: flag('--portal') || undefined,
    outPath: flag('--out') || undefined,
    url: url || undefined,
    fetch: globalThis.fetch,
  });
  const note = result.payload.note ? `${result.payload.note}\n` : `exported portal ${result.payload.portalId}\n`;
  process.stdout.write(note);
  process.stdout.write(`${result.outPath}\n`);
  process.stdout.write(`contacts ${result.payload.contacts.length} deals ${result.payload.deals.length}\n`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
