import {
  countLeaveDays,
  type HolidayDto,
  type HolidayInput,
  type LeaveBalanceDto,
  type LeaveDecisionInput,
  type LeaveQuery,
  type LeaveRequestDto,
  type LeaveRequestInput,
  type LeaveTypeDto,
  type AttachmentDto,
  type LeaveTypeInput,
  type MyLeaveDto,
  type Paginated,
  type UpdateLeaveTypeInput,
} from '@hrms/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, between, count, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../common/audit.service.js';
import { documentType, FileStorage, type UploadedFileData } from '../common/file-storage.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { hasPermission } from '../common/policies.js';
import { iso, offsetOf, paginated } from '../common/pagination.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  companies,
  employees,
  leaveAttachments,
  leaveRequests,
  leaveTypes,
  publicHolidays,
  users,
} from '../database/schema/index.js';
import { canSeeAllLeave } from './leave.policy.js';

const CONSTRAINTS = {
  leave_types_company_name_key: 'A leave type with this name already exists',
  public_holidays_company_date_key: 'There is already a holiday on this date',
  leave_requests_type_fk: 'The leave type does not exist',
};

/** Requests that hold days: approved ones, and pending ones until they are decided. */
const HOLDING: ('pending' | 'approved')[] = ['pending', 'approved'];

