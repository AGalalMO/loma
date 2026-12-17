import {
  offerResponseSchema,
  publicApplySchema,
  type OfferResponseInput,
  type PublicApplyInput,
  type PublicCareersDto,
  type PublicJobDto,
  type PublicOfferDto,
} from '@hrms/shared';
import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { documentType, FileStorage, MAX_UPLOAD_BYTES, type UploadedFileData } from '../common/file-storage.js';
import { publicWebUrl } from '../common/messaging.js';
import { RateLimit, minutes } from '../common/rate-limit.js';
import { iso } from '../common/pagination.js';
import { SystemDb, TenantDb, type Tx } from '../database/database.js';
import { candidates, companies, departments, jobApplications, jobOpenings, payrollSettings } from '../database/schema/index.js';
import { RecruitmentMessages } from './messages.js';

const slugParam = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/);
const tokenParam = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

/**
 * What anyone can see without signing in: a company's careers page (open, published jobs), its job feed,
 * the apply form, and a candidate's offer by its secret link. Only companies with the recruitment module.
 */
@Injectable()
export class CareersService {
  constructor(
    private readonly system: SystemDb,
    private readonly db: TenantDb,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
    private readonly messages: RecruitmentMessages,
  ) {}

  async careers(slug: string): Promise<PublicCareersDto> {
    const company = await this.companyBySlug(slug);
    const jobs = await this.db.runFor(company.id, (tx) => publishedJobs(tx));
    return { company: { name: company.name, slug: company.slug, locale: company.locale }, jobs };
  }

  async job(slug: string, id: string): Promise<PublicJobDto> {
    const company = await this.companyBySlug(slug);
    const [job] = await this.db.runFor(company.id, (tx) => publishedJobs(tx, id));
    if (!job) throw new NotFoundException();
    return job;
  }

