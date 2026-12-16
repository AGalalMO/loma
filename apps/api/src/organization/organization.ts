import {
  idParam,
  orgUnitSchema,
  updateOrgUnitSchema,
  type OrgUnitDto,
  type OrgUnitInput,
  type UpdateOrgUnitInput,
} from '@hrms/shared';
import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { asc, count, eq } from 'drizzle-orm';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { CorePolicy } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { departments, employees, jobTitles } from '../database/schema/index.js';

/** Departments and job titles behave the same: a named list per company, used by employees. */
interface KindConfig {
  table: typeof departments;
  employeeColumn: typeof employees.departmentId;
  duplicate: Record<string, string>;
}

// The two tables have the same columns, so one type serves both.
const KINDS: Record<'department' | 'job_title', KindConfig> = {
  department: {
    table: departments,
    employeeColumn: employees.departmentId,
    duplicate: { departments_company_name_key: 'A department with this name already exists' },
  },
  job_title: {
    table: jobTitles as unknown as typeof departments,
    employeeColumn: employees.jobTitleId as unknown as typeof employees.departmentId,
    duplicate: { job_titles_company_name_key: 'A job title with this name already exists' },
  },
};
type Kind = keyof typeof KINDS;

@Injectable()
export class OrganizationService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  list(kind: Kind): Promise<OrgUnitDto[]> {
    const { table, employeeColumn } = KINDS[kind];
    return this.db.run(async (tx) => {
      const rows = await tx.select().from(table).orderBy(asc(table.name));
      const counts = await tx
        .select({ id: employeeColumn, total: count() })
        .from(employees)
        .groupBy(employeeColumn);
      const byId = new Map(counts.map((row) => [row.id, row.total]));
      return rows.map((row) => toDto(row, byId.get(row.id) ?? 0));
    });
  }

  create(kind: Kind, input: OrgUnitInput): Promise<OrgUnitDto> {
    const { table, duplicate } = KINDS[kind];
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(table).values({ companyId, name: input.name }).returning();
        await this.audit.record(tx, { action: `${kind}.created`, entityType: kind, entityId: row!.id, changes: input });
        return toDto(row!, 0);
      } catch (error) {
        rethrowConstraint(error, duplicate);
      }
    });
  }

  update(kind: Kind, id: string, input: UpdateOrgUnitInput): Promise<OrgUnitDto> {
    const { table, duplicate } = KINDS[kind];
    return this.db.run(async (tx) => {
      try {
        const row = await updateVersioned(tx, table, id, input.version, { name: input.name });
        await this.audit.record(tx, { action: `${kind}.updated`, entityType: kind, entityId: id, changes: input });
        return toDto(row, await countEmployees(tx, kind, id));
      } catch (error) {
        rethrowConstraint(error, duplicate);
      }
    });
  }

  remove(kind: Kind, id: string): Promise<void> {
    const { table } = KINDS[kind];
    return this.db.run(async (tx) => {
      if ((await countEmployees(tx, kind, id)) > 0) {
        throw new ConflictException({
          message: 'Employees are still assigned to it. Move them first.',
          errorCode: 'in_use',
        });
      }
      const deleted = await tx.delete(table).where(eq(table.id, id)).returning({ id: table.id });
      if (deleted.length === 0) throw new NotFoundException();
      await this.audit.record(tx, { action: `${kind}.deleted`, entityType: kind, entityId: id });
    });
  }
}

async function countEmployees(tx: Tx, kind: Kind, id: string) {
  const [row] = await tx.select({ total: count() }).from(employees).where(eq(KINDS[kind].employeeColumn, id));
  return row?.total ?? 0;
}

const toDto = (row: { id: string; name: string; version: number }, employeeCount: number): OrgUnitDto => ({
  id: row.id,
  name: row.name,
  employeeCount,
  version: row.version,
});

function routes(kind: Kind) {
  @Controller()
  class OrgUnitController {
    constructor(readonly service: OrganizationService) {}

    @Get()
    @Can(CorePolicy, 'viewOrg')
    list() {
      return this.service.list(kind);
    }

    @Post()
    @Can(CorePolicy, 'manageOrg')
    create(@Body({ schema: orgUnitSchema }) body: OrgUnitInput) {
      return this.service.create(kind, body);
    }

    @Patch(':id')
    @Can(CorePolicy, 'manageOrg')
    update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateOrgUnitSchema }) body: UpdateOrgUnitInput) {
      return this.service.update(kind, id, body);
    }

    @Delete(':id')
    @Can(CorePolicy, 'manageOrg')
    @HttpCode(204)
    remove(@Param('id', { schema: idParam }) id: string) {
      return this.service.remove(kind, id);
    }
  }
  return OrgUnitController;
}

@Controller('departments')
export class DepartmentsController extends routes('department') {}

@Controller('job-titles')
export class JobTitlesController extends routes('job_title') {}