const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class LeaveService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
  ) {}

  // Leave types

  listTypes(): Promise<LeaveTypeDto[]> {
    return this.db.run(async (tx) => (await tx.select().from(leaveTypes).orderBy(asc(leaveTypes.name))).map(typeDto));
  }

  createType(input: LeaveTypeInput): Promise<LeaveTypeDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(leaveTypes).values({ ...input, companyId }).returning();
        await this.audit.record(tx, { action: 'leave_type.created', entityType: 'leave_type', entityId: row!.id, changes: input });
        return typeDto(row!);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateType(id: string, input: UpdateLeaveTypeInput): Promise<LeaveTypeDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      try {
        const row = await updateVersioned(tx, leaveTypes, id, version, values);
        await this.audit.record(tx, { action: 'leave_type.updated', entityType: 'leave_type', entityId: id, changes: input });
        return typeDto(row);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  // Public holidays

  listHolidays(year: number): Promise<HolidayDto[]> {
    return this.db.run(async (tx) => {
      const rows = await tx
        .select()
        .from(publicHolidays)
        .where(between(publicHolidays.date, `${year}-01-01`, `${year}-12-31`))
        .orderBy(asc(publicHolidays.date));
      return rows.map(({ id, date, name }) => ({ id, date, name }));
    });
  }

  createHoliday(input: HolidayInput): Promise<HolidayDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(publicHolidays).values({ ...input, companyId }).returning();
        await this.audit.record(tx, { action: 'holiday.created', entityType: 'holiday', entityId: row!.id, changes: input });
        return { id: row!.id, date: row!.date, name: row!.name };
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  removeHoliday(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const deleted = await tx.delete(publicHolidays).where(eq(publicHolidays.id, id)).returning({ id: publicHolidays.id });
      if (deleted.length === 0) throw new NotFoundException();
      await this.audit.record(tx, { action: 'holiday.deleted', entityType: 'holiday', entityId: id });
    });
  }

  // The signed-in employee

  me(user: AuthUser): Promise<MyLeaveDto> {
    const year = new Date().getUTCFullYear();
    return this.db.run(async (tx, companyId) => {
      const weekendDays = await weekendOf(tx, companyId);
      const employee = await employeeOf(tx, user.id);
      if (!employee) return { employee: null, year, balances: [], requests: [], weekendDays };

      const requests = await selectRequests(tx)
        .where(eq(leaveRequests.employeeId, employee.id))
        .orderBy(desc(leaveRequests.startDate))
        .limit(50);
      return {
        employee: { id: employee.id, name: employee.name },
        year,
        balances: await balancesOf(tx, employee.id, year),
        requests: await withAttachments(tx, requests),
        weekendDays,
      };
    });
  }

  request(user: AuthUser, input: LeaveRequestInput): Promise<LeaveRequestDto> {
    return this.db.run(async (tx, companyId) => {
      const employee = await employeeOf(tx, user.id);
      if (!employee) {
        throw new ConflictException({
          message: 'Your account is not linked to an employee file',
          errorCode: 'no_employee',
        });
      }
      if (input.startDate.slice(0, 4) !== input.endDate.slice(0, 4)) {
        throw new BadRequestException({
          message: 'Split a request that crosses into the next year into two',
          errorCode: 'cross_year',
        });
      }

      const [type] = await tx.select().from(leaveTypes).where(eq(leaveTypes.id, input.leaveTypeId));
      if (!type || !type.isActive) throw new BadRequestException('The leave type does not exist');

      const days = await workingDays(tx, companyId, input.startDate, input.endDate);
      if (days === 0) {
        throw new BadRequestException({
          message: 'These dates have no working days',
          errorCode: 'no_working_days',
        });
      }

      const [overlap] = await tx
        .select({ id: leaveRequests.id })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.employeeId, employee.id),
            inArray(leaveRequests.status, HOLDING),
            lte(leaveRequests.startDate, input.endDate),
            gte(leaveRequests.endDate, input.startDate),
          ),
        )
        .limit(1);
      if (overlap) {
        throw new ConflictException({ message: 'You already have leave on some of these days', errorCode: 'overlap' });
      }

      const year = Number(input.startDate.slice(0, 4));
      const balance = (await balancesOf(tx, employee.id, year)).find((b) => b.leaveType.id === type.id);
      if (balance && days > balance.remaining) {
        throw new ConflictException({
          message: `Not enough balance: ${balance.remaining} day(s) left`,
          errorCode: 'insufficient_balance',
        });
      }

      try {
        const [row] = await tx
          .insert(leaveRequests)
          .values({ companyId, employeeId: employee.id, ...input, days })
          .returning({ id: leaveRequests.id });
        await this.audit.record(tx, {
          action: 'leave_request.created',
          entityType: 'leave_request',
          entityId: row!.id,
          changes: { ...input, days },
        });
        return findRequest(tx, row!.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  /** The employee withdraws a request: any pending one, or approved leave that hasn't started. */
  cancel(user: AuthUser, id: string): Promise<LeaveRequestDto> {
    return this.db.run(async (tx) => {
      const employee = await employeeOf(tx, user.id);
      const [row] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, id));
      if (!row || !employee || row.employeeId !== employee.id) throw new NotFoundException();
      const cancellable = row.status === 'pending' || (row.status === 'approved' && row.startDate > today());
      if (!cancellable) {
        throw new ConflictException({ message: 'This request can no longer be cancelled', errorCode: 'not_cancellable' });
      }
      await updateVersioned(tx, leaveRequests, id, row.version, { status: 'cancelled' });
      await this.audit.record(tx, { action: 'leave_request.cancelled', entityType: 'leave_request', entityId: id });
      return findRequest(tx, id);
    });
  }

  // Managers and HR

  list(user: AuthUser, query: LeaveQuery): Promise<Paginated<LeaveRequestDto>> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.scope === 'all') {
        if (!canSeeAllLeave(user)) throw new ForbiddenException();
      } else {
        const me = await employeeOf(tx, user.id);
        if (!me) return paginated([], 0, query);
        filters.push(eq(employees.managerId, me.id));
      }
      if (query.status) filters.push(eq(leaveRequests.status, query.status));
      const where = and(...filters);

      const [{ total }] = (await tx
        .select({ total: count() })
        .from(leaveRequests)
        .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
        .where(where)) as [{ total: number }];
      const rows = await selectRequests(tx)
        .where(where)
        .orderBy(desc(leaveRequests.createdAt))
        .limit(query.pageSize)
        .offset(offsetOf(query));
      return paginated(await withAttachments(tx, rows), total, query);
    });
  }

  // Supporting documents

  /** The employee attaches a document while the request is pending. */
  addAttachment(user: AuthUser, requestId: string, file: UploadedFileData | undefined): Promise<AttachmentDto> {
    const contentType = documentType(file);
    return this.db.run(async (tx, companyId) => {
      const access = await accessTo(tx, user, requestId);
      if (!access.isOwner) throw new NotFoundException();
      if (access.status !== 'pending') {
        throw new ConflictException({ message: 'Documents can only be added while pending', errorCode: 'not_pending' });
      }
      const [{ total }] = (await tx
        .select({ total: count() })
        .from(leaveAttachments)
        .where(eq(leaveAttachments.leaveRequestId, requestId))) as [{ total: number }];
      if (total >= 5) throw new ConflictException({ message: 'At most 5 documents', errorCode: 'too_many_files' });

      const storageKey = await this.storage.put(companyId, file!.buffer);
      const [row] = await tx
        .insert(leaveAttachments)
        .values({
          companyId,
          leaveRequestId: requestId,
          fileName: file!.originalname.slice(0, 200),
          contentType,
          size: file!.size,
          storageKey,
          uploadedByUserId: user.id,
        })
        .returning();
      await this.audit.record(tx, {
        action: 'leave_request.attachment_added',
        entityType: 'leave_request',
        entityId: requestId,
        changes: { fileName: row!.fileName },
      });
      return attachmentDto(row!);
    });
  }

  /** The employee, their manager and HR may open a request's documents. */
  getAttachment(user: AuthUser, requestId: string, attachmentId: string) {
    return this.db.run(async (tx) => {
      const access = await accessTo(tx, user, requestId);
      if (!access.isOwner && !access.isManager && !canSeeAllLeave(user)) throw new NotFoundException();
      const [row] = await tx
        .select()
        .from(leaveAttachments)
        .where(and(eq(leaveAttachments.id, attachmentId), eq(leaveAttachments.leaveRequestId, requestId)));
      if (!row) throw new NotFoundException();
      return { fileName: row.fileName, contentType: row.contentType, data: await this.storage.get(row.storageKey) };
    });
  }

  removeAttachment(user: AuthUser, requestId: string, attachmentId: string): Promise<void> {
    return this.db.run(async (tx) => {
      const access = await accessTo(tx, user, requestId);
      if (!access.isOwner) throw new NotFoundException();
      if (access.status !== 'pending') {
        throw new ConflictException({ message: 'Documents can only be removed while pending', errorCode: 'not_pending' });
      }
      const [row] = await tx
        .delete(leaveAttachments)
        .where(and(eq(leaveAttachments.id, attachmentId), eq(leaveAttachments.leaveRequestId, requestId)))
        .returning();
      if (!row) throw new NotFoundException();
      await this.audit.record(tx, {
        action: 'leave_request.attachment_removed',
        entityType: 'leave_request',
        entityId: requestId,
        changes: { fileName: row.fileName },
      });
      await this.storage.remove(row.storageKey);
    });
  }

  /** The employee's manager decides, or anyone holding the approve permission; never on one's own request. */
  decide(user: AuthUser, id: string, input: LeaveDecisionInput): Promise<LeaveRequestDto> {
    return this.db.run(async (tx) => {
      const [row] = await tx
        .select({
          request: leaveRequests,
          managerId: employees.managerId,
          userId: employees.userId,
          requiresDocument: leaveTypes.requiresDocument,
        })
        .from(leaveRequests)
        .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
        .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
        .where(eq(leaveRequests.id, id));
      if (!row) throw new NotFoundException();

      const me = await employeeOf(tx, user.id);
      const isManager = !!me && row.managerId === me.id;
      const isHr = hasPermission(user, 'leave.requests.approve');
      if (row.userId === user.id || (!isManager && !isHr)) throw new ForbiddenException();
      if (row.request.status !== 'pending') {
        throw new ConflictException({ message: 'This request was already decided', errorCode: 'already_decided' });
      }
      if (input.decision === 'approved' && row.requiresDocument) {
        const [attached] = await tx
          .select({ total: count() })
          .from(leaveAttachments)
          .where(eq(leaveAttachments.leaveRequestId, id));
        if (!attached?.total) {
          throw new ConflictException({
            message: 'This leave type needs a supporting document before it can be approved',
            errorCode: 'document_missing',
          });
        }
      }

      await updateVersioned(
        tx,
        leaveRequests,
        id,
        input.version,
        { status: input.decision, decisionNote: input.note ?? null, decidedByUserId: user.id, decidedAt: new Date() },
        eq(leaveRequests.status, 'pending'),
      );
      await this.audit.record(tx, {
        action: `leave_request.${input.decision}`,
        entityType: 'leave_request',
        entityId: id,
        changes: { note: input.note },
      });
      return findRequest(tx, id);
    });
  }
}

