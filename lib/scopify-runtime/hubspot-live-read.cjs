// GET-only HubSpot client for a later read of the live portal.
// It is not constructible unless every switch below is on, and none of
// those switches are set in this repo. It does not read HUBSPOT_ACCESS_TOKEN
// or HUBSPOT_TOKEN. Tests pass a stubbed fetch. The default fetch throws
// so a unit test cannot reach api.hubapi.com by accident.

const LIVE_PORTAL_ID = '242039746';

const ALLOWED = [
  {
    name: 'contact-by-email',
    test(url) {
      return /^\/crm\/v3\/objects\/contacts\/[^/]+$/.test(url.pathname)
        && url.searchParams.get('idProperty') === 'email';
    },
  },
  {
    name: 'deals-list',
    test(url) {
      return url.pathname === '/crm/v3/objects/deals';
    },
  },
  {
    name: 'associations-read',
    test(url) {
      return /^\/crm\/v3\/objects\/(contacts|deals)\/[^/]+\/associations\/(contacts|deals)$/.test(url.pathname)
        || /^\/crm\/v4\/objects\/(contacts|deals)\/[^/]+\/associations\/(contacts|deals)$/.test(url.pathname);
    },
  },
  {
    name: 'properties-read',
    test(url) {
      return /^\/crm\/v3\/properties\/(contacts|deals)(?:\/[^/]+)?$/.test(url.pathname);
    },
  },
];

function blockedFetch() {
  const error = new Error('HubSpot live read will not call the network unless a stub fetch is injected. The live switch is blocked.');
  error.code = 'HUBSPOT_LIVE_READ_NETWORK_BLOCKED';
  throw error;
}

function createHubspotLiveRead(options = {}) {
  const env = options.env || process.env;
  if (String(env.SCOPIFY_HUBSPOT_LIVE_READ || '').trim() !== 'enabled') {
    const error = new Error('SCOPIFY_HUBSPOT_LIVE_READ is not enabled');
    error.code = 'HUBSPOT_LIVE_READ_DISABLED';
    throw error;
  }
  if (String(env.SCOPIFY_EXTERNAL_ACTIONS || '').trim() !== 'enabled') {
    const error = new Error('SCOPIFY_EXTERNAL_ACTIONS is not enabled');
    error.code = 'HUBSPOT_LIVE_READ_DISABLED';
    throw error;
  }
  const token = String(env.HUBSPOT_LIVE_READ_TOKEN || '').trim();
  if (!token) {
    const error = new Error('HUBSPOT_LIVE_READ_TOKEN is not set');
    error.code = 'HUBSPOT_LIVE_READ_DISABLED';
    throw error;
  }
  // HUBSPOT_ACCESS_TOKEN and HUBSPOT_TOKEN are not read here.
  const fetchImpl = options.fetch || blockedFetch;

  async function request(method, pathAndQuery) {
    const verb = String(method || '').toUpperCase();
    if (verb !== 'GET') {
      const error = new Error(`HubSpot live read refuses ${verb || 'that method'}`);
      error.code = 'HUBSPOT_LIVE_READ_METHOD';
      throw error;
    }
    const url = new URL(pathAndQuery, 'https://api.hubapi.com');
    if (url.hostname !== 'api.hubapi.com') {
      const error = new Error('HubSpot live read refuses that host');
      error.code = 'HUBSPOT_LIVE_READ_PATH';
      throw error;
    }
    if (url.href.includes(LIVE_PORTAL_ID)) {
      const error = new Error(`Refusing HubSpot portal ${LIVE_PORTAL_ID}: that is the live CRM.`);
      error.code = 'LIVE_PORTAL_REFUSED';
      throw error;
    }
    const allowed = ALLOWED.some((rule) => rule.test(url));
    if (!allowed) {
      const error = new Error(`HubSpot live read refuses ${url.pathname}`);
      error.code = 'HUBSPOT_LIVE_READ_PATH';
      throw error;
    }
    return fetchImpl(url, {
      method: 'GET',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
  }

  return {
    request,
    contactByEmail(email) {
      const id = encodeURIComponent(String(email || '').toLowerCase().trim());
      return request('GET', `/crm/v3/objects/contacts/${id}?idProperty=email&properties=email,firstname,lastname,phone`);
    },
    listDeals() {
      return request('GET', '/crm/v3/objects/deals?limit=100');
    },
    readAssociations(fromType, id, toType) {
      return request('GET', `/crm/v4/objects/${fromType}/${encodeURIComponent(id)}/associations/${toType}`);
    },
    readProperties(objectType) {
      return request('GET', `/crm/v3/properties/${objectType}`);
    },
  };
}

module.exports = {
  LIVE_PORTAL_ID,
  createHubspotLiveRead,
};
