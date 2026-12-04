// In-process HubSpot stand-in. Same CRM v3 paths the SDK and the raw
// fetch calls use. Seeded with the catalog's three ZZQA architects.
// Nothing here opens a socket.

const { testArchitects } = require('./sandbox-catalog.cjs');

let seq = 8800000001000;
let contacts = new Map();
let deals = new Map();

function stamp(properties) {
  const now = new Date().toISOString();
  const out = {};
  for (const [key, value] of Object.entries(properties || {})) {
    if (value === undefined || value === null) continue;
    out[key] = String(value);
  }
  return { properties: out, now };
}

function record(id, properties, createdAt) {
  const now = createdAt || new Date().toISOString();
  return {
    id,
    properties: {
      ...properties,
      createdate: properties.createdate || now,
      hs_lastmodifieddate: now,
      hs_object_id: id,
    },
    createdAt: now,
    updatedAt: now,
  };
}

function seed() {
  contacts = new Map();
  deals = new Map();
  seq = 8800000001000;
  const now = new Date().toISOString();
  const earlier = '2020-01-01T00:00:00.000Z';
  for (const architect of testArchitects) {
    contacts.set(architect.id, record(architect.id, architect.properties, now));
  }
  contacts.set('zzqa-homeowner', record('zzqa-homeowner', {
    email: 'zzqa+homeowner@example.com',
    firstname: 'ZZQA',
    lastname: 'TestHomeowner',
    phone: '5555550199',
    zip: '07042',
  }, earlier));
  contacts.set('zzqa-other-homeowner', record('zzqa-other-homeowner', {
    email: 'zzqa+other@example.com',
    firstname: 'Other',
    lastname: 'Homeowner',
    phone: '5555550188',
    zip: '07042',
  }, earlier));
  deals.set('zzqa-deal-home', record('zzqa-deal-home', {
    dealname: 'ZZQA Kitchen',
    qpo_homeowner_email: 'zzqa+homeowner@example.com',
    qpo_homeowner_name: 'ZZQA TestHomeowner',
    qpo_homeowner_phone: '5555550199',
    qpo_homeowner_zip: '07042',
    qpo_homeowner_address: '1 ZZQA Test Lane',
    homeowner_city: 'Montclair',
    homeowner_state: 'NJ',
    qpo_status: 'generated',
    qpo_low_end_cost: '186180',
    qpo_total_cost: '212245',
    qpo_scope_summary: 'Kitchen renovation',
    qpo_generation_count: '1',
  }, earlier));
  deals.set('zzqa-deal-other', record('zzqa-deal-other', {
    dealname: 'Other outline',
    qpo_homeowner_email: 'zzqa+other@example.com',
    qpo_homeowner_name: 'Other Homeowner',
    qpo_homeowner_phone: '5555550188',
    qpo_homeowner_zip: '07042',
    qpo_homeowner_address: '9 Other Lane',
    homeowner_city: 'Montclair',
    homeowner_state: 'NJ',
    qpo_status: 'generated',
    qpo_low_end_cost: '50000',
    qpo_total_cost: '75000',
    qpo_scope_summary: 'Other project',
    qpo_generation_count: '1',
  }, earlier));
  deals.set('zzqa-lead-north', record('zzqa-lead-north', {
    dealname: 'ZZQA lead north',
    qpo_matched_architect: 'zzqa.architect.north@example.com',
    qpo_status: 'scheduling',
    qpo_source_deal_id: 'zzqa-source-north',
    qpo_homeowner_email: 'zzqa+homeowner@example.com',
    qpo_homeowner_name: 'ZZQA TestHomeowner',
    qpo_homeowner_phone: '5555550199',
    qpo_homeowner_zip: '07042',
    qpo_homeowner_address: '1 ZZQA Test Lane',
    qpo_workflow_stage: 'scheduling-discovery',
  }, earlier));
  deals.set('zzqa-lead-south', record('zzqa-lead-south', {
    dealname: 'ZZQA lead south',
    qpo_matched_architect: 'zzqa.architect.south@example.com',
    qpo_status: 'scheduling',
    qpo_source_deal_id: 'zzqa-source-south',
    qpo_homeowner_email: 'zzqa+other@example.com',
    qpo_homeowner_name: 'Other Homeowner',
    qpo_homeowner_phone: '5555550188',
    qpo_homeowner_zip: '07042',
    qpo_homeowner_address: '9 Other Lane',
    qpo_workflow_stage: 'scheduling-discovery',
  }, earlier));
}

