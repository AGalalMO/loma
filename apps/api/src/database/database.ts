import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema/index.js';

export type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Runs queries for the signed-in user's company. Every query in `fn` goes through one transaction
 * whose `app.company_id` is that company, so the row-level security policies hide every other
 * company's rows, and refuse writes to them, even if a query forgets a `where company_id = ...`.
 *
 * This is how module code reaches tenant data. Pass `tx` to the helpers `fn` calls.
 */
@Injectable()
export class TenantDb {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly auth: AuthenticationContext,
  ) {}

  /** The company of the signed-in user. A platform admin has none, and can't use tenant routes. */
  companyId(): string {
    const { companyId } = this.auth.requireUser();
    if (!companyId) throw new ForbiddenException('This action belongs to a company workspace');
    return companyId;
  }

  run<T>(fn: (tx: Tx, companyId: string) => Promise<T>): Promise<T> {
    return this.runFor(this.companyId(), fn);
  }

  /** For code that runs outside a request, such as a scheduled job, for a company it was given. */
  runFor<T>(companyId: string, fn: (tx: Tx, companyId: string) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
      return fn(tx, companyId);
    });
  }
}

/**
 * Runs queries across companies, with row-level security turned off for one transaction.
 * Only for code that has to work before a company is known (sign-in, loading the session's user)
 * or that belongs to the platform itself (creating companies). Never for module code.
 */
@Injectable()
export class SystemDb {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
      return fn(tx);
    });
  }
}
