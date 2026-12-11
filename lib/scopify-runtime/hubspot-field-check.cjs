// Compare hubspot-field-map.json to a portal property schema.
// Network calls are GET /crm/v3/properties/{objectType} only, and only
// when HUBSPOT_SANDBOX_TOKEN is set and the portal id is 248238808.
// Any other portal id, including 242039746, is refused before fetch.

const fs = require('node:fs');
const path = require('node:path');
const { assertHubspotApiUrl } = require('./forbidden-hosts.cjs');

const SANDBOX_PORTAL_ID = '248238808';
const LIVE_PORTAL_ID = '242039746';
const OBJECTS = ['contacts', 'deals'];

const STANDARD_PROPERTIES = {
  contacts: [
    'email', 'firstname', 'lastname', 'phone', 'company', 'city', 'state', 'zip',
    'website', 'createdate', 'hs_object_id', 'hs_lastmodifieddate', 'hs_lead_status',
    'lifecyclestage',
  ],
  deals: [
    'dealname', 'pipeline', 'dealstage', 'createdate', 'hs_object_id', 'hs_lastmodifieddate',
  ],
};

function loadMap(mapPath) {
  return JSON.parse(fs.readFileSync(mapPath, 'utf8'));
}

function namesFor(map, objectType) {
  return (map.properties || [])
    .filter((row) => row.object === objectType || row.object === 'both')
    .map((row) => row.name);
}

function fixtureNames(catalog, objectType) {
  const custom = (objectType === 'contacts' ? catalog.contactProperties : catalog.dealProperties) || [];
  return new Set([...custom.map((row) => row.name), ...STANDARD_PROPERTIES[objectType]]);
}

function diffNames(expected, actual) {
  const actualSet = actual instanceof Set ? actual : new Set(actual);
  const expectedList = [...new Set(expected)].sort();
  const matched = expectedList.filter((name) => actualSet.has(name));
  const missing = expectedList.filter((name) => !actualSet.has(name));
  const extra = [...actualSet].filter((name) => !expectedList.includes(name)).sort();
  return { matched, missing, extra };
}

function refusePortal(portalId) {
  const id = String(portalId || '').trim();
  if (!id || id === SANDBOX_PORTAL_ID) return;
  const error = new Error(
    id === LIVE_PORTAL_ID
      ? `Refusing HubSpot portal ${LIVE_PORTAL_ID}: that is the live CRM.`
      : `Refusing HubSpot portal ${id}. Field checks call only portal ${SANDBOX_PORTAL_ID}.`,
  );
  error.code = id === LIVE_PORTAL_ID ? 'LIVE_PORTAL_REFUSED' : 'PORTAL_REFUSED';
  throw error;
}

function renderReport({ sourceNote, sections, calledNetwork }) {
  const lines = [
    '# HubSpot field parity',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    sourceNote,
    '',
    calledNetwork
      ? 'Calls made: GET /crm/v3/properties/contacts and GET /crm/v3/properties/deals on portal 248238808.'
      : 'skipped: no sandbox token',
    '',
    'Matched properties are in the field map and in the compared schema. Missing properties are in the map only. Extra properties are in the compared schema only.',
    '',
  ];
  for (const section of sections) {
    lines.push(`## ${section.object}`);
    lines.push('');
    lines.push(`### Matched (${section.matched.length})`);
    lines.push('');
    lines.push(section.matched.length ? section.matched.map((name) => `- ${name}`).join('\n') : '- (none)');
    lines.push('');
    lines.push(`### Missing (${section.missing.length})`);
    lines.push('');
    lines.push(section.missing.length ? section.missing.map((name) => `- ${name}`).join('\n') : '- (none)');
    lines.push('');
    lines.push(`### Extra (${section.extra.length})`);
    lines.push('');
    lines.push(section.extra.length ? section.extra.map((name) => `- ${name}`).join('\n') : '- (none)');
    lines.push('');
  }
  return lines.join('\n');
}

async function fetchPropertyNames(objectType, token, fetchImpl, apiBase) {
  const url = assertHubspotApiUrl(`${apiBase}/crm/v3/properties/${objectType}`);
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
  });
  if (!response.ok) {
    const error = new Error(`GET /crm/v3/properties/${objectType} returned ${response.status}`);
    error.code = 'HUBSPOT_PROPERTIES_GET_FAILED';
    throw error;
  }
  const body = await response.json();
  return new Set((body.results || []).map((row) => row.name).filter(Boolean));
}

async function checkHubspotFields(options = {}) {
  const repoRoot = options.repoRoot || path.join(__dirname, '../..');
  const mapPath = options.mapPath || path.join(__dirname, 'hubspot-field-map.json');
  const outPath = options.outPath || path.join(repoRoot, 'docs/qa/hubspot-field-parity.md');
  const map = options.map || loadMap(mapPath);
  const explicitPortal = options.portalId != null ? String(options.portalId).trim() : '';
  const envPortal = String(process.env.HUBSPOT_SANDBOX_PORTAL_ID || '').trim();
  const token = options.token != null
    ? String(options.token).trim()
    : String(process.env.HUBSPOT_SANDBOX_TOKEN || '').trim();
  const portalId = explicitPortal || envPortal;

  if (explicitPortal) refusePortal(explicitPortal);
  if (envPortal) refusePortal(envPortal);
  if (token && portalId !== SANDBOX_PORTAL_ID) {
    refusePortal(portalId || 'unset');
  }

  const sections = [];
  let calledNetwork = false;
  let sourceNote = 'Compared with the sandbox catalog fixture in `lib/scopify-runtime/sandbox-catalog.cjs`, plus the standard HubSpot properties this code reads and writes.';

  if (token) {
    const fetchImpl = options.fetch;
    if (typeof fetchImpl !== 'function') {
      const error = new Error('A fetch implementation is required when HUBSPOT_SANDBOX_TOKEN is set from a test. The CLI supplies global fetch.');
      error.code = 'FETCH_REQUIRED';
      throw error;
    }
    const apiBase = options.apiBase || 'https://api.hubapi.com';
    calledNetwork = true;
    sourceNote = `Compared with GET property schemas on portal ${SANDBOX_PORTAL_ID}.`;
    for (const objectType of OBJECTS) {
      const actual = await fetchPropertyNames(objectType, token, fetchImpl, apiBase);
      const result = diffNames(namesFor(map, objectType), actual);
      sections.push({ object: objectType, ...result });
    }
  } else {
    const catalog = options.catalog || require('./sandbox-catalog.cjs');
    for (const objectType of OBJECTS) {
      const result = diffNames(namesFor(map, objectType), fixtureNames(catalog, objectType));
      sections.push({ object: objectType, ...result });
    }
  }

  const markdown = renderReport({ sourceNote, sections, calledNetwork });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, markdown);
  return { outPath, sections, calledNetwork, markdown };
}

module.exports = {
  SANDBOX_PORTAL_ID,
  LIVE_PORTAL_ID,
  STANDARD_PROPERTIES,
  loadMap,
  namesFor,
  diffNames,
  refusePortal,
  checkHubspotFields,
  renderReport,
};
