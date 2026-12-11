const test = require('node:test');
const assert = require('node:assert/strict');

const { withThrowawayDatabase } = require('./test-postgres.cjs');
const { closeMirror } = require('./db-mirror.cjs');
const { resetSandboxStore } = require('./sandbox-store.cjs');

const saved = {
  mirror: process.env.SCOPIFY_DB_MIRROR,
  database: process.env.DATABASE_URL,
  mode: process.env.SCOPIFY_CRM_MODE,
  token: process.env.HUBSPOT_SANDBOX_TOKEN,
  portal: process.env.HUBSPOT_SANDBOX_PORTAL_ID,
  external: process.env.SCOPIFY_EXTERNAL_ACTIONS,
  cron: process.env.DISABLE_CRON,
  stripe: process.env.STRIPE_MODE,
};

function restoreEnv() {
  for (const [key, value] of [
    ['SCOPIFY_DB_MIRROR', saved.mirror],
    ['DATABASE_URL', saved.database],
    ['SCOPIFY_CRM_MODE', saved.mode],
    ['HUBSPOT_SANDBOX_TOKEN', saved.token],
    ['HUBSPOT_SANDBOX_PORTAL_ID', saved.portal],
    ['SCOPIFY_EXTERNAL_ACTIONS', saved.external],
    ['DISABLE_CRON', saved.cron],
    ['STRIPE_MODE', saved.stripe],
  ]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

async function count(client, table, where, params) {
  const result = await client.query(`SELECT count(*)::int AS n FROM ${table} ${where}`, params);
  return result.rows[0].n;
}

test('ZZQA generate, send, and accept mirror one contact and one deal, and a replay does not duplicate them', async () => {
  await withThrowawayDatabase(async ({ client, databaseUrl }) => {
    process.env.SCOPIFY_DB_MIRROR = 'on';
    process.env.DATABASE_URL = databaseUrl;
    process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
    process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
    process.env.DISABLE_CRON = '1';
    process.env.STRIPE_MODE = 'test';
    delete process.env.HUBSPOT_SANDBOX_TOKEN;
    delete process.env.HUBSPOT_SANDBOX_PORTAL_ID;
    resetSandboxStore();
    await closeMirror();

    const data = require('./sites/backend/netlify/functions/scopify-data-additions.js');
    const kitchen = data.activities.COOKING.rooms.find((room) => room.id === 'kitchen');
    const { handler: generate } = require('./sites/backend/netlify/functions/generate-report.js');
    const { handler: send } = require('./sites/backend/netlify/functions/send-qpo.js');
    const { handler: accept } = require('./sites/backend/netlify/functions/sandbox-accept-qpo.js');

    async function flow() {
      const generated = await generate({
        httpMethod: 'POST',
        headers: { origin: 'http://127.0.0.1' },
        body: JSON.stringify({
          schemaVersion: 2,
          email: 'zzqa+homeowner@example.com',
          formData: {
            schemaVersion: 2,
            fullName: 'ZZQA TestHomeowner',
            email: 'zzqa+homeowner@example.com',
            cellPhone: '+1 (201) 555-0199',
            zipCode: '07042',
            goalTags: ['open-concept-living', 'working-kitchen'],
            spaces: [{
              activity: 'COOKING',
              roomId: 'kitchen',
              mode: 'renovation',
              floor: '1st',
              finish: 'Good',
              intensity: 'Good Update / Reconfigure',
              selections: kitchen.starterBasket,
            }],
            upgrades: [],
          },
        }),
      });
      const generatedBody = JSON.parse(generated.body);
      assert.equal(generated.statusCode, 200, generated.body);
      const sent = await send({
        httpMethod: 'POST',
        headers: { origin: 'http://127.0.0.1' },
        body: JSON.stringify({
          dealId: generatedBody.dealId,
          address: '1 ZZQA Test Lane',
          city: 'Montclair',
          architects: [{ id: '8800000000001', rank: 1 }],
          propertyInfo: { numStories: '2', foundationType: 'fullBasement' },
        }),
      });
      assert.equal(sent.statusCode, 200, sent.body);
      const accepted = await accept({
        httpMethod: 'POST',
        headers: {},
        body: JSON.stringify({ sourceDealId: generatedBody.dealId }),
      });
      assert.equal(accepted.statusCode, 200, accepted.body);
      return generatedBody.dealId;
    }

    try {
      const dealId = await flow();
      const contacts = await count(
        client,
        'crm_mirror_contacts',
        `WHERE portal_id = $1 AND lower(properties->>'email') = $2`,
        ['sandbox-fake', 'zzqa+homeowner@example.com'],
      );
      const deals = await count(
        client,
        'crm_mirror_deals',
        `WHERE portal_id = $1 AND hubspot_id = $2`,
        ['sandbox-fake', dealId],
      );
      const contactTotal = await count(client, 'crm_mirror_contacts', '', []);
      const dealTotal = await count(client, 'crm_mirror_deals', '', []);
      assert.equal(contacts, 1);
      assert.equal(deals, 1);
      assert.ok(contactTotal >= 1);
      assert.ok(dealTotal >= 1);

      const locked = await generate({
        httpMethod: 'POST',
        headers: { origin: 'http://127.0.0.1' },
        body: JSON.stringify({
          schemaVersion: 2,
          email: 'zzqa+homeowner@example.com',
          formData: {
            schemaVersion: 2,
            fullName: 'ZZQA TestHomeowner',
            email: 'zzqa+homeowner@example.com',
            cellPhone: '+1 (201) 555-0199',
            zipCode: '07042',
            goalTags: ['open-concept-living', 'working-kitchen'],
            spaces: [{
              activity: 'COOKING',
              roomId: 'kitchen',
              mode: 'renovation',
              floor: '1st',
              finish: 'Good',
              intensity: 'Good Update / Reconfigure',
              selections: kitchen.starterBasket,
            }],
            upgrades: [],
          },
        }),
      });
      assert.equal(locked.statusCode, 409, locked.body);
      assert.match(locked.body, /QPO_LOCKED/);
      const acceptedAgain = await accept({
        httpMethod: 'POST',
        headers: {},
        body: JSON.stringify({ sourceDealId: dealId }),
      });
      assert.equal(acceptedAgain.statusCode, 200, acceptedAgain.body);
      assert.equal(await count(
        client,
        'crm_mirror_contacts',
        `WHERE portal_id = $1 AND lower(properties->>'email') = $2`,
        ['sandbox-fake', 'zzqa+homeowner@example.com'],
      ), 1);
      assert.equal(await count(
        client,
        'crm_mirror_deals',
        `WHERE portal_id = $1 AND hubspot_id = $2`,
        ['sandbox-fake', dealId],
      ), 1);
      assert.equal(await count(client, 'crm_mirror_contacts', '', []), contactTotal);
      assert.equal(await count(client, 'crm_mirror_deals', '', []), dealTotal);

      const dupes = await client.query(
        `SELECT hubspot_id FROM crm_mirror_deals GROUP BY portal_id, hubspot_id HAVING count(*) > 1`,
      );
      assert.equal(dupes.rowCount, 0);
    } finally {
      await closeMirror();
      restoreEnv();
    }
  });
});
