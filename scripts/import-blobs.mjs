#!/usr/bin/env node
// Import a local export of architect-images and cost-audits.
// Dry-run by default. --apply writes to the local blob store only.
// A URL, a netlify host, or a scopifyapp.com argument is refused.
// This script never calls Netlify and never requests a remote host.

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { importBlobs, formatReport } = require(path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../lib/scopify-runtime/blob-import.cjs',
));

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const source = args.find(arg => arg !== '--apply');

if (!source) {
  console.error('Usage: node scripts/import-blobs.mjs [--apply] <export-folder-or-zip>');
  process.exit(2);
}

try {
  const report = await importBlobs(source, { apply });
  console.log(formatReport(report));
  if (!report.ok) process.exit(1);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
