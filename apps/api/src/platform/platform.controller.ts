import {
  createCompanySchema,
  idParam,
  listQuerySchema,
  updateCompanyPlatformSchema,
  type CompanyDto,
  type CreateCompanyInput,
  type ListQuery,
  type Paginated,
  type UpdateCompanyPlatformInput,
} from '@hrms/shared';
import { Body, Controller, Get, Injectable, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { asc, count, ilike, or } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { CredentialsService } from '../auth/credentials.service.js';
import { AuditService } from '../common/audit.service.js';
import { escapeLike, rethrowConstraint } from '../common/db-errors.js';
import { offsetOf, paginated } from '../common/pagination.js';
import { PlatformPolicy } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { companyDto } from '../company/company.controller.js';
import { SystemDb } from '../database/database.js';
import { companies } from '../database/schema/index.js';
import { provisionCompany } from './company-provisioner.js';

const CONSTRAINTS = { companies_slug_unique: 'This workspace name is taken' };

/** The product owner's back office. Works across companies, so it uses `SystemDb`. */
@Injectable()
export class PlatformService {
  constructor(
    private readonly db: SystemDb,
    private readonly audit: AuditService,
    private readonly credentials: CredentialsService,
  ) {}

  list(query: ListQuery): Promise<Paginated<CompanyDto>> {
    return this.db.run(async (tx) => {
      const term = query.q && `%${escapeLike(query.q)}%`;
      const where = term ? or(ilike(companies.name, term), ilike(companies.slug, term)) : undefined;
      const [{ total }] = (await tx.select({ total: count() }).from(companies).where(where)) as [{ total: number }];
      const rows = await tx
        .select({ id: companies.id })
        .from(companies)
        .where(where)
        .orderBy(asc(companies.name))
        .limit(query.pageSize)
        .offset(offsetOf(query));
      const items = await Promise.all(rows.map((row) => companyDto(tx, row.id)));
      return paginated(items, total, query);
    });
  }

  get(id: string): Promise<CompanyDto> {
    return this.db.run((tx) => companyDto(tx, id));
  }

  async create(input: CreateCompanyInput, actorId: string): Promise<CompanyDto> {
    const passwordHash = await this.credentials.hash(input.admin.password);
    return this.db.run(async (tx) => {
      try {
        const { companyId } = await provisionCompany(tx, input, passwordHash, actorId);
        return await companyDto(tx, companyId);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  /**
   * Suspending a company locks out its users on their next request: the session check refuses
   * a user whose company isn't active.
   */
  update(id: string, input: UpdateCompanyPlatformInput): Promise<CompanyDto> {
    return this.db.run(async (tx) => {
      const { version, ...values } = input;
      await updateVersioned(tx, companies, id, version, values);
      await this.audit.record(tx, {
        action: 'company.platform_updated',
        entityType: 'company',
        entityId: id,
        companyId: id,
        changes: values,
      });
      return companyDto(tx, id);
    });
  }
}

@Controller('platform/companies')
export class PlatformController {
  constructor(private readonly service: PlatformService) {}

  @Get()
  @Can(PlatformPolicy, 'manage')
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.service.list(query);
  }

  @Get(':id')
  @Can(PlatformPolicy, 'manage')
  get(@Param('id', { schema: idParam }) id: string) {
    return this.service.get(id);
  }

  @Post()
  @Can(PlatformPolicy, 'manage')
  create(@Body({ schema: createCompanySchema }) body: CreateCompanyInput, @CurrentUser() user: AuthUser) {
    return this.service.create(body, user.id);
  }

  @Patch(':id')
  @Can(PlatformPolicy, 'manage')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateCompanyPlatformSchema }) body: UpdateCompanyPlatformInput,
  ) {
    return this.service.update(id, body);
  }
}
