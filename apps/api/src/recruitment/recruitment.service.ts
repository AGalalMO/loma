import type {
  ApplicationDto,
  ApplicationInput,
  ApplicationStage,
  CandidateDto,
  CandidateInput,
  CandidateQuery,
  HireInput,
  InterviewDto,
  InterviewInput,
  JobDto,
  JobInput,
  JobQuery,
  MergeCandidateInput,
  MessageLogDto,
  Paginated,
  SendOfferInput,
  ScorecardInput,
  UpdateApplicationInput,
  UpdateCandidateInput,
  UpdateInterviewInput,
  UpdateJobInput,
} from '@hrms/shared';
import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { aliasedTable, and, asc, count, desc, eq, exists, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { employeeOf, requireEmployee } from '../attendance/attendance.service.js';
import { AuditService } from '../common/audit.service.js';
import { escapeLike, rethrowConstraint } from '../common/db-errors.js';
import { documentType, FileStorage, type UploadedFileData } from '../common/file-storage.js';
import { iso, offsetOf, paginated } from '../common/pagination.js';
import { updateVersioned } from '../common/versioned.js';
import { linkEmployeeByEmail } from '../employees/auto-link.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  candidates,
  departments,
  employees,
  interviewPanel,
  interviews,
  jobApplications,
  jobOpenings,
  jobTitles,
  messageLog,
} from '../database/schema/index.js';
import { defaultTemplate, startChecklist } from '../onboarding/onboarding.js';
import { RecruitmentMessages } from './messages.js';
import { canSeeAllRecruitment } from './recruitment.policy.js';

const CONSTRAINTS = {
  job_openings_department_fk: 'The department does not exist',
  job_openings_job_title_fk: 'The job title does not exist',
  job_openings_manager_fk: 'The hiring manager does not exist',
  candidates_company_email_key: 'A candidate with this email already exists',
  job_applications_job_candidate_key: 'The candidate already applied to this job',
  job_applications_job_fk: 'The job does not exist',
  job_applications_candidate_fk: 'The candidate does not exist',
  interview_panel_employee_fk: 'One of the interviewers does not exist',
  employees_company_no_key: 'An employee with this number already exists',
  employees_department_fk: 'The department does not exist',
  employees_job_title_fk: 'The job title does not exist',
  employees_manager_fk: 'The manager does not exist',
};

const ENDED: ApplicationStage[] = ['hired', 'rejected', 'withdrawn'];

const managers = aliasedTable(employees, 'hiring_managers');

