const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const ADMIN = {
  host: '127.0.0.1',
  port: 5432,
  user: 'scopify',
  password: 'scopify',
  database: 'postgres',
};

function adminClient() {
  return new Client(ADMIN);
}

async function applyMigrations(client) {
  const file = path.join(__dirname, '../db/migrations/0000_scopify_mirror.sql');
  const sql = fs.readFileSync(file, 'utf8');
  const statements = sql.split('--> statement-breakpoint').map((part) => part.trim()).filter(Boolean);
  for (const statement of statements) await client.query(statement);
}

async function withThrowawayDatabase(fn) {
  const admin = adminClient();
  await admin.connect();
  const name = `scopify_pkg2_${process.pid}_${Date.now()}`;
  await admin.query(`CREATE DATABASE ${name}`);
  const client = new Client({ ...ADMIN, database: name });
  await client.connect();
  const databaseUrl = `postgres://${ADMIN.user}:${ADMIN.password}@${ADMIN.host}:${ADMIN.port}/${name}`;
  try {
    await applyMigrations(client);
    return await fn({ client, databaseUrl, name });
  } finally {
    await client.end().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS ${name}`).catch(() => {});
    await admin.end().catch(() => {});
  }
}

module.exports = { applyMigrations, withThrowawayDatabase };
