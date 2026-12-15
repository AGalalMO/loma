import { updateCompanySchema, type CompanyDto, type UpdateCompanyInput } from '@hrms/shared';
import { Body, Controller, Get, Injectable, NotFoundException, Patch } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { count, eq } from 'drizzle-orm';
import { AuditService } from '../common/audit.service.js';
import { iso } from '../common/pagination.js';
import { CorePolicy, SelfPolicy } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { companies, users } from '../database/schema/index.js';

/** A company as its own users see it. `companies` has no row-level security, so it is filtered by id. */
export async function companyDto(tx: Tx, companyId: string): Promise<CompanyDto> {
  const [company] = await tx.select().from(companies).where(eq(companies.id, companyId));
  if (!company) throw new NotFoundException('Company not found');
  const [{ total }] = (await tx
    .select({ total: count() })
    .from(users)
    .where(eq(users.companyId, companyId))) as [{ total: number }];
  return {
    id: company.id,
    slug: company.slug,
    name: company.name,
    status: company.status,
    modules: company.modules,
    defaultLocale: company.defaultLocale,
    timezone: company.timezone,
    userCount: total,
    createdAt: iso(company.createdAt)!,
    version: company.version,
  };
}

@Injectable()
export class CompanyService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  get(): Promise<CompanyDto> {
    return this.db.run((tx, companyId) => companyDto(tx, companyId));
  }

  /** Name, language and timezone. Status and modules are the platform's to change (billing). */
  update(input: UpdateCompanyInput): Promise<CompanyDto> {
    return this.db.run(async (tx, companyId) => {
      const { version, ...values } = input;
      await updateVersioned(tx, companies, companyId, version, values);
      await this.audit.record(tx, { action: 'company.updated', entityType: 'company', entityId: companyId, changes: values });
      return companyDto(tx, companyId);
    });
  }
}

@Controller('company')
export class CompanyController {
  constructor(private readonly service: CompanyService) {}

  // Every member may read their company's settings (its timezone, its language).
  @Get()
  @Can(SelfPolicy, 'use')
  get() {
    return this.service.get();
  }

  @Patch()
  @Can(CorePolicy, 'manageCompany')
  update(@Body({ schema: updateCompanySchema }) body: UpdateCompanyInput) {
    return this.service.update(body);
  }
}
