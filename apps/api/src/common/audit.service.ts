import { Injectable } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Tx } from '../database/database.js';
import { auditLogs } from '../database/schema/index.js';
import { requestInfo } from './request-context.js';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  /** What changed. Never put secrets here (passwords, tokens). */
  changes?: Record<string, unknown> | null;
  /** Defaults to the signed-in user's company; null for platform actions. */
  companyId?: string | null;
  /** Defaults to the signed-in user. */
  actorUserId?: string | null;
}

/** Records who changed what, in the same transaction as the change, so neither exists without the other. */
@Injectable()
export class AuditService {
  constructor(private readonly auth: AuthenticationContext) {}

  async record(tx: Tx, entry: AuditEntry): Promise<void> {
    const user = this.auth.user;
    await tx.insert(auditLogs).values({
      companyId: entry.companyId !== undefined ? entry.companyId : (user?.companyId ?? null),
      actorUserId: entry.actorUserId !== undefined ? entry.actorUserId : (user?.id ?? null),
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      changes: entry.changes ?? null,
      ip: requestInfo().ip,
    });
  }
}
