import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { and, eq, isNull } from 'drizzle-orm';
import { SystemDb } from '../database/database.js';
import { companies, users } from '../database/schema/index.js';

/** Checks a password against an account, and keeps stored hashes at the current cost. */
@Injectable()
export class CredentialsService {
  constructor(
    private readonly systemDb: SystemDb,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  /**
   * The id of the account the email and password prove, or null. A wrong workspace, unknown email,
   * wrong password, deactivated account and suspended company all answer null, in the same time,
   * so a response never reveals which emails or workspaces exist.
   */
  async verify(workspace: string | undefined, email: string, password: string): Promise<string | null> {
    const found = await this.systemDb.run(async (tx) => {
      if (workspace) {
        const [row] = await tx
          .select({ id: users.id, hash: users.passwordHash, active: users.isActive, status: companies.status })
          .from(users)
          .innerJoin(companies, eq(companies.id, users.companyId))
          .where(and(eq(companies.slug, workspace), eq(users.email, email)));
        return row && { ...row, usable: row.active && row.status === 'active' };
      }
      const [row] = await tx
        .select({ id: users.id, hash: users.passwordHash, active: users.isActive })
        .from(users)
        .where(and(isNull(users.companyId), eq(users.isPlatformAdmin, true), eq(users.email, email)));
      return row && { ...row, usable: row.active };
    });

    // With no account, verify() checks a dummy hash, so the time taken is the same.
    const valid = await this.passwordHasher.verify(password, found?.hash);
    if (!valid || !found?.hash || !found.usable) return null;

    if (this.passwordHasher.needsRehash(found.hash)) {
      await this.setPassword(found.id, password);
    }
    return found.id;
  }

  /** Whether the password is the account's current one. */
  async check(userId: string, password: string): Promise<boolean> {
    const [row] = await this.systemDb.run((tx) =>
      tx.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)),
    );
    return (await this.passwordHasher.verify(password, row?.hash)) && !!row?.hash;
  }

  hash(password: string): Promise<string> {
    return this.passwordHasher.hash(password);
  }

  async setPassword(userId: string, password: string): Promise<void> {
    const passwordHash = await this.passwordHasher.hash(password);
    await this.systemDb.run((tx) => tx.update(users).set({ passwordHash }).where(eq(users.id, userId)));
  }
}
