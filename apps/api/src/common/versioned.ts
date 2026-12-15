import { ConflictException, NotFoundException } from '@nestjs/common';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Tx } from '../database/database.js';

type VersionedTable = PgTable & { id: PgColumn; version: PgColumn; updatedAt: PgColumn };

/**
 * Updates one row only if nobody changed it since the client read it.
 *
 * The client sends back the `version` it loaded. When another user saved in between, the row's version
 * has moved on, nothing is written, and the caller gets a 409 that the web app turns into
 * "this record was changed by someone else, reload it". Every save bumps the version.
 */
export async function updateVersioned<T extends VersionedTable>(
  tx: Tx,
  table: T,
  id: string,
  expectedVersion: number,
  values: Partial<T['$inferInsert']>,
  extraWhere?: SQL,
): Promise<T['$inferSelect']> {
  const where = and(eq(table.id, id), eq(table.version, expectedVersion), extraWhere);
  // Drizzle can't resolve `returning()` for a generic table, so the row type is stated.
  const updated = (await tx
    .update(table)
    .set({ ...values, version: sql`${table.version} + 1`, updatedAt: new Date() } as never)
    .where(where)
    .returning()) as unknown as T['$inferSelect'][];

  if (updated.length === 1) return updated[0]!;

  const exists = await tx
    .select({ id: table.id })
    .from(table as PgTable)
    .where(and(eq(table.id, id), extraWhere));
  if (exists.length === 0) throw new NotFoundException();
  throw new ConflictException({
    message: 'This record was changed by someone else. Reload it and try again.',
    errorCode: 'version_conflict',
  });
}
