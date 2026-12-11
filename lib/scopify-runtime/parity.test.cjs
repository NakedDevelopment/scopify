const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const parity = require('./parity.cjs');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';

const FORBIDDEN = [
  'https://app.scopifyapp.com',
  'https://os.scopifyapp.com',
  'https://img.scopifyapp.com',
  'https://beta.scopifyapp.com',
  'https://scopifyapp.com',
  'https://sweebearchitecture.com',
  'https://scopify.sweebearchitecture.com',
  'https://pre-alpha-scopify-backend.netlify.app',
  'https://stately-lollipop-4badb0.netlify.app',
];

test('original 10 plus at least 40 new cases match with a $0 difference', async () => {
  let fetched = false;
  const previous = global.fetch;
  global.fetch = () => {
    fetched = true;
    throw new Error('parity must not fetch');
  };
  try {
    const result = await parity.runParity();
    assert.equal(fetched, false);
    assert.ok(result.rows.length >= 50, 'cases ' + result.rows.length);
    assert.equal(result.rows.filter(row => row.group === 'original-10').length, 10);
    assert.ok(result.rows.filter(row => row.group !== 'original-10').length >= 40);
    assert.deepEqual(result.failures, []);
    const fee = result.rows.filter(row => row.group === 'fee');
    assert.equal(fee.length, 2);
    assert.match(fee[0].original, /fee 10330/);
    assert.match(fee[1].original, /fee 46890/);
    const table = path.join(__dirname, '../../docs/qa/parity-2026-12.md');
    const markdown = fs.readFileSync(table, 'utf8');
    assert.match(markdown, /Differences: none/);
    for (const row of result.rows) assert.match(markdown, new RegExp('\\| ' + row.id + ' \\|'));
  } finally {
    global.fetch = previous;
  }
});

test('the harness refuses scopifyapp, sweebe, and netlify hosts before fetch', () => {
  let fetched = false;
  const previous = global.fetch;
  global.fetch = () => {
    fetched = true;
    throw new Error('fetched');
  };
  try {
    for (const base of FORBIDDEN) {
      assert.throws(() => parity.refuseRemoteCompare(base), /Refusing host/);
    }
    assert.equal(fetched, false);
  } finally {
    global.fetch = previous;
  }
});

test('a forced one-dollar delta fails and names the case', () => {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'parity.cjs'), '--force-fail'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
      DISABLE_CRON: '1',
      STRIPE_MODE: 'test',
    },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PARITY FAILURES/);
  assert.match(result.stderr, /S01 difference/);
});