const deciders = alias(users, 'deciders');

const selectRequests = (tx: Tx) =>
  tx
    .select({
      request: leaveRequests,
      employee: { id: employees.id, firstName: employees.firstName, lastName: employees.lastName },
      leaveType: { id: leaveTypes.id, name: leaveTypes.name, requiresDocument: leaveTypes.requiresDocument },
      decidedBy: { id: deciders.id, name: deciders.name },
    })
    .from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .leftJoin(deciders, eq(deciders.id, leaveRequests.decidedByUserId))
    .$dynamic();

type RequestRow = Awaited<ReturnType<typeof selectRequests>>[number];

async function findRequest(tx: Tx, id: string): Promise<LeaveRequestDto> {
  const rows = await selectRequests(tx).where(eq(leaveRequests.id, id));
  if (rows.length === 0) throw new NotFoundException();
  return (await withAttachments(tx, rows))[0]!;
}

async function withAttachments(tx: Tx, rows: RequestRow[]): Promise<LeaveRequestDto[]> {
  const ids = rows.map((row) => row.request.id);
  const files = ids.length
    ? await tx
        .select()
        .from(leaveAttachments)
        .where(inArray(leaveAttachments.leaveRequestId, ids))
        .orderBy(asc(leaveAttachments.createdAt))
    : [];
  return rows.map((row) =>
    requestDto(
      row,
      files.filter((file) => file.leaveRequestId === row.request.id).map(attachmentDto),
    ),
  );
}

