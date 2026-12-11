// Read-only rehearsal export. Sandbox portal 248238808 only, and only
// with HUBSPOT_SANDBOX_TOKEN. Otherwise it writes the in-process
// sandbox-fake records and does not open a socket. Live portal
// 242039746 is refused. URLs other than https://api.hubapi.com are refused.

const fs = require('node:fs');
const path = require('node:path');
const { assertHubspotApiUrl } = require('./forbidden-hosts.cjs');
const { SANDBOX_PORTAL_ID, refusePortal } = require('./hubspot-field-check.cjs');

async function readJson(response) {
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

async function getPages(fetchImpl, token, apiBase, objectType) {
  const rows = [];
  let after = '';
  for (let page = 0; page < 20; page += 1) {
    const paging = after ? `&after=${encodeURIComponent(after)}` : '';
    const url = assertHubspotApiUrl(`${apiBase}/crm/v3/objects/${objectType}?limit=100${paging}`);
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
    if (!response.ok) {
      const error = new Error(`GET /crm/v3/objects/${objectType} returned ${response.status}`);
      error.code = 'HUBSPOT_EXPORT_GET_FAILED';
      throw error;
    }
    const body = await readJson(response);
    rows.push(...(body.results || []));
    after = body.paging?.next?.after || '';
    if (!after) break;
  }
  return rows;
}

async function assertSandboxPortal(fetchImpl, token, apiBase) {
  const url = assertHubspotApiUrl(`${apiBase}/account-info/v3/details`);
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
  });
  if (!response.ok) {
    const error = new Error(`GET /account-info/v3/details returned ${response.status}`);
    error.code = 'HUBSPOT_EXPORT_GET_FAILED';
    throw error;
  }
  const body = await readJson(response);
  const portalId = String(body.portalId || '');
  if (portalId !== SANDBOX_PORTAL_ID) {
    const error = new Error(
      portalId === '242039746'
        ? 'Refusing HubSpot portal 242039746: that is the live CRM.'
        : `Refusing HubSpot portal ${portalId || 'unknown'}. Export calls only portal ${SANDBOX_PORTAL_ID}.`,
    );
    error.code = portalId === '242039746' ? 'LIVE_PORTAL_REFUSED' : 'PORTAL_REFUSED';
    throw error;
  }
}

async function fakeRecords(objectType) {
  const { handleSandboxRequest } = require('./sandbox-store.cjs');
  const rows = [];
  let after = 0;
  for (let page = 0; page < 20; page += 1) {
    const response = await handleSandboxRequest(
      'GET',
      `https://api.hubapi.com/crm/v3/objects/${objectType}?limit=100&after=${after}`,
      null,
    );
    const body = await readJson(response);
    rows.push(...(body.results || []));
    const next = body.paging?.next?.after;
    if (!next) break;
    after = Number(next);
  }
  return rows;
}

async function exportHubspotReadonly(options = {}) {
  const apiBase = options.url || 'https://api.hubapi.com';
  if (options.url) assertHubspotApiUrl(options.url);
  const explicitPortal = options.portalId != null ? String(options.portalId).trim() : '';
  const envPortal = String(process.env.HUBSPOT_SANDBOX_PORTAL_ID || '').trim();
  if (explicitPortal) refusePortal(explicitPortal);
  if (envPortal) refusePortal(envPortal);
  const token = options.token != null
    ? String(options.token).trim()
    : String(process.env.HUBSPOT_SANDBOX_TOKEN || '').trim();
  const portalId = explicitPortal || envPortal;
  if (token && portalId !== SANDBOX_PORTAL_ID) refusePortal(portalId || 'unset');

  const outPath = options.outPath || path.join(options.repoRoot || path.join(__dirname, '../..'), 'qa/2026-12-10-db-mirror/hubspot-readonly-export.json');
  let payload;
  if (token) {
    const fetchImpl = options.fetch;
    if (typeof fetchImpl !== 'function') {
      const error = new Error('A fetch implementation is required when a sandbox token is set from a test.');
      error.code = 'FETCH_REQUIRED';
      throw error;
    }
    await assertSandboxPortal(fetchImpl, token, apiBase);
    payload = {
      source: 'sandbox',
      portalId: SANDBOX_PORTAL_ID,
      contacts: await getPages(fetchImpl, token, apiBase, 'contacts'),
      deals: await getPages(fetchImpl, token, apiBase, 'deals'),
    };
  } else {
    payload = {
      source: 'sandbox-fake',
      portalId: 'sandbox-fake',
      note: 'skipped: no sandbox token',
      contacts: await fakeRecords('contacts'),
      deals: await fakeRecords('deals'),
    };
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`);
  return { outPath, payload };
}

module.exports = { exportHubspotReadonly };
