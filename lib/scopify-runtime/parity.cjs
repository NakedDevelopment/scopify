// Calculator parity. The sandbox path is QpoCost.priceScope (what
// generate-report and section-band call). The original path is the
// imported formula written out beside it: ScopifyData.spaceCost,
// upgradeCost, the 0.80 x 0.175 premium, and the floor-to-$10 fee.
// No network. A base URL is refused before any fetch.

const fs = require('node:fs');
const path = require('node:path');
const QpoCost = require('./sites/backend/netlify/functions/qpo-cost');
const ScopifyData = require('./sites/backend/netlify/functions/scopify-data-additions');
const { getZipMultiplier } = require('./sites/backend/netlify/functions/get-multiplier');
const sectionBand = require('./sites/backend/netlify/functions/section-band');
const { assertAllowedBase } = require('./forbidden-hosts.cjs');

const FEE_RATE = 7.5;
const BRACKET = 25000;

const ORIGINAL_ZIPS = [
  ['S01', 'MA', '02108'],
  ['S02', 'NJ', '07042'],
  ['S03', 'PA', '19103'],
  ['S04', 'DC', '20001'],
  ['S05', 'NC', '27601'],
  ['S06', 'GA', '30303'],
  ['S07', 'IL', '60601'],
  ['S08', 'MN', '55401'],
  ['S09', 'CO', '80202'],
  ['S10', 'CA', '94102'],
];

const MORE_STATES = [
  ['RI', '02903'], ['NH', '03301'], ['ME', '04101'], ['VT', '05401'], ['CT', '06103'],
  ['NY', '10501'], ['DE', '19801'], ['MD', '21701'], ['VA', '23219'], ['SC', '29201'],
  ['FL', '33101'], ['AL', '35203'], ['TN', '37201'], ['MS', '39201'], ['KY', '40202'],
  ['OH', '43215'], ['IN', '46204'], ['MI', '48201'], ['IA', '50309'], ['SD', '57104'],
  ['ND', '58501'], ['MT', '59601'], ['MO', '63101'], ['KS', '66603'], ['NE', '68102'],
  ['LA', '70112'], ['AR', '72201'], ['OK', '73102'], ['TX', '75201'], ['WY', '82001'],
  ['ID', '83702'], ['UT', '84101'], ['AZ', '85001'], ['NM', '87501'], ['NV', '89101'],
  ['HI', '96813'], ['OR', '97201'], ['WA', '98101'], ['AK', '99501'],
];

function basket(activity, roomId) {
  const act = ScopifyData.activities[activity];
  if (!act) throw new Error('missing activity ' + activity);
  const room = act.rooms.find(item => item.id === roomId);
  if (!room) throw new Error('missing room ' + activity + ' ' + roomId);
  return (room.starterBasket || []).map(item => ({
    tier: item.tier, id: item.id, qty: Number(item.qty) || 1,
  }));
}

function roomById(activity, roomId) {
  return ScopifyData.activities[activity].rooms.find(item => item.id === roomId);
}

function space(uid, activity, roomId, mode, floor, finish, intensity, selections, extra) {
  return {
    uid, activity, roomId, mode, floor, finish, intensity,
    selections: selections || basket(activity, roomId),
    ...extra,
  };
}

function kitchen(uid, mode, floor, finish, intensity) {
  return space(uid || 's1', 'COOKING', 'kitchen', mode || 'renovation', floor || '1st', finish || 'Good', intensity || 'Full Gut / From Scratch');
}

function findBath() {
  const rooms = ScopifyData.activities['SELF-CARE'].rooms;
  return rooms.find(item => /bath/i.test(item.id) && (item.starterBasket || []).length) || rooms.find(item => (item.starterBasket || []).length);
}

