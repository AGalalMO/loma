// Runs a local PostgreSQL for development, with no Docker needed: `npm run db:start`.
// Data lives in .dev-db/ and survives restarts. Stop it with Ctrl+C.
//
// It creates the database and two roles, as production should have them:
// - hrms_owner owns the tables and runs migrations;
// - hrms_app is what the API connects as. It owns nothing, so row-level security applies to it.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const root = join(import.meta.dirname, '..');
const dataDir = join(root, '.dev-db');
const port = Number(process.env.DEV_DB_PORT ?? 54329);
const superPassword = 'postgres';

const server = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: superPassword,
  port,
  persistent: true,
  onLog: () => {},
});

if (!existsSync(join(dataDir, 'PG_VERSION'))) {
  console.log('Creating a new local database cluster in .dev-db/ ...');
  await server.initialise();
}
try {
  await server.start();
} catch (error) {
  // embedded-postgres rejects with no message; the usual cause is a server already running here.
  console.error(
    error?.message ??
      `PostgreSQL did not start. If one is already running on port ${port} (see .dev-db/postmaster.pid), use it; ` +
        'if that process is gone, delete .dev-db/postmaster.pid and try again.',
  );
  process.exit(1);
}

const admin = new pg.Client({ host: 'localhost', port, user: 'postgres', password: superPassword, database: 'postgres' });
await admin.connect();

const ensureRole = async (name, password) => {
  const { rowCount } = await admin.query('select 1 from pg_roles where rolname = $1', [name]);
  if (!rowCount) await admin.query(`create role ${name} login password '${password}'`);
};
await ensureRole('hrms_owner', 'hrms_owner');
await ensureRole('hrms_app', 'hrms_app');

const { rowCount: hasDb } = await admin.query("select 1 from pg_database where datname = 'hrms'");
if (!hasDb) {
  await admin.query('create database hrms owner hrms_owner');
}
await admin.end();

// The app role may use the schema; table grants are applied by the migration script.
const owner = new pg.Client({ host: 'localhost', port, user: 'hrms_owner', password: 'hrms_owner', database: 'hrms' });
await owner.connect();
await owner.query('grant usage on schema public to hrms_app');
await owner.end();

console.log(`PostgreSQL is running on localhost:${port}`);
console.log(`  app:        postgres://hrms_app:hrms_app@localhost:${port}/hrms`);
console.log(`  migrations: postgres://hrms_owner:hrms_owner@localhost:${port}/hrms`);
console.log('Press Ctrl+C to stop.');

const stop = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// Keep the process alive while the server runs.
setInterval(() => {}, 1 << 30);
