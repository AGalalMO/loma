import {
  employeeRequestSchema,
  idParam,
  loanSchedule,
  requestDecisionSchema,
  requestQuerySchema,
  type EmployeeRequestDto,
  type EmployeeRequestInput,
  type LetterDto,
  type RequestDecisionInput,
  type RequestQuery,
} from '@hrms/shared';
import {
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { companyOf, requireEmployee } from '../attendance/attendance.service.js';
import { localDate } from '../attendance/zoned-time.js';
import { AuditService } from '../common/audit.service.js';
import { documentType, FileStorage, MAX_UPLOAD_BYTES, type UploadedFileData } from '../common/file-storage.js';
import { iso } from '../common/pagination.js';
import { CorePolicy, hasPermission, SelfPolicy } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  companies,
  departments,
  employeePayItems,
  employeeRequests,
  employees,
  employeeSalaries,
  expenseLines,
  jobTitles,
  payComponents,
  payrollSettings,
  requestAttachments,
  users,
} from '../database/schema/index.js';

const isHr = (user: AuthUser) => hasPermission(user, 'core.requests.manage');
const deciders = alias(users, 'deciders');

@Injectable()
export class RequestsService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
  ) {}

  mine(user: AuthUser): Promise<EmployeeRequestDto[]> {
    return this.db.run(async (tx) => {
      const me = await requireEmployee(tx, user.id);
      return loadRequests(tx, eq(employeeRequests.employeeId, me.id));
    });
  }

  list(query: RequestQuery): Promise<EmployeeRequestDto[]> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.type) filters.push(eq(employeeRequests.type, query.type));
      if (query.status) filters.push(eq(employeeRequests.status, query.status));
      return loadRequests(tx, and(...filters));
    });
  }

  create(user: AuthUser, input: EmployeeRequestInput): Promise<EmployeeRequestDto> {
    return this.db.run(async (tx, companyId) => {
      const me = await requireEmployee(tx, user.id);
      const values =
        input.type === 'letter'
          ? { letterType: input.letterType, addressedTo: input.addressedTo, includeSalary: input.includeSalary }
          : input.type === 'loan'
            ? { amount: input.amount, installments: input.installments, startMonth: input.startMonth }
            : { amount: Math.round(input.lines.reduce((total, line) => total + line.amount, 0) * 100) / 100 };
      const [row] = await tx
        .insert(employeeRequests)
        .values({ ...values, companyId, employeeId: me.id, type: input.type, note: input.note })
        .returning({ id: employeeRequests.id });
      if (input.type === 'expense') {
        await tx
          .insert(expenseLines)
          .values(input.lines.map((line, position) => ({ ...line, position, companyId, requestId: row!.id })));
      }
      await this.audit.record(tx, { action: `request.created`, entityType: 'employee_request', entityId: row!.id, changes: input });
      return findRequest(tx, row!.id);
    });
  }

  cancel(user: AuthUser, id: string): Promise<EmployeeRequestDto> {
    return this.db.run(async (tx) => {
      const request = await ownRequest(tx, user, id);
      if (request.status !== 'pending') {
        throw new ConflictException({ message: 'Only a pending request can be cancelled', errorCode: 'not_pending' });
      }
      await updateVersioned(tx, employeeRequests, id, request.version, { status: 'cancelled' });
      await this.audit.record(tx, { action: 'request.cancelled', entityType: 'employee_request', entityId: id, changes: {} });
      return findRequest(tx, id);
    });
  }

  decide(user: AuthUser, id: string, input: RequestDecisionInput): Promise<EmployeeRequestDto> {
    return this.db.run(async (tx) => {
      const [request] = await tx
        .select({ status: employeeRequests.status, version: employeeRequests.version, employeeUserId: employees.userId })
        .from(employeeRequests)
        .innerJoin(employees, eq(employees.id, employeeRequests.employeeId))
        .where(eq(employeeRequests.id, id));
      if (!request) throw new NotFoundException();
      if (request.employeeUserId === user.id) {
        throw new ConflictException({ message: 'You cannot decide your own request', errorCode: 'own_request' });
      }
      if (request.status !== 'pending') {
        throw new ConflictException({ message: 'The request was already decided', errorCode: 'already_decided' });
      }
      await updateVersioned(tx, employeeRequests, id, request.version, {
        status: input.approve ? 'approved' : 'rejected',
        decidedByUserId: user.id,
        decidedAt: new Date(),
        decisionNote: input.note,
      });
      await this.audit.record(tx, {
        action: input.approve ? 'request.approved' : 'request.rejected',
        entityType: 'employee_request',
        entityId: id,
        changes: input,
      });
      return findRequest(tx, id);
    });
  }

  // Receipts

  addAttachment(user: AuthUser, id: string, file: UploadedFileData | undefined) {
    const contentType = documentType(file);
    return this.db.run(async (tx, companyId) => {
      const request = await ownRequest(tx, user, id);
      if (request.status !== 'pending') {
        throw new ConflictException({ message: 'Files can only be added while pending', errorCode: 'not_pending' });
      }
      const [{ total }] = (await tx
        .select({ total: count() })
        .from(requestAttachments)
        .where(eq(requestAttachments.requestId, id))) as [{ total: number }];
      if (total >= 10) throw new ConflictException({ message: 'At most 10 files', errorCode: 'too_many_files' });
      const storageKey = await this.storage.put(companyId, file!.buffer);
      await tx.insert(requestAttachments).values({
        companyId,
        requestId: id,
        fileName: file!.originalname.slice(0, 200),
        contentType,
        size: file!.size,
        storageKey,
        uploadedByUserId: user.id,
      });
      await this.audit.record(tx, {
        action: 'request.attachment_added',
        entityType: 'employee_request',
        entityId: id,
        changes: { fileName: file!.originalname },
      });
      return findRequest(tx, id);
    });
  }

  getAttachment(user: AuthUser, id: string, attachmentId: string) {
    return this.db.run(async (tx) => {
      if (!isHr(user)) await ownRequest(tx, user, id);
      const [row] = await tx
        .select()
        .from(requestAttachments)
        .where(and(eq(requestAttachments.id, attachmentId), eq(requestAttachments.requestId, id)));
      if (!row) throw new NotFoundException();
      return { fileName: row.fileName, contentType: row.contentType, data: await this.storage.get(row.storageKey) };
    });
  }

  /** The data of an approved letter, for HR or the employee to print. */
  letter(user: AuthUser, id: string): Promise<LetterDto> {
    return this.db.run(async (tx, companyId) => {
      const [row] = await tx
        .select({
          request: employeeRequests,
          employee: employees,
          department: departments.name,
          jobTitle: jobTitles.name,
          company: companies.name,
        })
        .from(employeeRequests)
        .innerJoin(employees, eq(employees.id, employeeRequests.employeeId))
        .innerJoin(companies, eq(companies.id, employeeRequests.companyId))
        .leftJoin(departments, eq(departments.id, employees.departmentId))
        .leftJoin(jobTitles, eq(jobTitles.id, employees.jobTitleId))
        .where(eq(employeeRequests.id, id));
      if (!row || row.request.type !== 'letter') throw new NotFoundException();
      if (!isHr(user) && row.employee.userId !== user.id) throw new NotFoundException();
      if (row.request.status !== 'approved') {
        throw new ConflictException({ message: 'The letter is not approved yet', errorCode: 'not_approved' });
      }

      let salary: LetterDto['salary'] = null;
      if (row.request.includeSalary) {
        const [base] = await tx
          .select({ basic: employeeSalaries.basicSalary })
          .from(employeeSalaries)
          .where(eq(employeeSalaries.employeeId, row.employee.id));
        if (base) {
          const items = await tx
            .select({ amount: employeePayItems.amount })
            .from(employeePayItems)
            .innerJoin(payComponents, eq(payComponents.id, employeePayItems.componentId))
            .where(
              and(
                eq(employeePayItems.employeeId, row.employee.id),
                eq(payComponents.kind, 'earning'),
                eq(payComponents.isActive, true),
              ),
            );
          const [settings] = await tx.select({ currency: payrollSettings.currency }).from(payrollSettings);
          salary = {
            gross: base.basic + items.reduce((total, item) => total + item.amount, 0),
            currency: settings?.currency ?? 'EGP',
          };
        }
      }
      const { timezone } = await companyOf(tx, companyId);
      const e = row.employee;
      return {
        letterType: row.request.letterType!,
        addressedTo: row.request.addressedTo,
        issuedOn: localDate(row.request.decidedAt ?? new Date(), timezone),
        company: { name: row.company },
        employee: {
          name: `${e.firstName} ${e.lastName}`,
          employeeNo: e.employeeNo,
          nationalId: e.nationalId,
          jobTitle: row.jobTitle,
          department: row.department,
          hireDate: e.hireDate,
          terminationDate: e.terminationDate,
          status: e.status,
        },
        salary,
      };
    });
  }
}