function formatEnd(amount) {
  if (!(amount > 0)) return '$0';
  if (amount >= 1000000) {
    const text = (amount / 1000000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return '$' + text + 'M';
  }
  return '$' + (amount / 1000) + 'K';
}

function bandLabel(direct, grand) {
  if (!(direct > 0)) return '$0';
  const low = Math.floor(direct / BRACKET) * BRACKET;
  let high = Math.ceil(grand / BRACKET) * BRACKET;
  if (!(high > low)) high = low + BRACKET;
  return formatEnd(low) + ' \u2013 ' + formatEnd(high);
}

function formulaFee(lowEnd, feeRatePct) {
  const rate = Number(feeRatePct);
  if (!Number.isFinite(rate) || rate < QpoCost.FEE_RATE_MIN || rate > QpoCost.FEE_RATE_MAX) return null;
  return Math.floor((Number(lowEnd) || 0) * (rate / 100) / 10) * 10;
}

function formulaRetainers(fee) {
  if (fee === null || fee === undefined) return null;
  const value = Number(fee) || 0;
  const first = Math.floor(value * 0.50 / 10) * 10;
  const second = Math.floor(value * 0.25 / 10) * 10;
  const third = Math.floor(value * 0.15 / 10) * 10;
  return [first, second, third, value - first - second - third];
}

function formulaTotals(spaces, upgrades, cci) {
  if (!Number.isFinite(cci) || cci <= 0) return { error: 'Cannot price this scope: no neighborhood cost index' };
  let direct = 0;
  let priced = 0;
  for (const item of spaces) {
    const act = ScopifyData.activities[item.activity];
    if (!act) return { error: 'Unknown activity: ' + item.activity };
    const room = act.rooms.find(entry => entry.id === item.roomId);
    if (!room) return { error: 'Unknown room ' + item.roomId + ' in ' + item.activity };
    const selections = Array.isArray(item.selections) ? item.selections : [];
    for (const selection of selections) {
      const list = act.features[selection.tier] || [];
      if (!list.some(feature => feature.id === selection.id)) {
        return { error: 'Unknown feature in ' + item.activity + '::' + item.roomId + ': [' + selection.tier + '] ' + selection.id };
      }
    }
    const mode = item.mode === 'addition' ? 'addition' : 'renovation';
    direct += Math.round(ScopifyData.spaceCost({
      activityName: item.activity,
      roomId: item.roomId,
      selections,
      quantity: 1,
      finish: item.finish,
      intensity: item.intensity,
      floor: item.floor,
      cci,
      mode,
    }));
    priced += 1;
  }
  for (const upgrade of upgrades) {
    const def = ScopifyData.upgrades.find(entry => entry.id === upgrade.id);
    if (!def) return { error: 'Unknown upgrade: ' + upgrade.id };
    const qty = Math.max(0, parseInt(upgrade.qty, 10) || 0);
    if (qty === 0) continue;
    if (QpoCost.UPGRADE_FLOORS.indexOf(upgrade.floor) === -1) {
      return { error: 'Upgrade ' + upgrade.id + ' needs a floor (' + QpoCost.UPGRADE_FLOORS.join(' | ') + ')' };
    }
    direct += Math.round(ScopifyData.upgradeCost(upgrade.id, qty, cci));
    priced += 1;
  }
  if (priced === 0) return { error: 'Scope has no priced items' };
  const premium = Math.round(direct * 0.80 * 0.175);
  return { direct, premium, grand: direct + premium };
}

function cleanSpaces(spaces, cornerLot) {
  return (spaces || []).map(item => {
    const copy = {
      ...item,
      selections: (item.selections || []).map(selection => ({ ...selection })),
    };
    if (cornerLot && copy.mode === 'addition' && copy.frontYard === true) copy.frontYard = true;
    else delete copy.frontYard;
    return copy;
  });
}

function zipProblem(zip) {
  const digits = String(zip ?? '').trim();
  if (!/^\d{5}$/.test(digits)) return 'A valid 5-digit US ZIP code is required.';
  const cci = getZipMultiplier(digits);
  if (!Number.isFinite(cci) || cci <= 0) return 'Could not resolve the neighborhood cost index.';
  return null;
}

function moneyView(totals, feeRate, band) {
  if (totals.error) return { error: totals.error };
  const fee = formulaFee(totals.direct, feeRate);
  return {
    error: null,
    direct: totals.direct,
    premium: totals.premium,
    grand: totals.grand,
    fee,
    retainers: formulaRetainers(fee),
    band: band ? bandLabel(totals.direct, totals.grand) : undefined,
  };
}

function scopeView(scope, feeRate, band) {
  if (scope.error) return { error: scope.error.message };
  const fee = QpoCost.computeFee(scope.totals.directCostsTotal, feeRate);
  return {
    error: null,
    direct: scope.totals.directCostsTotal,
    premium: scope.totals.premiumAddOnsTotal,
    grand: scope.totals.grandTotal,
    fee,
    retainers: QpoCost.computeRetainers(fee),
    band: band ? bandLabel(scope.totals.directCostsTotal, scope.totals.grandTotal) : undefined,
  };
}

async function handlerBand(spec) {
  const result = await sectionBand.handler({
    httpMethod: 'POST',
    body: JSON.stringify({
      zipCode: spec.zip,
      section: spec.section,
      spaces: cleanSpaces(spec.spaces, spec.cornerLot),
      upgrades: spec.upgrades || [],
    }),
  });
  return { status: result.statusCode, json: JSON.parse(result.body) };
}

async function evaluate(spec) {
  if (spec.feeOnly) {
    const original = {
      error: null,
      direct: spec.lowEnd,
      premium: null,
      grand: null,
      fee: formulaFee(spec.lowEnd, spec.feeRate),
      retainers: formulaRetainers(formulaFee(spec.lowEnd, spec.feeRate)),
    };
    const sandbox = {
      error: null,
      direct: spec.lowEnd,
      premium: null,
      grand: null,
      fee: QpoCost.computeFee(spec.lowEnd, spec.feeRate),
      retainers: QpoCost.computeRetainers(QpoCost.computeFee(spec.lowEnd, spec.feeRate)),
    };
    return { original, sandbox };
  }

  const problem = zipProblem(spec.zip);
  if (problem) {
    let sandboxError = problem;
    if (spec.checkHandler) {
      const handled = await handlerBand({ ...spec, section: spec.section || 'renovation', spaces: spec.spaces || [] });
      sandboxError = handled.json.error || handled.json.band || JSON.stringify(handled.json);
    }
    return { original: { error: problem }, sandbox: { error: sandboxError } };
  }

  const cci = getZipMultiplier(String(spec.zip).trim());
  const spaces = cleanSpaces(spec.spaces, spec.cornerLot);
  const upgrades = spec.upgrades || [];
  const original = moneyView(formulaTotals(spaces, upgrades, cci), spec.feeRate, spec.band);
  const scope = QpoCost.priceScope({ spaces, upgrades, cci, data: ScopifyData });
  const sandbox = scopeView(scope, spec.feeRate, spec.band);
  if (spec.band) {
    const handled = await handlerBand(spec);
    if (handled.json.band) sandbox.band = handled.json.band;
    else sandbox.band = handled.json.error || 'handler-error';
  }
  original.cci = cci;
  sandbox.cci = cci;
  return { original, sandbox };
}

function dollarDelta(original, sandbox) {
  if ((original.error || null) !== (sandbox.error || null)) return 'mismatch';
  if (original.error) return 0;
  const fields = ['direct', 'premium', 'grand', 'fee'];
  for (const field of fields) {
    if ((original[field] ?? null) !== (sandbox[field] ?? null)) {
      return Number(sandbox[field] || 0) - Number(original[field] || 0);
    }
  }
  if (JSON.stringify(original.retainers) !== JSON.stringify(sandbox.retainers)) return 'retainers';
  if ((original.band || null) !== (sandbox.band || null)) return 'band';
  if ((original.cci || null) !== (sandbox.cci || null)) return 'cci';
  return 0;
}

function describeInputs(spec) {
  if (spec.feeOnly) return `low-end $${spec.lowEnd} at ${spec.feeRate}%`;
  const rooms = (spec.spaces || []).map(item => `${item.mode} ${item.roomId} ${item.finish || ''} ${item.floor || ''}`.trim()).join('; ');
  const upgrades = (spec.upgrades || []).map(item => `${item.id} x${item.qty}`).join('; ');
  const flags = [
    spec.cornerLot ? 'corner lot' : '',
    (spec.spaces || []).some(item => item.frontYard) ? 'front yard' : '',
  ].filter(Boolean).join(', ');
  return [`ZIP ${spec.zip}`, rooms || 'no rooms', upgrades, flags].filter(Boolean).join(' | ');
}

function describeOutput(row) {
  if (!row) return '';
  if (row.error) return 'error: ' + row.error;
  const retainers = row.retainers ? row.retainers.join('/') : '';
  const parts = [];
  if (row.direct != null) parts.push('direct ' + row.direct);
  if (row.premium != null) parts.push('premium ' + row.premium);
  if (row.grand != null) parts.push('grand ' + row.grand);
  if (row.fee != null) parts.push('fee ' + row.fee);
  if (retainers) parts.push('retainers ' + retainers);
  if (row.band) parts.push('band ' + row.band);
  if (row.cci != null) parts.push('cci ' + row.cci);
  return parts.join('; ');
}

function buildCases() {
  const cases = [];
  for (const [id, state, zip] of ORIGINAL_ZIPS) {
    cases.push({
      id, group: 'original-10', zip, state, feeRate: FEE_RATE, band: true, section: 'renovation',
      spaces: [kitchen()], upgrades: [],
      note: 'simple kitchen renovation',
    });
  }
  let n = 1;
  const add = spec => {
    cases.push({ id: 'N' + String(n).padStart(2, '0'), feeRate: FEE_RATE, ...spec });
    n += 1;
  };
  for (const [state, zip] of MORE_STATES) {
    add({
      group: 'state', zip, state, band: true, section: 'renovation',
      spaces: [kitchen()], upgrades: [], note: state + ' kitchen renovation',
    });
  }

  const bath = findBath();
  const family = space('s2', 'HANGING OUT / ENTERTAINING', 'family-room', 'renovation', '1st', 'Good', 'Full Gut / From Scratch');
  const bathSpace = space('s3', 'SELF-CARE', bath.id, 'renovation', '2nd', 'Good', 'Full Gut / From Scratch');
  add({
    group: 'multi-room', zip: '07042', band: true, section: 'renovation',
    spaces: [kitchen('s1'), family, bathSpace], upgrades: [],
    note: 'kitchen, family room, and ' + bath.id,
  });
  add({
    group: 'multi-room', zip: '19103', section: 'renovation',
    spaces: [
      kitchen('s1', 'renovation', '1st', 'Superior', 'Full Gut / From Scratch'),
      space('s2', 'COOKING', 'kitchen', 'renovation', 'Basement', 'Bargain', 'Good Update / Reconfigure'),
    ],
    upgrades: [],
    note: 'two kitchens, Superior full gut and Bargain reconfigure',
  });
  add({
    group: 'addition', zip: '07042', section: 'addition', band: true,
    spaces: [space('s1', 'HANGING OUT / ENTERTAINING', 'family-room', 'addition', '1st', 'Good', 'Full Gut / From Scratch')],
    upgrades: [], note: 'family-room addition on the first floor',
  });
  add({
    group: 'addition', zip: '02108', section: 'addition',
    spaces: [space('s1', 'HANGING OUT / ENTERTAINING', 'family-room', 'addition', '2nd', 'Superior', 'Full Gut / From Scratch')],
    upgrades: [], note: 'second-floor addition, foundation factor for 2nd',
  });
  add({
    group: 'addition', zip: '30303', cornerLot: true, section: 'addition',
    spaces: [space('s1', 'HANGING OUT / ENTERTAINING', 'family-room', 'addition', '1st', 'Good', 'Full Gut / From Scratch', null, { frontYard: true })],
    upgrades: [], note: 'corner lot, addition extends into the front yard',
  });
  add({
    group: 'addition', zip: '60601', cornerLot: true, section: 'addition',
    spaces: [space('s1', 'HANGING OUT / ENTERTAINING', 'family-room', 'addition', '1st', 'Good', 'Full Gut / From Scratch', null, { frontYard: false })],
    upgrades: [], note: 'corner lot, addition does not reach a front yard',
  });
  add({
    group: 'addition', zip: '80202', cornerLot: false,
    spaces: [space('s1', 'HANGING OUT / ENTERTAINING', 'family-room', 'addition', '1st', 'Good', 'Full Gut / From Scratch', null, { frontYard: true })],
    upgrades: [], note: 'front-yard flag dropped because the lot is not a corner',
  });
  add({
    group: 'whole-house', zip: '07042', section: 'house', band: true,
    spaces: [],
    upgrades: [{ id: 'door-garage-9-feet-wide-purchase-install', qty: 1, floor: '1st' }],
    note: 'whole-house garage door',
  });
  add({
    group: 'whole-house', zip: '55401', section: 'house',
    spaces: [kitchen()],
    upgrades: [
      { id: 'ceilings-refinishing-7x10-foot-area-70-sf', qty: 2, floor: 'Multiple' },
      { id: 'door-garage-9-feet-wide-purchase-install', qty: 1, floor: 'Detached structure' },
    ],
    note: 'kitchen plus whole-house upgrades on Multiple and Detached structure',
  });

  const hall = roomById('MOVING AROUND', 'hall-vestibule');
  add({
    group: 'size', zip: '07042',
    spaces: [space('s1', 'MOVING AROUND', 'hall-vestibule', 'renovation', '1st', 'Good', 'Full Gut / From Scratch', [])],
    upgrades: [],
    note: 'minimum size, empty basket floors at minSf ' + (hall && hall.minSf),
  });
  const maxSelections = basket('COOKING', 'kitchen').map((item, index) => ({
    ...item, qty: index === 0 ? 40 : item.qty,
  }));
  add({
    group: 'size', zip: '94102',
    spaces: [space('s1', 'COOKING', 'kitchen', 'renovation', '1st', 'Superior', 'Full Gut / From Scratch', maxSelections)],
    upgrades: [{ id: 'door-garage-9-feet-wide-purchase-install', qty: 12, floor: '1st' }],
    note: 'maximum size, feature qty 40 and garage door qty 12',
  });
  add({
    group: 'intensity', zip: '27601',
    spaces: [kitchen('s1', 'renovation', '1st', 'Good', 'Replace / Refinish Only')],
    upgrades: [], note: 'replace / refinish only',
  });
  add({
    group: 'uncovered', zip: '00901', checkHandler: true, section: 'renovation',
    spaces: [kitchen()], upgrades: [],
    note: 'Puerto Rico ZIP is not in the table; original getZipMultiplier returns 1.0',
  });
  add({
    group: 'uncovered', zip: '10001', checkHandler: true, section: 'renovation',
    spaces: [kitchen()], upgrades: [],
    note: '10001 is outside the New York ranges; original returns 1.0, not a distinct error',
  });
  add({
    group: 'uncovered', zip: '0704', checkHandler: true, spaces: [kitchen()], upgrades: [],
    note: 'short ZIP, same error as the original gate',
  });
  add({
    group: 'uncovered', zip: 'ABCDE', checkHandler: true, spaces: [kitchen()], upgrades: [],
    note: 'non-numeric ZIP, same error as the original gate',
  });
  add({
    group: 'fee', feeOnly: true, lowEnd: 137855, feeRate: 7.5,
    note: 'documented fee check 137855 to 10330',
  });
  add({
    group: 'fee', feeOnly: true, lowEnd: 625291, feeRate: 7.5,
    note: 'documented fee check 625291 to 46890',
  });
  add({
    group: 'error', zip: '07042',
    spaces: [space('s1', 'COOKING', 'not-a-room', 'renovation', '1st', 'Good', 'Full Gut / From Scratch', [])],
    upgrades: [], note: 'unknown room, same error as priceScope',
  });
  return cases;
}

async function runParity(options) {
  const opts = options || {};
  const cases = buildCases();
  const rows = [];
  for (const spec of cases) {
    const evaluated = await evaluate(spec);
    if (opts.forceCase && spec.id === opts.forceCase && evaluated.sandbox && evaluated.sandbox.grand != null) {
      evaluated.sandbox.grand += 1;
      if (evaluated.sandbox.direct != null) evaluated.sandbox.direct += 1;
    }
    const difference = dollarDelta(evaluated.original, evaluated.sandbox);
    rows.push({
      id: spec.id,
      group: spec.group,
      note: spec.note || '',
      inputs: describeInputs(spec),
      original: describeOutput(evaluated.original),
      sandbox: describeOutput(evaluated.sandbox),
      difference,
    });
  }
  const failures = rows.filter(row => row.difference !== 0);
  return { rows, failures, originalCount: ORIGINAL_ZIPS.length };
}

function money(difference) {
  if (difference === 0) return '$0';
  if (typeof difference === 'number') return (difference > 0 ? '+' : '') + '$' + difference;
  return String(difference);
}

function renderMarkdown(result) {
  const lines = [];
  lines.push('# Calculator parity, December 2026');
  lines.push('');
  lines.push('The sandbox column is `QpoCost.priceScope` plus `computeFee`, which is what `generate-report.js` and `section-band.js` call. The original column is the imported formula: `ScopifyData.spaceCost`, `upgradeCost`, premium add-ons at 80% × 17.5%, and the floor-to-$10 fee. Both read `get-multiplier.js` in this repository.');
  lines.push('');
  lines.push('No request was sent to any `scopifyapp.com`, `sweebearchitecture.com`, or Netlify host. The harness refuses those hosts before `fetch`.');
  lines.push('');
  if (result.failures.length) {
    lines.push('## Differences');
    lines.push('');
    lines.push('Any non-zero difference fails the run.');
    lines.push('');
    for (const row of result.failures) {
      lines.push('- `' + row.id + '` difference ' + money(row.difference) + ' — ' + row.inputs);
    }
    lines.push('');
  } else {
    lines.push('Differences: none. Every case is $0.');
    lines.push('');
  }
  lines.push('| Case | Inputs | Original output | Sandbox output | Difference |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const row of result.rows) {
    const cell = value => String(value).replace(/\|/g, '/');
    lines.push('| ' + [row.id, cell(row.inputs), cell(row.original), cell(row.sandbox), money(row.difference)].join(' | ') + ' |');
  }
  lines.push('');
  lines.push(result.rows.length + ' cases (' + result.originalCount + ' original simple runs, ' + (result.rows.length - result.originalCount) + ' added).');
  lines.push('');
  return lines.join('\n');
}

function refuseRemoteCompare(baseUrl) {
  assertAllowedBase(baseUrl);
  const error = new Error('Refusing remote compare. Parity uses the imported code in this repository, not a deployed site.');
  error.code = 'REMOTE_COMPARE_REFUSED';
  throw error;
}

async function main() {
  const force = process.argv.includes('--force-fail');
  const write = process.argv.includes('--write');
  const target = process.argv.find(arg => arg.startsWith('--against='));
  if (target) refuseRemoteCompare(target.slice('--against='.length));
  const result = await runParity({ forceCase: force ? 'S01' : null });
  if (write && !force) {
    const file = path.join(__dirname, '../../docs/qa/parity-2026-12.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, renderMarkdown(result));
    console.log('wrote ' + file);
  }
  console.log('cases ' + result.rows.length + ' failures ' + result.failures.length);
  if (result.failures.length) {
    console.error('PARITY FAILURES');
    for (const row of result.failures) {
      console.error(row.id + ' difference ' + money(row.difference));
      console.error('  original ' + row.original);
      console.error('  sandbox  ' + row.sandbox);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error && error.message ? error.message : error);
    process.exit(1);
  });
}

module.exports = {
  runParity,
  renderMarkdown,
  buildCases,
  refuseRemoteCompare,
  ORIGINAL_ZIPS,
};
