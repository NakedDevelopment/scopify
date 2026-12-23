// section-band.js — one section's planning range for the homeowner calculator.
//
// index.html posts the whole scope plus `section` ("renovation", "addition",
// or "house") and shows only the label this returns. Raw dollars and the
// neighborhood cost index stay here. The label is a coarse outward bracket
// of the same low (direct) and high (direct + premium add-ons) that
// qpo-cost.js uses for the outline, so a starter Kitchen in a 1.0 ZIP
// reads "$50K – $75K".
//
// Read-only. No HubSpot, no email, no payment, no stored record.

const QpoCost = require('./qpo-cost');
const ScopifyData = require('./scopify-data-additions');
const { getZipMultiplier } = require('./get-multiplier');

const BRACKET = 25000;
const SECTIONS = new Set(['renovation', 'addition', 'house', 'snapshot']);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: Object.assign({ 'Content-Type': 'application/json' }, CORS),
    body: JSON.stringify(body),
  };
}

function formatEnd(amount) {
  if (!(amount > 0)) return '$0';
  if (amount >= 1000000) {
    const text = (amount / 1000000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return '$' + text + 'M';
  }
  return '$' + (amount / 1000) + 'K';
}

// Snap the low end down and the high end up so the label cannot be inverted
// back into the exact construction cost.
function bandLabel(direct, grand) {
  if (!(direct > 0)) return '$0';
  const low = Math.floor(direct / BRACKET) * BRACKET;
  let high = Math.ceil(grand / BRACKET) * BRACKET;
  if (!(high > low)) high = low + BRACKET;
  return formatEnd(low) + ' \u2013 ' + formatEnd(high);
}

function modeOf(space) {
  return space && space.mode === 'addition' ? 'addition' : 'renovation';
}

function sectionSlice(section, spaces, upgrades) {
  const known = {};
  for (let i = 0; i < spaces.length; i++) {
    if (spaces[i] && spaces[i].uid) known[String(spaces[i].uid)] = 1;
  }
  if (section === 'house') {
    // Same set the calculator locks as whole-house: not tied to a room
    // that is still in this scope.
    return {
      spaces: [],
      upgrades: upgrades.filter(function (u) {
        return u && !(u.spaceUid && known[String(u.spaceUid)]);
      }),
    };
  }
  const sectionSpaces = spaces.filter(function (s) { return modeOf(s) === section; });
  const ids = {};
  for (let i = 0; i < sectionSpaces.length; i++) {
    if (sectionSpaces[i] && sectionSpaces[i].uid) ids[String(sectionSpaces[i].uid)] = 1;
  }
  return {
    spaces: sectionSpaces,
    upgrades: upgrades.filter(function (u) {
      return u && u.spaceUid && ids[String(u.spaceUid)];
    }),
  };
}

function hasPricedWork(spaces, upgrades) {
  if (spaces.length) return true;
  for (let i = 0; i < upgrades.length; i++) {
    if ((parseInt(upgrades[i] && upgrades[i].qty, 10) || 0) > 0) return true;
  }
  return false;
}

function priceSlice(section, spaces, upgrades, zip) {
  const slice = sectionSlice(section, spaces, upgrades);
  if (!hasPricedWork(slice.spaces, slice.upgrades)) return { ok: true, band: '$0' };
  const cci = getZipMultiplier(zip);
  if (!Number.isFinite(cci) || cci <= 0) {
    return { ok: false, status: 502, error: 'Could not resolve the neighborhood cost index.' };
  }
  const scope = QpoCost.priceScope({
    spaces: slice.spaces,
    upgrades: slice.upgrades,
    cci: cci,
    data: ScopifyData,
  });
  if (scope.error) {
    if (scope.error.status === 400) return { ok: true, band: '$0' };
    return { ok: false, status: scope.error.status, error: scope.error.message };
  }
  return { ok: true, band: bandLabel(scope.totals.directCostsTotal, scope.totals.grandTotal) };
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS, body: '' };
  }
  if (event.httpMethod && event.httpMethod !== 'POST') {
    return respond(405, { success: false, error: 'POST required' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (error) {
    return respond(400, { success: false, error: 'Invalid JSON' });
  }

  const section = body.section;
  if (!SECTIONS.has(section)) {
    return respond(400, { success: false, error: 'section must be renovation, addition, house, or snapshot' });
  }

  const zip = String(body.zipCode || '').trim();
  if (!/^\d{5}$/.test(zip)) {
    return respond(400, { success: false, error: 'A valid 5-digit US ZIP code is required.' });
  }

  const spaces = Array.isArray(body.spaces) ? body.spaces : [];
  const upgrades = Array.isArray(body.upgrades) ? body.upgrades : [];

  if (section === 'snapshot') {
    const bands = {};
    for (const part of ['renovation', 'addition']) {
      if (!spaces.some(function (space) { return modeOf(space) === part; })) continue;
      const priced = priceSlice(part, spaces, upgrades, zip);
      if (!priced.ok) return respond(priced.status, { success: false, error: priced.error });
      bands[part] = priced.band;
    }
    if (spaces.length) {
      const cci = getZipMultiplier(zip);
      if (!Number.isFinite(cci) || cci <= 0) {
        return respond(502, { success: false, error: 'Could not resolve the neighborhood cost index.' });
      }
      const whole = QpoCost.priceScope({ spaces, upgrades, cci, data: ScopifyData });
      if (whole.error && whole.error.status !== 400) {
        return respond(whole.error.status, { success: false, error: whole.error.message });
      }
      if (whole.totals) bands.total = bandLabel(whole.totals.directCostsTotal, whole.totals.grandTotal);
    }
    return respond(200, { success: true, bands });
  }

  const priced = priceSlice(section, spaces, upgrades, zip);
  if (!priced.ok) return respond(priced.status, { success: false, error: priced.error });
  return respond(200, { success: true, band: priced.band });
};
