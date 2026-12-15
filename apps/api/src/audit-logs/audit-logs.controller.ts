import { auditQuerySchema, type AuditLogDto, type AuditQuery, type Paginated } from '@hrms/shared';
import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { and, count, desc, eq, ilike, or } from 'drizzle-orm';
import { escapeLike } from '../common/db-errors.js';
import { iso, offsetOf, paginated } from '../common/pagination.js';
import { CorePolicy } from '../common/policies.js';
import { TenantDb } from '../database/database.js';
import { auditLogs, users } from '../database/schema/index.js';

@Injectable()
export class AuditLogsService {
  constructor(private readonly db: TenantDb) {}

  list(query: AuditQuery): Promise<Paginated<AuditLogDto>> {
    return this.db.run(async (tx) => {
      const term = query.q && `%${escapeLike(query.q)}%`;
      const where = and(
        query.entityType ? eq(auditLogs.entityType, query.entityType) : undefined,
        query.actorUserId ? eq(auditLogs.actorUserId, query.actorUserId) : undefined,
        term ? or(ilike(auditLogs.action, term), ilike(auditLogs.entityId, term)) : undefined,
      );

      const [{ total }] = (await tx.select({ total: count() }).from(auditLogs).where(where)) as [{ total: number }];
      const rows = await tx
        .select({ log: auditLogs, actorName: users.name })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorUserId))
        .where(where)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(query.pageSize)
        .offset(offsetOf(query));

      const items = rows.map(({ log, actorName }) => ({
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        // A platform admin's actions show no name: their account isn't the company's to see.
        actor: log.actorUserId ? { id: log.actorUserId, name: actorName ?? 'Support' } : null,
        changes: log.changes,
        createdAt: iso(log.createdAt)!,
      }));
      return paginated(items, total, query);
    });
  }
}

@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly service: AuditLogsService) {}

  @Get()
  @Can(CorePolicy, 'viewAudit')
  list(@Query({ schema: auditQuerySchema }) query: AuditQuery) {
    return this.service.list(query);
  }
}
