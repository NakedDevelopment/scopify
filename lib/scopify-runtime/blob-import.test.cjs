process.env.BLOBS_BACKEND = 'disk';
process.env.BLOBS_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'scopify-import-blobs-'));
process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { importBlobs, formatReport } = require('./blob-import.cjs');
const { getStore } = require('@netlify/blobs');

const repo = path.resolve(__dirname, '../..');
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/9oACAABAAEAAD8A+//Z',
  'base64',
);

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-export-'));
  const files = {
    'architect-images/zzqa-fixture/hero.jpg': JPEG,
    'cost-audits/zzqa-fixture/audit.json': Buffer.from('{"owner":"ZZQA TestHomeowner"}\n'),
  };
  const lines = [];
  for (const [rel, bytes] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, bytes);
    lines.push(`${crypto.createHash('sha256').update(bytes).digest('hex')}  ${rel}`);
  }
  fs.writeFileSync(path.join(root, 'manifest.sha256'), lines.join('\n') + '\n');
  return root;
}

test('import-blobs dry-run checks the manifest and refuses URLs', async () => {
  const root = fixture();
  const dry = await importBlobs(root, { apply: false });
  assert.equal(dry.counts['architect-images'], 1);
  assert.equal(dry.counts['cost-audits'], 1);
  assert.equal(dry.ok, true);
  assert.equal(dry.applied, false);
  assert.match(formatReport(dry), /manifest: ok/);
  assert.match(formatReport(dry), /dry-run: no writes/);
  const before = await getStore('architect-images').get('zzqa-fixture/hero.jpg');
  assert.equal(before, null);

  const applied = await importBlobs(root, { apply: true });
  assert.equal(applied.applied, true);
  const stored = await getStore('architect-images').get('zzqa-fixture/hero.jpg', { type: 'arrayBuffer' });
  assert.equal(Buffer.compare(Buffer.from(stored), JPEG), 0);
  const audit = await getStore('cost-audits').get('zzqa-fixture/audit.json');
  assert.match(String(audit), /ZZQA TestHomeowner/);

  const zip = path.join(os.tmpdir(), `zzqa-export-${process.pid}.zip`);
  const zipped = spawnSync('zip', ['-qr', zip, 'architect-images', 'cost-audits', 'manifest.sha256'], { cwd: root });
  assert.equal(zipped.status, 0, zipped.stderr && zipped.stderr.toString());
  const fromZip = await importBlobs(zip, { apply: false });
  assert.equal(fromZip.ok, true);
  assert.equal(fromZip.counts['architect-images'], 1);

  await assert.rejects(() => importBlobs('https://img.scopifyapp.com/export'), /Refusing/);
  await assert.rejects(() => importBlobs('https://pre-alpha-scopify-backend.netlify.app/blobs'), /Refusing/);
  await assert.rejects(() => importBlobs('/tmp/site.scopifyapp.com/export'), /Refusing/);
  await assert.rejects(() => importBlobs('/tmp/foo.netlify.app'), /Refusing/);

  const cli = spawnSync(process.execPath, ['scripts/import-blobs.mjs', root], {
    cwd: repo,
    env: { ...process.env, BLOBS_BACKEND: 'disk', BLOBS_DIR: process.env.BLOBS_DIR },
    encoding: 'utf8',
  });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /architect-images: 1/);
  assert.match(cli.stdout, /cost-audits: 1/);
  assert.match(cli.stdout, /manifest: ok/);
  assert.match(cli.stdout, /dry-run: no writes/);
  const refused = spawnSync(process.execPath, ['scripts/import-blobs.mjs', 'https://example.netlify.app/export.zip'], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /Refusing/);
});
