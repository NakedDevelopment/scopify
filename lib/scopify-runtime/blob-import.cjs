// Ingest a client-supplied export of architect-images and cost-audits.
// Dry-run unless apply is true. Never fetches a URL and never calls Netlify.
// The client exports the stores; this process only reads a local folder or zip.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const STORES = ['architect-images', 'cost-audits'];
const BLOCKED = [
  'app.scopifyapp.com',
  'os.scopifyapp.com',
  'img.scopifyapp.com',
  'beta.scopifyapp.com',
  'scopifyapp.com',
  'sweebearchitecture.com',
  'netlify.app',
  'netlify.com',
  '.netlify.',
];

function refuseArgument(value) {
  const text = String(value || '').trim();
  const lower = text.toLowerCase();
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    const error = new Error('Refusing URL argument');
    error.code = 'URL_REFUSED';
    throw error;
  }
  if (text.includes('://') || BLOCKED.some(part => lower.includes(part))) {
    const error = new Error('Refusing blocked host in import argument');
    error.code = 'HOST_REFUSED';
    throw error;
  }
  return text;
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function walkFiles(dir, prefix = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, rel));
    else if (entry.isFile()) out.push({ rel: rel.split(path.sep).join('/'), full });
  }
  return out;
}

function readManifest(root) {
  const file = path.join(root, 'manifest.sha256');
  if (!fs.existsSync(file)) {
    const error = new Error('manifest.sha256 is missing');
    error.code = 'MANIFEST_MISSING';
    throw error;
  }
  const expected = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([a-f0-9]{64})\s+(.+)$/i);
    if (!match) {
      const error = new Error(`Bad manifest line: ${trimmed}`);
      error.code = 'MANIFEST_BAD';
      throw error;
    }
    expected.set(match[2].replace(/^\.\//, ''), match[1].toLowerCase());
  }
  return expected;
}

function collect(root) {
  const files = [];
  for (const store of STORES) {
    for (const file of walkFiles(path.join(root, store))) {
      files.push({ store, key: file.rel, full: file.full, manifestKey: `${store}/${file.rel}` });
    }
  }
  return files;
}

function verify(root) {
  const expected = readManifest(root);
  const files = collect(root);
  const mismatches = [];
  const seen = new Set();
  for (const file of files) {
    const actual = sha256File(file.full);
    file.sha256 = actual;
    seen.add(file.manifestKey);
    const want = expected.get(file.manifestKey);
    if (!want) mismatches.push({ key: file.manifestKey, reason: 'missing-from-manifest' });
    else if (want !== actual) mismatches.push({ key: file.manifestKey, reason: 'sha256-mismatch' });
  }
  for (const key of expected.keys()) {
    if (!seen.has(key)) mismatches.push({ key, reason: 'missing-file' });
  }
  const counts = {};
  for (const store of STORES) counts[store] = files.filter(file => file.store === store).length;
  return { counts, files, mismatches, ok: mismatches.length === 0, manifestEntries: expected.size };
}

function extractZip(zipPath) {
  refuseArgument(zipPath);
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-blobs-'));
  execFileSync('unzip', ['-q', path.resolve(zipPath), '-d', dest], { stdio: 'pipe' });
  const nested = STORES.every(store => !fs.existsSync(path.join(dest, store)));
  if (nested) {
    const kids = fs.readdirSync(dest, { withFileTypes: true }).filter(entry => entry.isDirectory());
    if (kids.length === 1 && STORES.some(store => fs.existsSync(path.join(dest, kids[0].name, store)))) {
      return path.join(dest, kids[0].name);
    }
  }
  return dest;
}

async function importBlobs(source, { apply = false } = {}) {
  refuseArgument(source);
  const resolved = path.resolve(source);
  const root = resolved.endsWith('.zip') ? extractZip(resolved) : resolved;
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    const error = new Error('Import source is not a local directory or zip');
    error.code = 'SOURCE_NOT_LOCAL';
    throw error;
  }
  const report = verify(root);
  report.applied = false;
  report.source = root;
  if (!apply) return report;
  if (!report.ok) {
    const error = new Error('Refusing to apply: manifest check failed');
    error.code = 'MANIFEST_FAILED';
    error.report = report;
    throw error;
  }
  const { getStore } = require('@netlify/blobs');
  for (const file of report.files) {
    const bytes = fs.readFileSync(file.full);
    await getStore(file.store).set(file.key, bytes, {
      metadata: { sha256: file.sha256, importedAt: new Date().toISOString() },
    });
  }
  report.applied = true;
  return report;
}

function formatReport(report) {
  const lines = [
    `architect-images: ${report.counts['architect-images'] || 0}`,
    `cost-audits: ${report.counts['cost-audits'] || 0}`,
    `manifest: ${report.ok ? 'ok' : 'failed'} (${report.manifestEntries} entries)`,
  ];
  for (const row of report.mismatches) lines.push(`mismatch: ${row.key} ${row.reason}`);
  lines.push(report.applied ? 'apply: wrote local blob store' : 'dry-run: no writes');
  return lines.join('\n');
}

module.exports = {
  BLOCKED,
  refuseArgument,
  importBlobs,
  formatReport,
  verify,
};