async function ownRequest(tx: Tx, user: AuthUser, id: string) {
  const me = await requireEmployee(tx, user.id);
  const [request] = await tx
    .select()
    .from(employeeRequests)
    .where(and(eq(employeeRequests.id, id), eq(employeeRequests.employeeId, me.id)));
  if (!request) throw new NotFoundException();
  return request;
}

async function loadRequests(tx: Tx, where: SQL | undefined): Promise<EmployeeRequestDto[]> {
  const rows = await tx
    .select({
      request: employeeRequests,
      employee: { id: employees.id, firstName: employees.firstName, lastName: employees.lastName, employeeNo: employees.employeeNo },
      decidedBy: deciders.name,
    })
    .from(employeeRequests)
    .innerJoin(employees, eq(employees.id, employeeRequests.employeeId))
    .leftJoin(deciders, eq(deciders.id, employeeRequests.decidedByUserId))
    .where(where)
    .orderBy(desc(employeeRequests.createdAt))
    .limit(500);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.request.id);
  const [lines, files, settings] = await Promise.all([
    tx.select().from(expenseLines).where(inArray(expenseLines.requestId, ids)).orderBy(asc(expenseLines.position)),
    tx.select().from(requestAttachments).where(inArray(requestAttachments.requestId, ids)).orderBy(asc(requestAttachments.createdAt)),
    tx.select({ currency: payrollSettings.currency }).from(payrollSettings),
  ]);
  const currency = settings[0]?.currency ?? 'EGP';
  return rows.map(({ request: r, employee, decidedBy }) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    employee: { id: employee.id, name: `${employee.firstName} ${employee.lastName}`, employeeNo: employee.employeeNo },
    note: r.note,
    createdAt: iso(r.createdAt)!,
    decidedBy,
    decidedAt: iso(r.decidedAt),
    decisionNote: r.decisionNote,
    letterType: r.letterType,
    addressedTo: r.addressedTo,
    includeSalary: r.includeSalary,
    amount: r.amount,
    installments: r.installments,
    startMonth: r.startMonth,
    schedule:
      r.type === 'loan' && r.amount && r.installments && r.startMonth ? loanSchedule(r.amount, r.installments, r.startMonth) : [],
    lines: lines
      .filter((line) => line.requestId === r.id)
      .map((line) => ({ date: line.date, category: line.category, description: line.description, amount: line.amount })),
    attachments: files
      .filter((file) => file.requestId === r.id)
      .map((file) => ({
        id: file.id,
        fileName: file.fileName,
        contentType: file.contentType,
        size: file.size,
        createdAt: iso(file.createdAt)!,
      })),
    paidInMonth: r.paidInMonth,
    currency,
    version: r.version,
  }));
}