  /** RSS 2.0 of open jobs, for job boards and the company's own website. */
  async feed(slug: string): Promise<string> {
    const { company, jobs } = await this.careers(slug);
    const base = `${publicWebUrl()}/careers/${company.slug}`;
    const xml = (text: string) => text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const items = jobs
      .map(
        (j) => `    <item>
      <title>${xml(j.title)}</title>
      <link>${base}/jobs/${j.id}?source=website</link>
      <guid isPermaLink="false">${j.id}</guid>
      <pubDate>${new Date(j.postedAt).toUTCString()}</pubDate>
      <category>${xml(j.department ?? '')}</category>
      <description>${xml([j.location, j.description].filter(Boolean).join('\n\n'))}</description>
    </item>`,
      )
      .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${xml(company.name)} careers</title>
    <link>${base}</link>
    <description>${xml(company.name)} open positions</description>
${items}
  </channel>
</rss>
`;
  }

  /** A new candidate, or the one with that email, applies with their CV; they get the "received" message. */
  async apply(slug: string, jobId: string, input: PublicApplyInput, file: UploadedFileData | undefined): Promise<{ ok: true }> {
    const contentType = documentType(file);
    const company = await this.companyBySlug(slug);
    let replacedCv: string | null = null;
    const applicationId = await this.db.runFor(company.id, async (tx, companyId) => {
      const [job] = await publishedJobs(tx, jobId);
      if (!job) throw new NotFoundException();

      // One candidate per email: a returning applicant keeps their record and gets the new CV.
      const [existing] = await tx.select().from(candidates).where(eq(candidates.email, input.email));
      if (existing) {
        const [already] = await tx
          .select({ id: jobApplications.id })
          .from(jobApplications)
          .where(and(eq(jobApplications.jobId, jobId), eq(jobApplications.candidateId, existing.id)));
        if (already) throw new ConflictException({ message: 'You already applied to this job', errorCode: 'already_applied' });
      }

      const storageKey = await this.storage.put(companyId, file!.buffer);
      const cv = { cvFileName: file!.originalname.slice(0, 200), cvContentType: contentType, cvSize: file!.size, cvStorageKey: storageKey };
      let candidateId: string;
      if (existing) {
        candidateId = existing.id;
        replacedCv = existing.cvStorageKey;
        await tx
          .update(candidates)
          .set({
            ...cv,
            phone: existing.phone ?? input.phone ?? null,
            linkedinUrl: existing.linkedinUrl ?? input.linkedinUrl ?? null,
            updatedAt: new Date(),
            version: sql`${candidates.version} + 1`,
          })
          .where(eq(candidates.id, existing.id));
      } else {
        const [row] = await tx
          .insert(candidates)
          .values({
            companyId,
            firstName: input.firstName,
            lastName: input.lastName,
            email: input.email,
            phone: input.phone ?? null,
            linkedinUrl: input.linkedinUrl ?? null,
            source: input.source,
            ...cv,
          })
          .returning({ id: candidates.id });
        candidateId = row!.id;
      }

      const [app] = await tx
        .insert(jobApplications)
        .values({ companyId, jobId, candidateId, source: input.source })
        .returning({ id: jobApplications.id });
      await this.audit.record(tx, {
        companyId,
        actorUserId: null,
        action: 'application.received',
        entityType: 'application',
        entityId: app!.id,
        changes: { jobId, candidateId, source: input.source },
      });
      return app!.id;
    });
    // The old CV goes only once the new one is saved for good.
    if (replacedCv) await this.storage.remove(replacedCv);
    await this.messages.notify(company.id, 'application_received', applicationId);
    return { ok: true };
  }

  async offer(token: string): Promise<PublicOfferDto> {
    const { companyId, applicationId } = await this.offerByToken(token);
    return this.db.runFor(companyId, (tx) => offerView(tx, companyId, applicationId));
  }

  async respond(token: string, input: OfferResponseInput): Promise<PublicOfferDto> {
    const { companyId, applicationId } = await this.offerByToken(token);
    return this.db.runFor(companyId, async (tx) => {
      const [app] = await tx.select().from(jobApplications).where(eq(jobApplications.id, applicationId));
      if (!app || app.offerStatus !== 'sent' || app.stage !== 'offer') {
        throw new ConflictException({ message: 'This offer can no longer be answered', errorCode: 'offer_closed' });
      }
      const offerStatus = input.decision === 'accept' ? 'accepted' : 'declined';
      await tx
        .update(jobApplications)
        .set({ offerStatus, offerRespondedAt: new Date(), updatedAt: new Date(), version: sql`${jobApplications.version} + 1` })
        .where(eq(jobApplications.id, applicationId));
      await this.audit.record(tx, {
        companyId,
        actorUserId: null,
        action: `offer.${offerStatus}`,
        entityType: 'application',
        entityId: applicationId,
      });
      return offerView(tx, companyId, applicationId);
    });
  }

  private async companyBySlug(slug: string) {
    const [company] = await this.system.run((tx) =>
      tx
        .select({ id: companies.id, name: companies.name, slug: companies.slug, locale: companies.defaultLocale, modules: companies.modules, status: companies.status })
        .from(companies)
        .where(eq(companies.slug, slug)),
    );
    if (!company || company.status !== 'active' || !company.modules.includes('recruitment')) throw new NotFoundException();
    return company;
  }

  private async offerByToken(token: string) {
    const [row] = await this.system.run((tx) =>
      tx
        .select({ companyId: jobApplications.companyId, applicationId: jobApplications.id })
        .from(jobApplications)
        .where(eq(jobApplications.offerToken, token)),
    );
    if (!row) throw new NotFoundException();
    return row;
  }
}

async function publishedJobs(tx: Tx, id?: string): Promise<PublicJobDto[]> {
  const rows = await tx
    .select({ job: jobOpenings, department: departments.name })
    .from(jobOpenings)
    .leftJoin(departments, eq(departments.id, jobOpenings.departmentId))
    .where(and(eq(jobOpenings.published, true), eq(jobOpenings.status, 'open'), id ? eq(jobOpenings.id, id) : undefined))
    .orderBy(desc(jobOpenings.createdAt));
  return rows.map(({ job, department }) => ({
    id: job.id,
    title: job.title,
    department,
    location: job.location,
    contractType: job.contractType,
    description: job.description,
    postedAt: iso(job.createdAt)!,
  }));
}

async function offerView(tx: Tx, companyId: string, applicationId: string): Promise<PublicOfferDto> {
  const [row] = await tx
    .select({ app: jobApplications, firstName: candidates.firstName, lastName: candidates.lastName, jobTitle: jobOpenings.title })
    .from(jobApplications)
    .innerJoin(candidates, eq(candidates.id, jobApplications.candidateId))
    .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
    .where(eq(jobApplications.id, applicationId));
  if (!row?.app.offerStatus || !row.app.offerSentAt) throw new NotFoundException();
  const [company] = await tx.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId));
  const [pay] = await tx.select({ currency: payrollSettings.currency }).from(payrollSettings);
  return {
    companyName: company?.name ?? '',
    candidateName: `${row.firstName} ${row.lastName}`,
    jobTitle: row.jobTitle,
    salary: row.app.offerSalary,
    currency: pay?.currency ?? null,
    startDate: row.app.offerStartDate,
    status: row.app.offerStatus,
    sentAt: iso(row.app.offerSentAt)!,
    respondedAt: iso(row.app.offerRespondedAt),
  };
}

@Controller('public')
export class CareersController {
  constructor(private readonly careers: CareersService) {}

  @Public()
  @Get('careers/:slug')
  list(@Param('slug', { schema: slugParam }) slug: string) {
    return this.careers.careers(slug);
  }

  @Public()
  @Get('careers/:slug/feed.xml')
  @Header('content-type', 'application/rss+xml; charset=utf-8')
  feed(@Param('slug', { schema: slugParam }) slug: string) {
    return this.careers.feed(slug);
  }

  @Public()
  @Get('careers/:slug/jobs/:id')
  job(@Param('slug', { schema: slugParam }) slug: string, @Param('id', { schema: z.uuid() }) id: string) {
    return this.careers.job(slug, id);
  }

  @Public()
  @Post('careers/:slug/jobs/:id/apply')
  @HttpCode(201)
  @RateLimit({ default: { limit: 10, ttlMs: minutes(15) } })
  @UseInterceptors(FileInterceptor('cv', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  apply(
    @Param('slug', { schema: slugParam }) slug: string,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: publicApplySchema }) body: PublicApplyInput,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.careers.apply(slug, id, body, file);
  }

  @Public()
  @Get('offers/:token')
  offer(@Param('token', { schema: tokenParam }) token: string) {
    return this.careers.offer(token);
  }

  @Public()
  @Post('offers/:token')
  @HttpCode(200)
  @RateLimit({ default: { limit: 20, ttlMs: minutes(15) } })
  respond(@Param('token', { schema: tokenParam }) token: string, @Body({ schema: offerResponseSchema }) body: OfferResponseInput) {
    return this.careers.respond(token, body);
  }
}
