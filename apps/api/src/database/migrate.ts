// Applies pending migrations as the owner of the tables, then grants the API's role access to them.
// Run as a release step (`npm run db:migrate`), never from several API instances at once.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import pg from 'pg';

const ownerUrl = required('DATABASE_OWNER_URL');
const appRole = required('DATABASE_APP_ROLE');
if (!/^[a-z_][a-z0-9_]*$/.test(appRole)) {
  throw new Error(`DATABASE_APP_ROLE must be a plain role name, got "${appRole}"`);
}

const pool = new pg.Pool({ connectionString: ownerUrl, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: join(import.meta.dirname, '../../drizzle') });

  // The app role reads and writes rows; it can't change the schema, and owns nothing, so the
  // row-level security policies apply to every query it makes.
  await pool.query(`
    grant usage on schema public to ${appRole};
    grant select, insert, update, delete on all tables in schema public to ${appRole};
    grant usage, select on all sequences in schema public to ${appRole};
  `);
  console.log('Migrations applied.');
} finally {
  await pool.end();
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