seed();

function resetSandboxStore() {
  seed();
}

function present(value) {
  return value !== undefined && value !== null && String(value) !== '';
}

function comparable(propertyName, value) {
  const text = value == null ? '' : String(value);
  if (/email/i.test(propertyName)) return text.toLowerCase().trim();
  return text;
}

function matchesFilter(properties, filter) {
  const name = filter.propertyName;
  const raw = properties[name];
  const value = comparable(name, raw);
  switch (filter.operator) {
    case 'EQ':
      return value === comparable(name, filter.value);
    case 'NEQ':
      return value !== comparable(name, filter.value);
    case 'IN':
      return (filter.values || []).some((item) => value === comparable(name, item));
    case 'HAS_PROPERTY':
      return present(raw);
    case 'NOT_HAS_PROPERTY':
      return !present(raw);
    case 'GT':
    case 'GTE':
    case 'LT':
    case 'LTE': {
      if (!present(raw)) return false;
      const left = String(raw);
      const right = String(filter.value);
      if (filter.operator === 'GT') return left > right;
      if (filter.operator === 'GTE') return left >= right;
      if (filter.operator === 'LT') return left < right;
      return left <= right;
    }
    case 'CONTAINS_TOKEN':
      return value.toLowerCase().includes(String(filter.value || '').toLowerCase());
    default:
      return false;
  }
}

function search(records, body) {
  const groups = body.filterGroups || [];
  let rows = [...records.values()].filter((row) => {
    if (!groups.length) return true;
    return groups.some((group) => (group.filters || []).every((filter) => matchesFilter(row.properties, filter)));
  });
  const sort = (body.sorts || [])[0];
  if (sort && sort.propertyName) {
    const dir = sort.direction === 'DESCENDING' ? -1 : 1;
    rows.sort((a, b) => {
      const av = String(a.properties[sort.propertyName] ?? '');
      const bv = String(b.properties[sort.propertyName] ?? '');
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return 0;
    });
  }
  const limit = Number(body.limit) > 0 ? Number(body.limit) : 10;
  return {
    total: rows.length,
    results: rows.slice(0, limit).map((row) => publicRecord(row)),
  };
}

function publicRecord(row) {
  return {
    id: row.id,
    properties: { ...row.properties },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archived: false,
  };
}

function collection(objectType) {
  if (objectType === 'contacts') return contacts;
  if (objectType === 'deals') return deals;
  return null;
}

function createRecord(objectType, properties) {
  const bag = collection(objectType);
  if (objectType === 'contacts') {
    const email = comparable('email', properties.email);
    if (email) {
      for (const row of bag.values()) {
        if (comparable('email', row.properties.email) === email) {
          const error = new Error('Contact already exists');
          error.statusCode = 409;
          error.existingId = row.id;
          throw error;
        }
      }
    }
  }
  const { properties: stored, now } = stamp(properties);
  const id = String(++seq);
  stored.createdate = stored.createdate || now;
  stored.hs_lastmodifieddate = now;
  stored.hs_object_id = id;
  const row = { id, properties: stored, createdAt: now, updatedAt: now };
  bag.set(id, row);
  return publicRecord(row);
}