const attachmentDto = (row: typeof leaveAttachments.$inferSelect): AttachmentDto => ({
  id: row.id,
  fileName: row.fileName,
  contentType: row.contentType,
  size: row.size,
  createdAt: iso(row.createdAt)!,
});

/** Who the signed-in user is to a request: its employee, that employee's manager, or neither. */
async function accessTo(tx: Tx, user: AuthUser, requestId: string) {
  const [row] = await tx
    .select({ status: leaveRequests.status, userId: employees.userId, managerId: employees.managerId })
    .from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .where(eq(leaveRequests.id, requestId));
  if (!row) throw new NotFoundException();
  const me = await employeeOf(tx, user.id);
  return {
    status: row.status,
    isOwner: row.userId === user.id,
    isManager: !!me && row.managerId === me.id,
  };
}

const requestDto = (
  { request: r, employee, leaveType, decidedBy }: RequestRow,
  attachments: AttachmentDto[],
): LeaveRequestDto => ({
  id: r.id,
  employee: { id: employee.id, name: `${employee.firstName} ${employee.lastName}` },
  leaveType,
  attachments,
  startDate: r.startDate,
  endDate: r.endDate,
  days: r.days,
  reason: r.reason,
  status: r.status,
  decidedBy,
  decidedAt: iso(r.decidedAt),
  decisionNote: r.decisionNote,
  createdAt: iso(r.createdAt)!,
  version: r.version,
});

const typeDto = (row: typeof leaveTypes.$inferSelect): LeaveTypeDto => ({
  id: row.id,
  name: row.name,
  daysPerYear: row.daysPerYear,
  paid: row.paid,
  requiresDocument: row.requiresDocument,
  isActive: row.isActive,
  version: row.version,
});

async function employeeOf(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
    .from(employees)
    .where(eq(employees.userId, userId));
  return row && { id: row.id, name: `${row.firstName} ${row.lastName}` };
}

async function weekendOf(tx: Tx, companyId: string) {
  const [row] = await tx.select({ weekendDays: companies.weekendDays }).from(companies).where(eq(companies.id, companyId));
  return row?.weekendDays ?? [5, 6];
}

async function workingDays(tx: Tx, companyId: string, startDate: string, endDate: string) {
  const holidays = await tx
    .select({ date: publicHolidays.date })
    .from(publicHolidays)
    .where(between(publicHolidays.date, startDate, endDate));
  return countLeaveDays(
    startDate,
    endDate,
    await weekendOf(tx, companyId),
    holidays.map((h) => h.date),
  );
}

/** Each active type's days for the year: granted, taken, held by pending requests, and what's left. */
async function balancesOf(tx: Tx, employeeId: string, year: number): Promise<LeaveBalanceDto[]> {
  const types = await tx.select().from(leaveTypes).where(eq(leaveTypes.isActive, true)).orderBy(asc(leaveTypes.name));
  const used = await tx
    .select({
      leaveTypeId: leaveRequests.leaveTypeId,
      status: leaveRequests.status,
      days: sql<number>`sum(${leaveRequests.days})`.mapWith(Number),
    })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.employeeId, employeeId),
        inArray(leaveRequests.status, HOLDING),
        between(leaveRequests.startDate, `${year}-01-01`, `${year}-12-31`),
      ),
    )
    .groupBy(leaveRequests.leaveTypeId, leaveRequests.status);

  return types.map((type) => {
    const sum = (status: string) =>
      used.find((u) => u.leaveTypeId === type.id && u.status === status)?.days ?? 0;
    const taken = sum('approved');
    const pending = sum('pending');
    return {
      leaveType: { id: type.id, name: type.name, paid: type.paid },
      year,
      entitled: type.daysPerYear,
      taken,
      pending,
      remaining: type.daysPerYear - taken - pending,
    };
  });
}