async function findRequest(tx: Tx, id: string) {
  const [row] = await loadRequests(tx, eq(employeeRequests.id, id));
  if (!row) throw new NotFoundException();
  return row;
}

@Controller('requests')
export class RequestsController {
  constructor(private readonly service: RequestsService) {}

  @Get('mine')
  @Can(SelfPolicy, 'use')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.mine(user);
  }

  @Get()
  @Can(CorePolicy, 'manageRequests')
  list(@Query({ schema: requestQuerySchema }) query: RequestQuery) {
    return this.service.list(query);
  }

  @Post()
  @Can(SelfPolicy, 'use')
  create(@CurrentUser() user: AuthUser, @Body({ schema: employeeRequestSchema }) body: EmployeeRequestInput) {
    return this.service.create(user, body);
  }

  @Post(':id/cancel')
  @Can(SelfPolicy, 'use')
  cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.cancel(user, id);
  }

  @Post(':id/decision')
  @Can(CorePolicy, 'manageRequests')
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: requestDecisionSchema }) body: RequestDecisionInput,
  ) {
    return this.service.decide(user, id, body);
  }

  @Post(':id/attachments')
  @Can(SelfPolicy, 'use')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  addAttachment(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.service.addAttachment(user, id, file);
  }

  @Get(':id/attachments/:attachmentId')
  @Can(SelfPolicy, 'use')
  async getAttachment(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Param('attachmentId', { schema: idParam }) attachmentId: string,
  ) {
    const file = await this.service.getAttachment(user, id, attachmentId);
    return new StreamableFile(file.data, {
      type: file.contentType,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.data.length,
    });
  }

  @Get(':id/letter')
  @Can(SelfPolicy, 'use')
  letter(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.letter(user, id);
  }
}
