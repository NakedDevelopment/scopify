const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { scanRoots, scanText, repoRoots } = require('./hubspot-field-scan.cjs');
const map = require('./hubspot-field-map.json');

const known = new Set(map.properties.map((row) => row.name));

test('every HubSpot property the runtime and artifacts use is in the field map', () => {
  const found = scanRoots(repoRoots(path.join(__dirname, '../..')));
  const missing = [...found.keys()].filter((name) => !known.has(name)).sort();
  assert.deepEqual(missing, []);
  for (const row of map.properties) {
    assert.ok(row.object === 'contacts' || row.object === 'deals' || row.object === 'both', row.name);
    assert.equal(typeof row.type, 'string');
    assert.equal(typeof row.fieldType, 'string');
    assert.ok(Array.isArray(row.options));
    assert.ok(['read', 'write', 'read-write'].includes(row.direction), row.name);
  }
  const status = map.properties.find((row) => row.name === 'qpo_status' && row.object === 'deals');
  assert.equal(status.type, 'enumeration');
  assert.ok(status.options.includes('generated'));
  assert.ok(status.options.includes('scheduling'));
});

test('a property renamed in code is outside the field map', () => {
  const names = scanText('dealProperties.qpo_status_renamed = "generated";');
  assert.equal(names.has('qpo_status_renamed'), true);
  assert.equal(known.has('qpo_status_renamed'), false);
});
