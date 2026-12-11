const test = require('node:test');
const assert = require('node:assert/strict');
const { withThrowawayDatabase } = require('./test-postgres.cjs');

test('generated migration applies to a fresh local Postgres', async () => {
  await withThrowawayDatabase(async ({ client }) => {
    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    );
    assert.deepEqual(tables.rows.map((row) => row.table_name), [
      'audit_log',
      'crm_mirror_contacts',
      'crm_mirror_deals',
      'job_runs',
      'link_audit',
      'webhook_events',
    ]);
    const indexes = await client.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`,
    );
    const names = indexes.rows.map((row) => row.indexname);
    assert.ok(names.includes('crm_mirror_contacts_portal_hubspot_uq'));
    assert.ok(names.includes('crm_mirror_deals_portal_hubspot_uq'));
    assert.ok(names.includes('webhook_events_event_id_uq'));
    assert.ok(names.includes('job_runs_name_window_key_uq'));
    await client.query(
      `INSERT INTO crm_mirror_contacts (hubspot_id, portal_id, properties, synced_at)
       VALUES ('zzqa-homeowner', 'sandbox-fake', '{"email":"zzqa+homeowner@example.com"}'::jsonb, NOW())`,
    );
    await assert.rejects(
      () => client.query(
        `INSERT INTO crm_mirror_contacts (hubspot_id, portal_id, properties, synced_at)
         VALUES ('zzqa-homeowner', 'sandbox-fake', '{}'::jsonb, NOW())`,
      ),
      /duplicate key/,
    );
  });
});