@Injectable()
export class RecruitmentService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
    private readonly messages: RecruitmentMessages,
  ) {}

  // Jobs

  listJobs(user: AuthUser, query: JobQuery): Promise<JobDto[]> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.status) filters.push(eq(jobOpenings.status, query.status));
      if (!canSeeAllRecruitment(user)) {
        const me = await employeeOf(tx, user.id);
        if (!me) return [];
        filters.push(eq(jobOpenings.hiringManagerId, me.id));
      }
      const rows = await selectJobs(tx)
        .where(and(...filters))
        .orderBy(desc(jobOpenings.createdAt));
      return withStageCounts(tx, rows);
    });
  }

  createJob(input: JobInput): Promise<JobDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(jobOpenings).values({ ...input, companyId }).returning({ id: jobOpenings.id });
        await this.audit.record(tx, { action: 'job.created', entityType: 'job', entityId: row!.id, changes: input });
        return findJob(tx, row!.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateJob(id: string, input: UpdateJobInput): Promise<JobDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      try {
        await updateVersioned(tx, jobOpenings, id, version, values);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await this.audit.record(tx, { action: 'job.updated', entityType: 'job', entityId: id, changes: input });
      return findJob(tx, id);
    });
  }

  /** A job's applications, for HR and its hiring manager. */
  pipeline(user: AuthUser, jobId: string): Promise<ApplicationDto[]> {
    return this.db.run(async (tx) => {
      const viewer = await viewerOf(tx, user);
      const [job] = await tx
        .select({ hiringManagerId: jobOpenings.hiringManagerId })
        .from(jobOpenings)
        .where(eq(jobOpenings.id, jobId));
      if (!job || (!viewer.seeAll && (!viewer.employeeId || job.hiringManagerId !== viewer.employeeId))) {
        throw new NotFoundException();
      }
      return loadApplications(tx, eq(jobApplications.jobId, jobId), viewer);
    });
  }

  // Candidates

  listCandidates(query: CandidateQuery): Promise<Paginated<CandidateDto>> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.q) {
        const term = `%${escapeLike(query.q)}%`;
        filters.push(
          or(
            ilike(sql`${candidates.firstName} || ' ' || ${candidates.lastName}`, term),
            ilike(candidates.email, term),
            ilike(candidates.phone, term),
          ),
        );
      }
      if (query.jobId) {
        filters.push(
          exists(
            tx
              .select({ one: sql`1` })
              .from(jobApplications)
              .where(and(eq(jobApplications.candidateId, candidates.id), eq(jobApplications.jobId, query.jobId))),
          ),
        );
      }
      const where = and(...filters);
      const [{ total }] = (await tx.select({ total: count() }).from(candidates).where(where)) as [{ total: number }];
      const rows = await tx
        .select()
        .from(candidates)
        .where(where)
        .orderBy(desc(candidates.createdAt), asc(candidates.id))
        .limit(query.pageSize)
        .offset(offsetOf(query));
      return paginated(await withApplications(tx, rows), total, query);
    });
  }

  createCandidate(input: CandidateInput): Promise<CandidateDto> {
    const { jobIds, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(candidates).values({ ...values, companyId }).returning();
        if (jobIds.length) {
          await tx
            .insert(jobApplications)
            .values([...new Set(jobIds)].map((jobId) => ({ companyId, jobId, candidateId: row!.id, source: 'manual' as const })));
        }
        await this.audit.record(tx, { action: 'candidate.created', entityType: 'candidate', entityId: row!.id, changes: input });
        return (await withApplications(tx, [row!]))[0]!;
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateCandidate(id: string, input: UpdateCandidateInput): Promise<CandidateDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      let row: CandidateRow;
      try {
        row = await updateVersioned(tx, candidates, id, version, values);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await this.audit.record(tx, { action: 'candidate.updated', entityType: 'candidate', entityId: id, changes: input });
      return (await withApplications(tx, [row]))[0]!;
    });
  }

  /**
   * Folds a duplicate into another candidate: its applications and messages move over, empty contact
   * fields and the CV are filled from it, notes are joined, then it is deleted. Refused (409 merge_conflict)
   * when both applied to the same job, as two pipelines can't become one.
   */
  async mergeCandidate(id: string, input: MergeCandidateInput): Promise<CandidateDto> {
    if (id === input.intoId) throw new ConflictException({ message: 'Choose another candidate', errorCode: 'merge_self' });
    let dropCv: string | null = null;
    const merged = await this.db.run(async (tx) => {
      const [from] = await tx.select().from(candidates).where(eq(candidates.id, id));
      const [into] = await tx.select().from(candidates).where(eq(candidates.id, input.intoId));
      if (!from || !into) throw new NotFoundException();
      const fromApps = await tx
        .select({ jobId: jobApplications.jobId, title: jobOpenings.title })
        .from(jobApplications)
        .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
        .where(eq(jobApplications.candidateId, id));
      const intoJobs = new Set(
        (await tx.select({ jobId: jobApplications.jobId }).from(jobApplications).where(eq(jobApplications.candidateId, into.id))).map(
          (a) => a.jobId,
        ),
      );
      const shared = fromApps.filter((a) => intoJobs.has(a.jobId));
      if (shared.length) {
        throw new ConflictException({
          message: `Both applied to: ${shared.map((a) => a.title).join(', ')}. Withdraw one of those applications first.`,
          errorCode: 'merge_conflict',
        });
      }
      await tx.update(jobApplications).set({ candidateId: into.id, updatedAt: new Date() }).where(eq(jobApplications.candidateId, id));
      await tx.update(messageLog).set({ candidateId: into.id }).where(eq(messageLog.candidateId, id));
      const takeCv = !into.cvStorageKey && !!from.cvStorageKey;
      dropCv = takeCv ? null : from.cvStorageKey;
      await tx.delete(candidates).where(eq(candidates.id, id));
      const [row] = await tx
        .update(candidates)
        .set({
          phone: into.phone ?? from.phone,
          linkedinUrl: into.linkedinUrl ?? from.linkedinUrl,
          source: into.source ?? from.source,
          notes: [into.notes, from.notes].filter(Boolean).join('\n\n') || null,
          ...(takeCv
            ? { cvFileName: from.cvFileName, cvContentType: from.cvContentType, cvSize: from.cvSize, cvStorageKey: from.cvStorageKey }
            : {}),
          updatedAt: new Date(),
          version: sql`${candidates.version} + 1`,
        })
        .where(eq(candidates.id, into.id))
        .returning();
      await this.audit.record(tx, {
        action: 'candidate.merged',
        entityType: 'candidate',
        entityId: into.id,
        changes: { mergedId: id, mergedEmail: from.email },
      });
      return (await withApplications(tx, [row!]))[0]!;
    });
    if (dropCv) await this.storage.remove(dropCv);
    return merged;
  }

  /** Replaces the candidate's CV. */
  uploadCv(id: string, file: UploadedFileData | undefined): Promise<CandidateDto> {
    const contentType = documentType(file);
    return this.db.run(async (tx, companyId) => {
      const [current] = await tx.select().from(candidates).where(eq(candidates.id, id));
      if (!current) throw new NotFoundException();
      const storageKey = await this.storage.put(companyId, file!.buffer);
      const [row] = await tx
        .update(candidates)
        .set({
          cvFileName: file!.originalname.slice(0, 200),
          cvContentType: contentType,
          cvSize: file!.size,
          cvStorageKey: storageKey,
          updatedAt: new Date(),
          version: sql`${candidates.version} + 1`,
        })
        .where(eq(candidates.id, id))
        .returning();
      if (current.cvStorageKey) await this.storage.remove(current.cvStorageKey);
      await this.audit.record(tx, {
        action: 'candidate.cv_uploaded',
        entityType: 'candidate',
        entityId: id,
        changes: { fileName: row!.cvFileName },
      });
      return (await withApplications(tx, [row!]))[0]!;
    });
  }

  getCv(user: AuthUser, id: string) {
    return this.db.run(async (tx) => {
      const [row] = await tx.select().from(candidates).where(eq(candidates.id, id));
      if (!row?.cvStorageKey) throw new NotFoundException();
      const viewer = await viewerOf(tx, user);
      if (!viewer.seeAll) {
        if (!viewer.employeeId) throw new NotFoundException();
        const [link] = await tx
          .select({ id: jobApplications.id })
          .from(jobApplications)
          .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
          .where(
            and(
              eq(jobApplications.candidateId, id),
              or(eq(jobOpenings.hiringManagerId, viewer.employeeId), onPanelOf(tx, viewer.employeeId)),
            ),
          )
          .limit(1);
        if (!link) throw new NotFoundException();
      }
      return { fileName: row.cvFileName!, contentType: row.cvContentType!, data: await this.storage.get(row.cvStorageKey) };
    });
  }

  // Applications

  apply(input: ApplicationInput): Promise<ApplicationDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx
          .insert(jobApplications)
          .values({ ...input, companyId, source: 'manual' })
          .returning({ id: jobApplications.id });
        await this.audit.record(tx, { action: 'application.created', entityType: 'application', entityId: row!.id, changes: input });
        return findApplication(tx, row!.id, { seeAll: true, employeeId: null });
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  getApplication(user: AuthUser, id: string): Promise<ApplicationDto> {
    return this.db.run(async (tx) => {
      const viewer = await viewerOf(tx, user);
      if (!viewer.seeAll) {
        if (!viewer.employeeId) throw new NotFoundException();
        const [link] = await tx
          .select({ id: jobApplications.id })
          .from(jobApplications)
          .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
          .where(
            and(
              eq(jobApplications.id, id),
              or(eq(jobOpenings.hiringManagerId, viewer.employeeId), onPanelOf(tx, viewer.employeeId)),
            ),
          );
        if (!link) throw new NotFoundException();
      }
      return findApplication(tx, id, viewer);
    });
  }

  async updateApplication(user: AuthUser, id: string, input: UpdateApplicationInput): Promise<ApplicationDto> {
    const { version, ...values } = input;
    let rejected = false;
    const result = await this.db.run(async (tx) => {
      const [current] = await tx.select({ stage: jobApplications.stage }).from(jobApplications).where(eq(jobApplications.id, id));
      if (!current) throw new NotFoundException();
      if (current.stage === 'hired') {
        throw new ConflictException({ message: 'The candidate was already hired', errorCode: 'already_hired' });
      }
      if (values.stage && values.stage !== 'rejected') values.rejectReason = null;
      rejected = values.stage === 'rejected' && current.stage !== 'rejected';
      await updateVersioned(tx, jobApplications, id, version, values);
      await this.audit.record(tx, { action: 'application.updated', entityType: 'application', entityId: id, changes: input });
      return findApplication(tx, id, await viewerOf(tx, user));
    });
    if (rejected) {
      await this.messages.notify(this.db.companyId(), 'rejection', id);
      return this.getApplication(user, id);
    }
    return result;
  }

  /** Sends the offer to the candidate with a private link to accept or decline it. */
  async sendOffer(user: AuthUser, id: string, input: SendOfferInput): Promise<ApplicationDto> {
    await this.db.run(async (tx) => {
      const [app] = await tx.select().from(jobApplications).where(eq(jobApplications.id, id));
      if (!app) throw new NotFoundException();
      if (app.stage !== 'offer') {
        throw new ConflictException({ message: 'Move the candidate to the offer stage first', errorCode: 'not_offer' });
      }
      if (app.offerSalary == null || !app.offerStartDate) {
        throw new ConflictException({ message: 'Fill in the salary and start date first', errorCode: 'offer_incomplete' });
      }
      await updateVersioned(tx, jobApplications, id, input.version, {
        offerStatus: 'sent',
        offerToken: app.offerToken ?? randomBytes(24).toString('base64url'),
        offerSentAt: new Date(),
        offerRespondedAt: null,
      });
      await this.audit.record(tx, { action: 'offer.sent', entityType: 'application', entityId: id });
    });
    await this.messages.notify(this.db.companyId(), 'offer', id);
    return this.getApplication(user, id);
  }

  hire(user: AuthUser, id: string, input: HireInput): Promise<ApplicationDto> {
    const { version, ...employee } = input;
    return this.db.run(async (tx, companyId) => {
      const [app] = await tx
        .select({ stage: jobApplications.stage, jobId: jobApplications.jobId, candidate: candidates })
        .from(jobApplications)
        .innerJoin(candidates, eq(candidates.id, jobApplications.candidateId))
        .where(eq(jobApplications.id, id));
      if (!app) throw new NotFoundException();
      if (app.stage !== 'offer') {
        throw new ConflictException({ message: 'Only a candidate with an offer can be hired', errorCode: 'not_offer' });
      }
      let employeeId: string;
      try {
        const [row] = await tx
          .insert(employees)
          .values({
            ...employee,
            companyId,
            firstName: app.candidate.firstName,
            lastName: app.candidate.lastName,
            phone: app.candidate.phone,
            status: 'active',
          })
          .returning({ id: employees.id });
        employeeId = row!.id;
        // A login that already uses the work email is linked to the new file.
        if (employee.workEmail) await linkEmployeeByEmail(tx, employeeId, employee.workEmail);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await updateVersioned(tx, jobApplications, id, version, { stage: 'hired', employeeId });

      // A job closes itself once every opening is filled.
      const [job] = await tx.select({ openings: jobOpenings.openings }).from(jobOpenings).where(eq(jobOpenings.id, app.jobId));
      const [{ hired }] = (await tx
        .select({ hired: count() })
        .from(jobApplications)
        .where(and(eq(jobApplications.jobId, app.jobId), eq(jobApplications.stage, 'hired')))) as [{ hired: number }];
      if (job && hired >= job.openings) {
        await tx
          .update(jobOpenings)
          .set({ status: 'closed', updatedAt: new Date(), version: sql`${jobOpenings.version} + 1` })
          .where(eq(jobOpenings.id, app.jobId));
      }

      // The company's default onboarding checklist starts on the hire date.
      const onboarding = await defaultTemplate(tx, 'onboarding');
      if (onboarding) await startChecklist(tx, companyId, employeeId, onboarding, employee.hireDate);

      await this.audit.record(tx, { action: 'employee.created', entityType: 'employee', entityId: employeeId, changes: employee });
      await this.audit.record(tx, { action: 'application.hired', entityType: 'application', entityId: id, changes: { employeeId } });
      return findApplication(tx, id, await viewerOf(tx, user));
    });
  }

  // Interviews

  myInterviews(user: AuthUser): Promise<InterviewDto[]> {
    return this.db.run(async (tx) => {
      const me = await employeeOf(tx, user.id);
      if (!me) return [];
      const viewer = { seeAll: canSeeAllRecruitment(user), employeeId: me.id };
      return loadInterviews(tx, onPanelOf(tx, me.id, interviews.id), viewer, 200);
    });
  }

  async scheduleInterview(input: InterviewInput): Promise<InterviewDto> {
    const { interviewerIds, ...values } = input;
    const interview = await this.db.run(async (tx, companyId): Promise<InterviewDto> => {
      const [app] = await tx.select({ stage: jobApplications.stage }).from(jobApplications).where(eq(jobApplications.id, values.applicationId));
      if (!app) throw new NotFoundException();
      if (ENDED.includes(app.stage)) {
        throw new ConflictException({ message: 'The application is closed', errorCode: 'application_closed' });
      }
      try {
        const [row] = await tx
          .insert(interviews)
          .values({ ...values, scheduledAt: new Date(values.scheduledAt), companyId })
          .returning({ id: interviews.id });
        await tx
          .insert(interviewPanel)
          .values([...new Set(interviewerIds)].map((employeeId) => ({ companyId, interviewId: row!.id, employeeId })));
        if (app.stage === 'applied' || app.stage === 'screening') {
          await tx
            .update(jobApplications)
            .set({ stage: 'interview', updatedAt: new Date(), version: sql`${jobApplications.version} + 1` })
            .where(eq(jobApplications.id, values.applicationId));
        }
        await this.audit.record(tx, { action: 'interview.scheduled', entityType: 'interview', entityId: row!.id, changes: input });
        return (await loadInterviews(tx, eq(interviews.id, row!.id), { seeAll: true, employeeId: null }))[0]!;
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
    await this.messages.notify(this.db.companyId(), 'interview_invite', interview.applicationId, interview.id);
    await this.messages.notifyPanel(this.db.companyId(), interview.id);
    return interview;
  }

  /** A new time or place, or a cancellation, sends the candidate an updated invite. */
  async updateInterview(id: string, input: UpdateInterviewInput): Promise<InterviewDto> {
    const { version, interviewerIds, scheduledAt, ...values } = input;
    let changed = false;
    let panelBefore: (typeof interviewPanel.$inferSelect)[] = [];
    const interview = await this.db.run(async (tx, companyId): Promise<InterviewDto> => {
      panelBefore = await tx.select().from(interviewPanel).where(eq(interviewPanel.interviewId, id));
      const [before] = await tx.select().from(interviews).where(eq(interviews.id, id));
      if (!before) throw new NotFoundException();
      changed =
        (!!scheduledAt && new Date(scheduledAt).getTime() !== before.scheduledAt.getTime()) ||
        (values.location !== undefined && (values.location ?? null) !== before.location) ||
        (values.durationMinutes !== undefined && values.durationMinutes !== before.durationMinutes) ||
        (values.status === 'cancelled' && before.status !== 'cancelled');
      try {
        await updateVersioned(tx, interviews, id, version, {
          ...values,
          ...(scheduledAt ? { scheduledAt: new Date(scheduledAt) } : {}),
        });
        if (interviewerIds) {
          const keep = [...new Set(interviewerIds)];
          // Panelists who stay keep their scorecards.
          await tx
            .delete(interviewPanel)
            .where(and(eq(interviewPanel.interviewId, id), sql`${interviewPanel.employeeId} <> all(${keep}::uuid[])`));
          await tx
            .insert(interviewPanel)
            .values(keep.map((employeeId) => ({ companyId, interviewId: id, employeeId })))
            .onConflictDoNothing();
        }
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await this.audit.record(tx, { action: 'interview.updated', entityType: 'interview', entityId: id, changes: input });
      return (await loadInterviews(tx, eq(interviews.id, id), { seeAll: true, employeeId: null }))[0]!;
    });
    if (changed && interview.status !== 'completed') {
      await this.messages.notify(this.db.companyId(), 'interview_invite', interview.applicationId, interview.id);
      await this.messages.notifyPanel(this.db.companyId(), interview.id);
    } else if (interview.status === 'scheduled') {
      // Interviewers newly added to the panel get the invite.
      const added = interview.panel.map((p) => p.interviewerId).filter((e) => !panelBefore.some((b) => b.employeeId === e));
      if (added.length) await this.messages.notifyPanel(this.db.companyId(), interview.id, added);
    }
    return interview;
  }

  submitScorecard(user: AuthUser, interviewId: string, input: ScorecardInput): Promise<InterviewDto> {
    return this.db.run(async (tx) => {
      const me = await requireEmployee(tx, user.id);
      const [interview] = await tx.select({ status: interviews.status }).from(interviews).where(eq(interviews.id, interviewId));
      if (!interview) throw new NotFoundException();
      if (interview.status === 'cancelled') {
        throw new ConflictException({ message: 'The interview was cancelled', errorCode: 'interview_cancelled' });
      }
      const [row] = await tx
        .update(interviewPanel)
        .set({ ...input, submittedAt: new Date() })
        .where(and(eq(interviewPanel.interviewId, interviewId), eq(interviewPanel.employeeId, me.id)))
        .returning({ id: interviewPanel.interviewId });
      if (!row) throw new NotFoundException();
      await this.audit.record(tx, { action: 'interview.scorecard', entityType: 'interview', entityId: interviewId, changes: input });
      const viewer = { seeAll: canSeeAllRecruitment(user), employeeId: me.id };
      return (await loadInterviews(tx, eq(interviews.id, interviewId), viewer))[0]!;
    });
  }
}

// Who is looking: HR sees everything; others see what they hire for or interview.

interface Viewer {
  seeAll: boolean;
  employeeId: string | null;
}

async function viewerOf(tx: Tx, user: AuthUser): Promise<Viewer> {
  const me = await employeeOf(tx, user.id);
  return { seeAll: canSeeAllRecruitment(user), employeeId: me?.id ?? null };
}

/** The employee sits on an interview of the application (or of the interview given). */
function onPanelOf(tx: Tx, employeeId: string, interviewIdColumn?: typeof interviews.id) {
  return exists(
    tx
      .select({ one: sql`1` })
      .from(interviewPanel)
      .innerJoin(interviews, eq(interviews.id, interviewPanel.interviewId))
      .where(
        and(
          eq(interviewPanel.employeeId, employeeId),
          interviewIdColumn
            ? eq(interviewPanel.interviewId, interviewIdColumn)
            : eq(interviews.applicationId, jobApplications.id),
        ),
      ),
  );
}

// Jobs

const selectJobs = (tx: Tx) =>
  tx
    .select({
      job: jobOpenings,
      department: { id: departments.id, name: departments.name },
      jobTitle: { id: jobTitles.id, name: jobTitles.name },
      manager: { id: managers.id, firstName: managers.firstName, lastName: managers.lastName },
    })
    .from(jobOpenings)
    .leftJoin(departments, eq(departments.id, jobOpenings.departmentId))
    .leftJoin(jobTitles, eq(jobTitles.id, jobOpenings.jobTitleId))
    .leftJoin(managers, eq(managers.id, jobOpenings.hiringManagerId));

type JobRow = Awaited<ReturnType<typeof selectJobs>>[number];

async function withStageCounts(tx: Tx, rows: JobRow[]): Promise<JobDto[]> {
  const ids = rows.map((r) => r.job.id);
  const counts = ids.length
    ? await tx
        .select({ jobId: jobApplications.jobId, stage: jobApplications.stage, total: count() })
        .from(jobApplications)
        .where(inArray(jobApplications.jobId, ids))
        .groupBy(jobApplications.jobId, jobApplications.stage)
    : [];
  return rows.map(({ job, department, jobTitle, manager }) => ({
    id: job.id,
    title: job.title,
    department: department?.id ? department : null,
    jobTitle: jobTitle?.id ? jobTitle : null,
    hiringManager: manager?.id ? { id: manager.id, name: `${manager.firstName} ${manager.lastName}` } : null,
    location: job.location,
    contractType: job.contractType,
    openings: job.openings,
    description: job.description,
    status: job.status,
    published: job.published,
    stageCounts: Object.fromEntries(counts.filter((c) => c.jobId === job.id).map((c) => [c.stage, Number(c.total)])),
    createdAt: iso(job.createdAt)!,
    version: job.version,
  }));
}

async function findJob(tx: Tx, id: string): Promise<JobDto> {
  const rows = await selectJobs(tx).where(eq(jobOpenings.id, id));
  if (!rows.length) throw new NotFoundException();
  return (await withStageCounts(tx, rows))[0]!;
}

// Candidates

type CandidateRow = typeof candidates.$inferSelect;

async function withApplications(tx: Tx, rows: CandidateRow[]): Promise<CandidateDto[]> {
  const ids = rows.map((r) => r.id);
  const apps = ids.length
    ? await tx
        .select({
          id: jobApplications.id,
          candidateId: jobApplications.candidateId,
          jobId: jobApplications.jobId,
          jobTitle: jobOpenings.title,
          stage: jobApplications.stage,
        })
        .from(jobApplications)
        .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
        .where(inArray(jobApplications.candidateId, ids))
        .orderBy(desc(jobApplications.createdAt))
    : [];
  return rows.map((c) => ({
    id: c.id,
    firstName: c.firstName,
    lastName: c.lastName,
    fullName: `${c.firstName} ${c.lastName}`,
    email: c.email,
    phone: c.phone,
    source: c.source,
    linkedinUrl: c.linkedinUrl,
    notes: c.notes,
    cv: c.cvStorageKey ? { fileName: c.cvFileName!, contentType: c.cvContentType!, size: c.cvSize ?? 0 } : null,
    applications: apps
      .filter((a) => a.candidateId === c.id)
      .map(({ candidateId: _candidateId, ...a }) => a),
    createdAt: iso(c.createdAt)!,
    version: c.version,
  }));
}

// Applications

async function loadApplications(tx: Tx, where: SQL | undefined, viewer: Viewer): Promise<ApplicationDto[]> {
  const rows = await tx
    .select({
      app: jobApplications,
      job: { id: jobOpenings.id, title: jobOpenings.title, hiringManagerId: jobOpenings.hiringManagerId },
      candidate: candidates,
    })
    .from(jobApplications)
    .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
    .innerJoin(candidates, eq(candidates.id, jobApplications.candidateId))
    .where(where)
    .orderBy(desc(jobApplications.updatedAt));
  if (!rows.length) return [];

  const people = await withApplications(tx, [...new Map(rows.map((r) => [r.candidate.id, r.candidate])).values()]);
  const allInterviews = await loadInterviews(
    tx,
    inArray(
      interviews.applicationId,
      rows.map((r) => r.app.id),
    ),
    viewer,
    undefined,
    new Set(rows.filter((r) => r.job.hiringManagerId === viewer.employeeId).map((r) => r.app.id)),
  );

  const sent = await tx
    .select()
    .from(messageLog)
    .where(
      inArray(
        messageLog.applicationId,
        rows.map((r) => r.app.id),
      ),
    )
    .orderBy(desc(messageLog.createdAt));

  return rows.map(({ app, job, candidate }) => {
    const own = allInterviews.filter((i) => i.applicationId === app.id);
    const ratings = own.flatMap((i) => i.panel.map((p) => p.rating)).filter((r): r is number => r != null);
    return {
      id: app.id,
      job: { id: job.id, title: job.title },
      candidate: people.find((p) => p.id === candidate.id)!,
      stage: app.stage,
      source: app.source,
      rejectReason: app.rejectReason,
      offerSalary: app.offerSalary,
      offerStartDate: app.offerStartDate,
      offerStatus: app.offerStatus,
      offerSentAt: iso(app.offerSentAt),
      offerRespondedAt: iso(app.offerRespondedAt),
      notes: app.notes,
      employeeId: app.employeeId,
      interviews: own,
      messages: sent
        .filter((m) => m.applicationId === app.id)
        .map(
          (m): MessageLogDto => ({
            id: m.id,
            key: m.key,
            channel: m.channel,
            recipient: m.recipient,
            subject: m.subject,
            body: m.body,
            status: m.status,
            error: m.error,
            createdAt: iso(m.createdAt)!,
          }),
        ),
      averageRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
      createdAt: iso(app.createdAt)!,
      updatedAt: iso(app.updatedAt)!,
      version: app.version,
    };
  });
}

async function findApplication(tx: Tx, id: string, viewer: Viewer): Promise<ApplicationDto> {
  const [row] = await loadApplications(tx, eq(jobApplications.id, id), viewer);
  if (!row) throw new NotFoundException();
  return row;
}

// Interviews

/**
 * Interviews with their panels. Until a panelist submits their own scorecard they don't see the others',
 * so they judge independently; HR and the job's hiring manager (`managedApps`) always see all.
 */
async function loadInterviews(
  tx: Tx,
  where: SQL | undefined,
  viewer: Viewer,
  limit?: number,
  managedApps = new Set<string>(),
): Promise<InterviewDto[]> {
  const query = tx
    .select({
      interview: interviews,
      firstName: candidates.firstName,
      lastName: candidates.lastName,
      jobTitle: jobOpenings.title,
      hiringManagerId: jobOpenings.hiringManagerId,
    })
    .from(interviews)
    .innerJoin(jobApplications, eq(jobApplications.id, interviews.applicationId))
    .innerJoin(candidates, eq(candidates.id, jobApplications.candidateId))
    .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
    .where(where)
    .orderBy(desc(interviews.scheduledAt));
  const rows = limit ? await query.limit(limit) : await query;
  if (!rows.length) return [];

  const panel = await tx
    .select({
      interviewId: interviewPanel.interviewId,
      employeeId: interviewPanel.employeeId,
      firstName: employees.firstName,
      lastName: employees.lastName,
      rating: interviewPanel.rating,
      recommendation: interviewPanel.recommendation,
      strengths: interviewPanel.strengths,
      concerns: interviewPanel.concerns,
      submittedAt: interviewPanel.submittedAt,
    })
    .from(interviewPanel)
    .innerJoin(employees, eq(employees.id, interviewPanel.employeeId))
    .where(
      inArray(
        interviewPanel.interviewId,
        rows.map((r) => r.interview.id),
      ),
    )
    .orderBy(asc(employees.firstName));

  return rows.map(({ interview, firstName, lastName, jobTitle, hiringManagerId }) => {
    const members = panel.filter((p) => p.interviewId === interview.id);
    const mine = members.find((p) => p.employeeId === viewer.employeeId);
    const seesAll =
      viewer.seeAll ||
      managedApps.has(interview.applicationId) ||
      (!!viewer.employeeId && hiringManagerId === viewer.employeeId) ||
      !!mine?.submittedAt;
    return {
      id: interview.id,
      applicationId: interview.applicationId,
      candidateName: `${firstName} ${lastName}`,
      jobTitle,
      scheduledAt: iso(interview.scheduledAt)!,
      durationMinutes: interview.durationMinutes,
      location: interview.location,
      status: interview.status,
      panel: members.map((p) => {
        const visible = seesAll || p.employeeId === viewer.employeeId;
        return {
          interviewerId: p.employeeId,
          interviewerName: `${p.firstName} ${p.lastName}`,
          mine: p.employeeId === viewer.employeeId,
          rating: visible ? p.rating : null,
          recommendation: visible ? p.recommendation : null,
          strengths: visible ? p.strengths : null,
          concerns: visible ? p.concerns : null,
          submittedAt: iso(p.submittedAt),
        };
      }),
      version: interview.version,
    };
  });
}
