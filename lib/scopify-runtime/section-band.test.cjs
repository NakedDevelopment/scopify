const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fnDir = path.join(__dirname, 'sites/backend/netlify/functions');
const { handler } = require('./sites/backend/netlify/functions/section-band');
const ScopifyData = require('./sites/backend/netlify/functions/scopify-data-additions');

function basket(activity, roomId) {
  const room = ScopifyData.activities[activity].rooms.find(r => r.id === roomId);
  return (room.starterBasket || []).map(b => ({ tier: b.tier, id: b.id, qty: Number(b.qty) || 1 }));
}

function kitchenSpace() {
  return {
    uid: 's1', activity: 'COOKING', roomId: 'kitchen', mode: 'renovation',
    floor: '1st', finish: 'Good', intensity: 'Full Gut / From Scratch',
    selections: basket('COOKING', 'kitchen'),
  };
}

function familyAddition() {
  return {
    uid: 's2', activity: 'HANGING OUT / ENTERTAINING', roomId: 'family-room', mode: 'addition',
    floor: '1st', finish: 'Good',
    selections: basket('HANGING OUT / ENTERTAINING', 'family-room'),
  };
}

async function post(body) {
  const result = await handler({
    httpMethod: 'POST',
    body: JSON.stringify(body),
  });
  return { status: result.statusCode, json: JSON.parse(result.body) };
}

test('starter Kitchen in ZIP 07042 is the documented $50K – $75K band', async () => {
  const { status, json } = await post({
    zipCode: '07042',
    section: 'renovation',
    spaces: [kitchenSpace(), familyAddition()],
    upgrades: [{ id: 'ceilings-refinishing-7x10-foot-area-70-sf', qty: 1, floor: '1st' }],
  });
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(json).sort(), ['band', 'success']);
  assert.equal(json.success, true);
  assert.equal(json.band, '$50K \u2013 $75K');
  assert.equal(json.cci, undefined);
  assert.equal(json.directCostsTotal, undefined);
});

test('empty section is $0 and does not 404', async () => {
  const { status, json } = await post({
    zipCode: '07042', section: 'addition', spaces: [kitchenSpace()], upgrades: [],
  });
  assert.equal(status, 200);
  assert.deepEqual(json, { success: true, band: '$0' });
});

test('non-empty addition is priced without the renovation', async () => {
  const { status, json } = await post({
    zipCode: '07042',
    section: 'addition',
    spaces: [kitchenSpace(), familyAddition()],
    upgrades: [],
  });
  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.band, '$250K \u2013 $325K');
});

test('whole-house section prices only upgrades that are not tied to a room', async () => {
  const { status, json } = await post({
    zipCode: '07042',
    section: 'house',
    spaces: [kitchenSpace()],
    upgrades: [
      { id: 'ceilings-refinishing-7x10-foot-area-70-sf', qty: 1, floor: '1st', spaceUid: 's1' },
      { id: 'door-garage-9-feet-wide-purchase-install', qty: 1, floor: '1st' },
    ],
  });
  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.band, '$0 \u2013 $25K');
});

test('ZIP 07042 kitchen addition and outline match the recorded ZZQA walk', async () => {
  const kitchenReno = kitchenSpace();
  const kitchenAdd = {
    uid: 's2', activity: 'COOKING', roomId: 'kitchen', mode: 'addition',
    floor: '1st', finish: 'Good', intensity: null,
    selections: basket('COOKING', 'kitchen'),
  };
  const spaces = [kitchenReno, kitchenAdd];
  const upgrades = [{ id: 'ceilings-refinishing-7x10-foot-area-70-sf', qty: 1, floor: '1st' }];
  const reno = await post({ zipCode: '07042', section: 'renovation', spaces, upgrades });
  const addition = await post({ zipCode: '07042', section: 'addition', spaces, upgrades });
  const house = await post({ zipCode: '07042', section: 'house', spaces, upgrades });
  assert.equal(reno.json.band, '$50K \u2013 $75K');
  assert.equal(addition.json.band, '$125K \u2013 $150K');
  assert.equal(house.json.band, '$0 \u2013 $25K');

  const QpoCost = require('./sites/backend/netlify/functions/qpo-cost');
  const { getZipMultiplier } = require('./sites/backend/netlify/functions/get-multiplier');
  const priced = QpoCost.priceScope({
    spaces, upgrades, cci: getZipMultiplier('07042'), data: ScopifyData,
  });
  assert.equal(priced.totals.directCostsTotal, 186180);
  assert.equal(priced.totals.grandTotal, 212245);
  assert.equal(priced.totals.directCostsTotal.toLocaleString('en-US'), '186,180');
  assert.equal(priced.totals.grandTotal.toLocaleString('en-US'), '212,245');
});

test('snapshot section returns renovation, addition and total bands', async () => { // pragma: allowlist secret
  const { status, json } = await post({
    zipCode: '07042',
    section: 'snapshot',
    spaces: [kitchenSpace(), familyAddition()],
    upgrades: [],
  });
  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.bands.renovation, '$50K \u2013 $75K');
  assert.equal(typeof json.bands.addition, 'string');
  assert.equal(typeof json.bands.total, 'string');
  assert.equal(json.cci, undefined);
});

test('calculator function names before Generate are mounted by filename', () => {
  const html = fs.readFileSync(path.join(__dirname, 'sites/homeowner/index.html'), 'utf8');
  const names = [...html.matchAll(/API_BASE\s*\+\s*'\/([a-z0-9-]+)/g)].map(m => m[1]);
  const beforeGenerate = names.filter(name => name !== 'generate-report');
  assert.ok(beforeGenerate.includes('section-band'));
  const missing = beforeGenerate.filter(name => {
    return !fs.existsSync(path.join(fnDir, name + '.js')) && !fs.existsSync(path.join(fnDir, name + '.mjs'));
  });
  assert.deepEqual(missing, []);
});
