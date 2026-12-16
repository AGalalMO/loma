import {
  documentQuerySchema,
  employeeDocumentSchema,
  idParam,
  updateEmployeeDocumentSchema,
  type DocumentQuery,
  type EmployeeDocumentDto,
  type EmployeeDocumentInput,
  type Paginated,
  type UpdateEmployeeDocumentInput,
} from '@hrms/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { and, asc, count, desc, eq, ilike, isNotNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { companyOf, employeeOf } from '../attendance/attendance.service.js';
import { addDays, localDate } from '../attendance/zoned-time.js';
import { AuditService } from '../common/audit.service.js';
import { escapeLike, rethrowConstraint } from '../common/db-errors.js';
import { documentType, FileStorage, MAX_UPLOAD_BYTES, type UploadedFileData } from '../common/file-storage.js';
import { iso, offsetOf, paginated } from '../common/pagination.js';
import { CorePolicy, hasPermission, SelfPolicy } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { employeeDocuments, employees } from '../database/schema/index.js';

const CONSTRAINTS = { employee_documents_employee_fk: 'The employee does not exist' };

const canViewEmployees = (user: AuthUser) =>
  hasPermission(user, 'core.employees.view') || hasPermission(user, 'core.employees.manage');

@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
  ) {}

  list(query: DocumentQuery): Promise<Paginated<EmployeeDocumentDto>> {
    return this.db.run(async (tx, companyId) => {
      const filters: (SQL | undefined)[] = [];
      if (query.q) {
        const term = `%${escapeLike(query.q)}%`;
        filters.push(
          or(
            ilike(employeeDocuments.title, term),
            ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, term),
            ilike(employees.employeeNo, term),
          ),
        );
      }
      if (query.employeeId) filters.push(eq(employeeDocuments.employeeId, query.employeeId));
      if (query.category) filters.push(eq(employeeDocuments.category, query.category));
      if (query.expiringWithinDays !== undefined) {
        const { timezone } = await companyOf(tx, companyId);
        const until = addDays(localDate(new Date(), timezone), query.expiringWithinDays);
        filters.push(isNotNull(employeeDocuments.expiryDate), lte(employeeDocuments.expiryDate, until));
      }
      const where = and(...filters);
      const [{ total }] = (await tx
        .select({ total: count() })
        .from(employeeDocuments)
        .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId))
        .where(where)) as [{ total: number }];
      const rows = await selectDocuments(tx)
        .where(where)
        .orderBy(
          query.expiringWithinDays !== undefined ? asc(employeeDocuments.expiryDate) : desc(employeeDocuments.createdAt),
          asc(employeeDocuments.id),
        )
        .limit(query.pageSize)
        .offset(offsetOf(query));
      return paginated(rows.map(toDto), total, query);
    });
  }

  /** The signed-in employee's own documents. */
  mine(user: AuthUser): Promise<EmployeeDocumentDto[]> {
    return this.db.run(async (tx) => {
      const me = await employeeOf(tx, user.id);
      if (!me) return [];
      const rows = await selectDocuments(tx)
        .where(eq(employeeDocuments.employeeId, me.id))
        .orderBy(desc(employeeDocuments.createdAt));
      return rows.map(toDto);
    });
  }

  create(user: AuthUser, input: EmployeeDocumentInput, file: UploadedFileData | undefined): Promise<EmployeeDocumentDto> {
    const contentType = documentType(file);
    return this.db.run(async (tx, companyId) => {
      const storageKey = await this.storage.put(companyId, file!.buffer);
      try {
        const [row] = await tx
          .insert(employeeDocuments)
          .values({
            ...input,
            companyId,
            fileName: file!.originalname.slice(0, 200),
            contentType,
            size: file!.size,
            storageKey,
            uploadedByUserId: user.id,
          })
          .returning({ id: employeeDocuments.id });
        await this.audit.record(tx, {
          action: 'employee_document.created',
          entityType: 'employee_document',
          entityId: row!.id,
          changes: { ...input, fileName: file!.originalname },
        });
        return findDocument(tx, row!.id);
      } catch (error) {
        await this.storage.remove(storageKey);
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  update(id: string, input: UpdateEmployeeDocumentInput): Promise<EmployeeDocumentDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      await updateVersioned(tx, employeeDocuments, id, version, values);
      await this.audit.record(tx, { action: 'employee_document.updated', entityType: 'employee_document', entityId: id, changes: input });
      return findDocument(tx, id);
    });
  }

  remove(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const [row] = await tx.delete(employeeDocuments).where(eq(employeeDocuments.id, id)).returning();
      if (!row) throw new NotFoundException();
      await this.storage.remove(row.storageKey);
      await this.audit.record(tx, {
        action: 'employee_document.deleted',
        entityType: 'employee_document',
        entityId: id,
        changes: { title: row.title, fileName: row.fileName },
      });
    });
  }

  /** HR, or the employee the document belongs to. */
  file(user: AuthUser, id: string) {
    return this.db.run(async (tx) => {
      const [row] = await tx.select().from(employeeDocuments).where(eq(employeeDocuments.id, id));
      if (!row) throw new NotFoundException();
      if (!canViewEmployees(user)) {
        const me = await employeeOf(tx, user.id);
        if (me?.id !== row.employeeId) throw new NotFoundException();
      }
      return { fileName: row.fileName, contentType: row.contentType, data: await this.storage.get(row.storageKey) };
    });
  }
}

