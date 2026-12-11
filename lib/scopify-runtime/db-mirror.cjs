// Postgres mirror of sandbox CRM records. Off unless SCOPIFY_DB_MIRROR=on
// and DATABASE_URL is set. This file never imports @workspace/db: the
// servers must boot when DATABASE_URL is unset, and that package throws
// on import without it. The SQL matches lib/db/migrations.

const TABLE = {
  contacts: 'crm_mirror_contacts',
  deals: 'crm_mirror_deals',
};

let pool = null;

function mirrorRequested() {
  return String(process.env.SCOPIFY_DB_MIRROR || 'off').trim().toLowerCase() === 'on';
}

function databaseUrl() {
  return String(process.env.DATABASE_URL || '').trim();
}

function mirrorEnabled() {
  return mirrorRequested() && databaseUrl() !== '';
}

function describeDatabase() {
  const mode = mirrorEnabled() ? 'mirror' : 'off';
  return { mode, label: mode };
}

function portalIdFor(mode) {
  if (mode === 'sandbox-fake') return 'sandbox-fake';
  const id = String(process.env.HUBSPOT_SANDBOX_PORTAL_ID || '').trim();
  return id || 'sandbox';
}

function objectTypeFromUrl(urlString) {
  let pathname = '';
  try { pathname = new URL(urlString).pathname; } catch { return ''; }
  if (pathname.includes('/properties/')) return '';
  const match = pathname.match(/\/crm\/v3\/objects\/(contacts|deals)(?:\/|$)/);
  return match ? match[1] : '';
}

function collectRecords(body, into) {
  if (!body || typeof body !== 'object') return;
  if (body.id != null && body.properties && typeof body.properties === 'object' && !Array.isArray(body.properties)) {
    into.push(body);
  }
  if (Array.isArray(body.results)) {
    for (const row of body.results) collectRecords(row, into);
  }
}

function getPool() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: databaseUrl(), max: 4 });
  }
  return pool;
}

async function closeMirror() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

async function upsertRecord(objectType, portalId, record) {
  const table = TABLE[objectType];
  if (!table) return;
  const hubspotId = String(record.id);
  const properties = JSON.stringify(record.properties || {});
  await getPool().query(
    `INSERT INTO ${table} (hubspot_id, portal_id, properties, synced_at)
     VALUES ($1, $2, $3::jsonb, NOW())
     ON CONFLICT (portal_id, hubspot_id)
     DO UPDATE SET properties = EXCLUDED.properties, synced_at = EXCLUDED.synced_at`,
    [hubspotId, portalId, properties],
  );
}

async function mirrorCrmExchange({ mode, url, response }) {
  if (!mirrorEnabled()) return;
  if (mode !== 'sandbox' && mode !== 'sandbox-fake') return;
  const objectType = objectTypeFromUrl(url);
  if (!objectType) return;
  if (!response || response.status >= 400) return;
  let body = null;
  try {
    const copy = typeof response.clone === 'function' ? response.clone() : response;
    const text = await copy.text();
    body = text ? JSON.parse(text) : null;
  } catch {
    return;
  }
  const records = [];
  collectRecords(body, records);
  if (!records.length) return;
  const portalId = portalIdFor(mode);
  for (const record of records) {
    await upsertRecord(objectType, portalId, record);
  }
}

module.exports = {
  mirrorEnabled,
  describeDatabase,
  mirrorCrmExchange,
  closeMirror,
  objectTypeFromUrl,
};
