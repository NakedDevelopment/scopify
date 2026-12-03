// Idempotent seed of a HubSpot developer test portal.
// Creates the Scopify property group, the custom properties this code
// reads and writes, and three ZZQA architects in the catalog's test ZIP.
// Refuses portal 242039746 before any write. With no token, either reports
// that the in-process catalog is already loaded (SCOPIFY_CRM_MODE=sandbox-fake)
// or fails without opening a socket.

const {
  LIVE_PORTAL_ID,
  sandboxToken,
  sandboxPortalId,
  crmMode,
  assertPortalAllowed,
} = require('./crm-target.cjs');
const {
  GROUP,
  dealProperties,
  contactProperties,
  testArchitects,
  PRIVATE_APP_SCOPES,
} = require('./sandbox-catalog.cjs');

const API = 'https://api.hubapi.com';

class SeedError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { message: text }; }
}

function missingScope(body) {
  const text = JSON.stringify(body || {});
  const match = text.match(/required scopes?:?\s*\[?([a-z0-9._,\s-]+)\]?/i)
    || text.match(/(crm\.[a-z0-9._]+)/);
  return match ? match[1] : '';
}

async function seedSandbox({ token, portalId, fetchImpl, mode } = {}) {
  const resolvedToken = token !== undefined ? String(token || '').trim() : sandboxToken();
  const expectedPortal = portalId !== undefined ? String(portalId || '').trim() : sandboxPortalId();
  const resolvedMode = mode || crmMode();
  const fetchFn = fetchImpl || globalThis.fetch;

  if (!resolvedToken) {
    if (resolvedMode === 'sandbox-fake') {
      return {
        ok: true,
        mode: 'sandbox-fake',
        portalId: 'in-process',
        message: 'In-process catalog is already loaded (3 ZZQA architects, custom properties accepted as written). No HubSpot call was made.',
        network: false,
      };
    }
    throw new SeedError(
      'SANDBOX_TOKEN_REQUIRED: set HUBSPOT_SANDBOX_TOKEN to a private app on a HubSpot developer test portal. No request was sent.',
      'SANDBOX_TOKEN_REQUIRED',
    );
  }

  assertPortalAllowed(expectedPortal);

  async function call(method, path, body) {
    const response = await fetchFn(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${resolvedToken}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await readJson(response);
    return { status: response.status, ok: response.ok, body: payload };
  }

  let details = await call('GET', '/account-info/v3/details');
  if (details.status === 403 || details.status === 401) {
    details = await call('GET', '/integrations/v1/me');
  }
  if (!details.ok) {
    const scope = missingScope(details.body);
    throw new SeedError(
      `Could not read the portal id (${details.status}). No properties or contacts were written.`
        + (scope ? ` The token is missing: ${scope}.` : ` Grant ${PRIVATE_APP_SCOPES.join(', ')} and retry.`)
        + ` Response: ${JSON.stringify(details.body).slice(0, 400)}`,
      'PORTAL_UNCONFIRMED',
      details.status,
    );
  }

  const actualPortal = String(details.body.portalId || details.body.portal_id || '').trim();
  if (!actualPortal) {
    throw new SeedError('Account details did not include a portal id. No writes were made.', 'PORTAL_UNCONFIRMED');
  }
  assertPortalAllowed(actualPortal);
  if (expectedPortal && expectedPortal !== actualPortal) {
    throw new SeedError(
      `HUBSPOT_SANDBOX_PORTAL_ID is ${expectedPortal} but this token belongs to portal ${actualPortal}. No writes were made.`,
      'PORTAL_MISMATCH',
    );
  }

  const created = { groups: 0, properties: 0, propertiesUpdated: 0, architectsCreated: 0, architectsUpdated: 0 };

  for (const objectType of ['contacts', 'deals']) {
    const group = await call('POST', `/crm/v3/properties/${objectType}/groups`, {
      name: GROUP, label: 'Scopify', displayOrder: 0,
    });
    if (group.status === 201 || group.status === 200) created.groups += 1;
    else if (group.status !== 409) {
      throw new SeedError(
        `Could not create the ${objectType} property group (${group.status}): ${JSON.stringify(group.body).slice(0, 400)}`,
        'GROUP_FAILED',
        group.status,
      );
    }
  }

  const properties = [
    ...contactProperties.map(property => ({ objectType: 'contacts', property })),
    ...dealProperties.map(property => ({ objectType: 'deals', property })),
  ];

  for (const { objectType, property } of properties) {
    const existing = await call('GET', `/crm/v3/properties/${objectType}/${encodeURIComponent(property.name)}`);
    if (existing.status === 404) {
      const made = await call('POST', `/crm/v3/properties/${objectType}`, property);
      if (!made.ok) {
        throw new SeedError(
          `Could not create ${objectType}.${property.name} (${made.status}): ${JSON.stringify(made.body).slice(0, 400)}`,
          'PROPERTY_FAILED',
          made.status,
        );
      }
      created.properties += 1;
      continue;
    }
    if (!existing.ok) {
      throw new SeedError(
        `Could not read ${objectType}.${property.name} (${existing.status}): ${JSON.stringify(existing.body).slice(0, 400)}`,
        'PROPERTY_FAILED',
        existing.status,
      );
    }
    if (property.type === 'enumeration') {
      const updated = await call('PATCH', `/crm/v3/properties/${objectType}/${encodeURIComponent(property.name)}`, {
        options: property.options,
      });
      if (!updated.ok) {
        throw new SeedError(
          `Could not refresh options on ${objectType}.${property.name} (${updated.status}): ${JSON.stringify(updated.body).slice(0, 400)}`,
          'PROPERTY_FAILED',
          updated.status,
        );
      }
      created.propertiesUpdated += 1;
    }
  }

  for (const architect of testArchitects) {
    const email = architect.properties.email;
    const found = await call('POST', '/crm/v3/objects/contacts/search', {
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
      properties: ['email'],
      limit: 1,
    });
    if (!found.ok) {
      throw new SeedError(
        `Could not search for ${email} (${found.status}): ${JSON.stringify(found.body).slice(0, 400)}`,
        'CONTACT_FAILED',
        found.status,
      );
    }
    const existingId = found.body.results && found.body.results[0] && found.body.results[0].id;
    if (existingId) {
      const updated = await call('PATCH', `/crm/v3/objects/contacts/${existingId}`, {
        properties: architect.properties,
      });
      if (!updated.ok) {
        throw new SeedError(
          `Could not update ${email} (${updated.status}): ${JSON.stringify(updated.body).slice(0, 400)}`,
          'CONTACT_FAILED',
          updated.status,
        );
      }
      created.architectsUpdated += 1;
    } else {
      const made = await call('POST', '/crm/v3/objects/contacts', { properties: architect.properties });
      if (!made.ok) {
        throw new SeedError(
          `Could not create ${email} (${made.status}): ${JSON.stringify(made.body).slice(0, 400)}`,
          'CONTACT_FAILED',
          made.status,
        );
      }
      created.architectsCreated += 1;
    }
  }

  return {
    ok: true,
    mode: 'sandbox',
    portalId: actualPortal,
    network: true,
    ...created,
    message: `Sandbox portal ${actualPortal}: ${created.properties} properties created, ${created.propertiesUpdated} enumerations refreshed, ${created.architectsCreated} architects created, ${created.architectsUpdated} architects updated.`,
  };
}

module.exports = { seedSandbox, SeedError, PRIVATE_APP_SCOPES };
