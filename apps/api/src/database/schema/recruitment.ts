import type { ApplicationStage, ContractType, InterviewStatus, JobStatus, Recommendation } from '@hrms/shared';
import {
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, id, stamps, tenantIsolation } from './columns.js';
import { companies } from './core.js';
import { departments, employees, jobTitles } from './employees.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

/** A position the company is hiring for. */
export const jobOpenings = pgTable(
  'job_openings',
  {
    id: id(),
    companyId: companyId(),
    title: text('title').notNull(),
    departmentId: uuid('department_id'),
    jobTitleId: uuid('job_title_id'),
    hiringManagerId: uuid('hiring_manager_id'),
    location: text('location'),
    contractType: text('contract_type').$type<ContractType>().notNull(),
    openings: integer('openings').notNull().default(1),
    description: text('description'),
    status: text('status').$type<JobStatus>().notNull().default('open'),
    ...stamps(),
  },
  (t) => [
    unique('job_openings_id_company_key').on(t.id, t.companyId),
    foreignKey({
      name: 'job_openings_department_fk',
      columns: [t.departmentId, t.companyId],
      foreignColumns: [departments.id, departments.companyId],
    }),
    foreignKey({
      name: 'job_openings_job_title_fk',
      columns: [t.jobTitleId, t.companyId],
      foreignColumns: [jobTitles.id, jobTitles.companyId],
    }),
    foreignKey({
      name: 'job_openings_manager_fk',
      columns: [t.hiringManagerId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }),
    index('job_openings_company_status_idx').on(t.companyId, t.status),
    tenantIsolation('job_openings'),
  ],
).enableRLS();

/** A person who applied or was sourced; one record however many jobs they apply to. */
export const candidates = pgTable(
  'candidates',
  {
    id: id(),
    companyId: companyId(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    source: text('source'),
    linkedinUrl: text('linkedin_url'),
    notes: text('notes'),
    cvFileName: text('cv_file_name'),
    cvContentType: text('cv_content_type'),
    cvSize: integer('cv_size'),
    cvStorageKey: text('cv_storage_key'),
    ...stamps(),
  },
  (t) => [
    unique('candidates_company_email_key').on(t.companyId, t.email),
    unique('candidates_id_company_key').on(t.id, t.companyId),
    tenantIsolation('candidates'),
  ],
).enableRLS();

/** A candidate in one job's pipeline. */
export const jobApplications = pgTable(
  'job_applications',
  {
    id: id(),
    companyId: companyId(),
    jobId: uuid('job_id').notNull(),
    candidateId: uuid('candidate_id').notNull(),
    stage: text('stage').$type<ApplicationStage>().notNull().default('applied'),
    rejectReason: text('reject_reason'),
    offerSalary: numeric('offer_salary', { precision: 12, scale: 2, mode: 'number' }),
    offerStartDate: date('offer_start_date'),
    notes: text('notes'),
    /** The employee created on hire. */
    employeeId: uuid('employee_id'),
    ...stamps(),
  },
  (t) => [
    unique('job_applications_job_candidate_key').on(t.jobId, t.candidateId),
    unique('job_applications_id_company_key').on(t.id, t.companyId),
    foreignKey({
      name: 'job_applications_job_fk',
      columns: [t.jobId, t.companyId],
      foreignColumns: [jobOpenings.id, jobOpenings.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'job_applications_candidate_fk',
      columns: [t.candidateId, t.companyId],
      foreignColumns: [candidates.id, candidates.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'job_applications_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }),
    index('job_applications_candidate_idx').on(t.candidateId),
    tenantIsolation('job_applications'),
  ],
).enableRLS();

export const interviews = pgTable(
  'interviews',
  {
    id: id(),
    companyId: companyId(),
    applicationId: uuid('application_id').notNull(),
    scheduledAt: at('scheduled_at').notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(60),
    location: text('location'),
    status: text('status').$type<InterviewStatus>().notNull().default('scheduled'),
    ...stamps(),
  },
  (t) => [
    unique('interviews_id_company_key').on(t.id, t.companyId),
    foreignKey({
      name: 'interviews_application_fk',
      columns: [t.applicationId, t.companyId],
      foreignColumns: [jobApplications.id, jobApplications.companyId],
    }).onDelete('cascade'),
    index('interviews_application_idx').on(t.applicationId),
    tenantIsolation('interviews'),
  ],
).enableRLS();

/** Who sits on an interview, and their scorecard once submitted. */
export const interviewPanel = pgTable(
  'interview_panel',
  {
    companyId: companyId(),
    interviewId: uuid('interview_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    rating: integer('rating'),
    recommendation: text('recommendation').$type<Recommendation>(),
    strengths: text('strengths'),
    concerns: text('concerns'),
    submittedAt: at('submitted_at'),
  },
  (t) => [
    primaryKey({ name: 'interview_panel_pk', columns: [t.interviewId, t.employeeId] }),
    foreignKey({
      name: 'interview_panel_interview_fk',
      columns: [t.interviewId, t.companyId],
      foreignColumns: [interviews.id, interviews.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'interview_panel_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    index('interview_panel_employee_idx').on(t.employeeId),
    tenantIsolation('interview_panel'),
  ],
).enableRLS();
