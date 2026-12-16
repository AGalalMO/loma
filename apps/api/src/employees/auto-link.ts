import { and, eq, isNull, notExists, sql } from 'drizzle-orm';
import type { Tx } from '../database/database.js';
import { employees, users } from '../database/schema/index.js';

/**
 * A login and an employee file are linked automatically when they share an email (the login's email,
 * the file's work email), and only when the match is unambiguous: exactly one unlinked candidate.
 * Anything else stays for HR to link by hand in the employee drawer.
 */

/** After a login is created: link it to the one unlinked employee file with that work email. */
export async function linkUserByEmail(tx: Tx, userId: string, email: string): Promise<string | null> {
  const matches = await tx
    .select({ id: employees.id })
    .from(employees)
    .where(and(sql`lower(${employees.workEmail}) = ${email.toLowerCase()}`, isNull(employees.userId)))
    .limit(2);
  if (matches.length !== 1) return null;
  await tx.update(employees).set({ userId }).where(eq(employees.id, matches[0]!.id));
  return matches[0]!.id;
}

/** After an employee file gets a work email: link it to the one login with that email that has no file. */
export async function linkEmployeeByEmail(tx: Tx, employeeId: string, workEmail: string): Promise<string | null> {
  const matches = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        sql`lower(${users.email}) = ${workEmail.toLowerCase()}`,
        eq(users.isPlatformAdmin, false),
        notExists(tx.select({ id: employees.id }).from(employees).where(eq(employees.userId, users.id))),
      ),
    )
    .limit(2);
  if (matches.length !== 1) return null;
  await tx.update(employees).set({ userId: matches[0]!.id }).where(eq(employees.id, employeeId));
  return matches[0]!.id;
}