const selectDocuments = (tx: Tx) =>
  tx
    .select({
      doc: employeeDocuments,
      employee: { id: employees.id, firstName: employees.firstName, lastName: employees.lastName, employeeNo: employees.employeeNo },
    })
    .from(employeeDocuments)
    .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId));

type Row = Awaited<ReturnType<typeof selectDocuments>>[number];

const toDto = ({ doc, employee }: Row): EmployeeDocumentDto => ({
  id: doc.id,
  employee: { id: employee.id, name: `${employee.firstName} ${employee.lastName}`, employeeNo: employee.employeeNo },
  category: doc.category,
  title: doc.title,
  fileName: doc.fileName,
  contentType: doc.contentType,
  size: doc.size,
  issueDate: doc.issueDate,
  expiryDate: doc.expiryDate,
  notes: doc.notes,
  createdAt: iso(doc.createdAt)!,
  version: doc.version,
});

async function findDocument(tx: Tx, id: string) {
  const [row] = await selectDocuments(tx).where(eq(employeeDocuments.id, id));
  if (!row) throw new NotFoundException();
  return toDto(row);
}

@Controller('employee-documents')
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @Get()
  @Can(CorePolicy, 'viewEmployees')
  list(@Query({ schema: documentQuerySchema }) query: DocumentQuery) {
    return this.service.list(query);
  }

  @Get('mine')
  @Can(SelfPolicy, 'use')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.mine(user);
  }

  /** Multipart: `file` plus the fields of `employeeDocumentSchema`. */
  @Post()
  @Can(CorePolicy, 'manageEmployees')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: employeeDocumentSchema }) body: EmployeeDocumentInput,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.service.create(user, body, file);
  }

  @Patch(':id')
  @Can(CorePolicy, 'manageEmployees')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateEmployeeDocumentSchema }) body: UpdateEmployeeDocumentInput,
  ) {
    return this.service.update(id, body);
  }

  @Delete(':id')
  @Can(CorePolicy, 'manageEmployees')
  @HttpCode(204)
  remove(@Param('id', { schema: idParam }) id: string) {
    return this.service.remove(id);
  }

  @Get(':id/file')
  @Can(SelfPolicy, 'use')
  async file(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    const file = await this.service.file(user, id);
    return new StreamableFile(file.data, {
      type: file.contentType,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.data.length,
    });
  }
}