function updateRecord(objectType, id, properties) {
  const bag = collection(objectType);
  const row = bag.get(String(id));
  if (!row) return null;
  const { properties: stored, now } = stamp(properties);
  Object.assign(row.properties, stored);
  row.properties.hs_lastmodifieddate = now;
  row.updatedAt = now;
  return publicRecord(row);
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function parseBody(body) {
  if (!body) return {};
  if (typeof body === 'string') return body ? JSON.parse(body) : {};
  if (Buffer.isBuffer(body)) return JSON.parse(body.toString('utf8') || '{}');
  return body;
}

async function handleSandboxRequest(method, urlString, body) {
  const url = new URL(urlString);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const verb = String(method || 'GET').toUpperCase();
  let payload = {};
  try { payload = parseBody(body); } catch { payload = {}; }

  if (path.includes('/associations')) {
    return json(200, { status: 'COMPLETE', results: [] });
  }

  const searchMatch = path.match(/^\/crm\/v3\/objects\/(contacts|deals)\/search$/);
  if (verb === 'POST' && searchMatch) {
    return json(200, search(collection(searchMatch[1]), payload));
  }

  const objectMatch = path.match(/^\/crm\/v3\/objects\/(contacts|deals)(?:\/([^/]+))?$/);
  if (objectMatch) {
    const objectType = objectMatch[1];
    const id = objectMatch[2] ? decodeURIComponent(objectMatch[2]) : '';
    if (verb === 'POST' && !id) {
      try {
        return json(201, createRecord(objectType, payload.properties || {}));
      } catch (error) {
        if (error.statusCode === 409) {
          return json(409, {
            status: 'error',
            message: 'Contact already exists',
            category: 'CONFLICT',
            id: error.existingId,
          });
        }
        throw error;
      }
    }
    if (verb === 'GET' && !id) {
      const bag = collection(objectType);
      const limit = Math.min(Number(url.searchParams.get('limit')) || 100, 100);
      const after = Number(url.searchParams.get('after') || 0);
      const rows = [...bag.values()];
      const slice = rows.slice(after, after + limit);
      const next = after + limit < rows.length ? String(after + limit) : '';
      return json(200, {
        results: slice.map((row) => publicRecord(row)),
        ...(next ? { paging: { next: { after: next } } } : {}),
      });
    }
    if (verb === 'GET' && id && url.searchParams.get('idProperty') === 'email') {
      const want = comparable('email', id);
      for (const row of collection(objectType).values()) {
        if (comparable('email', row.properties.email) === want) return json(200, publicRecord(row));
      }
      return json(404, { status: 'error', message: 'resource not found', category: 'OBJECT_NOT_FOUND' });
    }
    if (verb === 'GET' && id) {
      const row = collection(objectType).get(id);
      if (!row) return json(404, { status: 'error', message: 'resource not found', category: 'OBJECT_NOT_FOUND' });
      return json(200, publicRecord(row));
    }
    if (verb === 'PATCH' && id) {
      const updated = updateRecord(objectType, id, payload.properties || {});
      if (!updated) return json(404, { status: 'error', message: 'resource not found', category: 'OBJECT_NOT_FOUND' });
      return json(200, updated);
    }
  }

  const batchMatch = path.match(/^\/crm\/v3\/objects\/(contacts|deals)\/batch\/read$/);
  if (verb === 'POST' && batchMatch) {
    const bag = collection(batchMatch[1]);
    const inputs = payload.inputs || [];
    const results = [];
    for (const input of inputs) {
      const row = bag.get(String(input.id));
      if (row) results.push(publicRecord(row));
    }
    return json(200, { status: 'COMPLETE', results });
  }

  if (path.startsWith('/crm/v3/properties/')) {
    return json(200, { results: [], name: path.split('/').pop(), options: payload.options || [] });
  }

  if (path === '/account-info/v3/details' || path === '/integrations/v1/me') {
    return json(200, { portalId: 'sandbox-fake', uiDomain: 'sandbox-fake.local' });
  }

  return json(404, { status: 'error', message: `sandbox-fake has no handler for ${verb} ${path}`, category: 'SCOPIFY_SANDBOX_FAKE' });
}

module.exports = {
  resetSandboxStore,
  handleSandboxRequest,
  createRecord,
  updateRecord,
  searchRecords(objectType, body) { return search(collection(objectType), body); },
};
