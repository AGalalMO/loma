import { sql } from 'drizzle-orm';
import { integer, pgPolicy, timestamp, uuid } from 'drizzle-orm/pg-core';

export const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const id = () => uuid('id').primaryKey().defaultRandom();

/** Created/updated stamps, and the version that guards against two people overwriting each other's edits. */
export const stamps = () => ({
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at').notNull().defaultNow(),
  version: integer('version').notNull().default(1),
});

/**
 * The row-level security rule every tenant table shares. A row is visible, and may be written, only when
 * its company is the one the current transaction set (`TenantDb`), or when system code turned the check
 * off for its transaction (`SystemDb`). A transaction that set neither sees nothing.
 */
export const tenantIsolation = (table: string) => {
  const rule = sql`(company_id = nullif(current_setting('app.company_id', true), '')::uuid
    or current_setting('app.bypass_rls', true) = 'on')`;
  return pgPolicy(`${table}_tenant_isolation`, { as: 'permissive', for: 'all', using: rule, withCheck: rule });
};
