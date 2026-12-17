import { z } from 'zod';
import { MODULE_KEYS, type ModuleKey } from './modules.js';
import { ALL_PERMISSIONS, type Permission } from './permissions.js';

export const LOCALES = ['en', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

/** A company's workspace name: its subdomain, as in `acme.hrms.app`. */
export const workspaceSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Lowercase letters, digits and dashes only');

const email = z.email().trim().toLowerCase().max(254);
const password = z.string().min(10).max(128);
const name = z.string().trim().min(1).max(120);
const permission = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);
const moduleKey = z.enum(MODULE_KEYS as [ModuleKey, ...ModuleKey[]]);
/** The version the client loaded. An update is refused with 409 when someone saved in between. */
const version = z.number().int().min(1);

// Auth

export const signInSchema = z.object({
  /** Omitted for a platform admin. */
  workspace: workspaceSlug.optional(),
  email,
  // Not length-checked: a password set under an older rule must still work.
  password: z.string().min(1).max(256),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: password,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const updatePreferencesSchema = z.object({
  locale: z.enum(LOCALES),
});
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

// Users (inside a company)

export const createUserSchema = z.object({
  name,
  email,
  password,
  roleIds: z.array(z.uuid()).max(20).default([]),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  version,
  name: name.optional(),
  isActive: z.boolean().optional(),
  roleIds: z.array(z.uuid()).max(20).optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// Roles

export const upsertRoleSchema = z.object({
  name,
  description: z.string().trim().max(500).optional(),
  permissions: z.array(permission).max(ALL_PERMISSIONS.length),
});
export type UpsertRoleInput = z.infer<typeof upsertRoleSchema>;

export const updateRoleSchema = upsertRoleSchema.extend({ version });
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

// Company settings (by the company's own admin)

export const updateCompanySchema = z.object({
  version,
  name: name.optional(),
  defaultLocale: z.enum(LOCALES).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

// Company email: how emails to candidates and staff are sent

/** platform: Loma's sender with the company's name; domain: the company's own domain; smtp: the company's own mailbox. */
export const EMAIL_MODES = ['platform', 'domain', 'smtp'] as const;
export type EmailMode = (typeof EMAIL_MODES)[number];

const optionalEmail = z.union([email, z.literal('').transform(() => null)]).nullable().default(null);
const emailText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .default(null);

export const emailSettingsSchema = z
  .object({
    mode: z.enum(EMAIL_MODES),
    /** Shown as the sender, e.g. "Acme Careers". Empty: the company name. */
    senderName: emailText(80),
    /** Where candidates' replies go. */
    replyTo: optionalEmail,
    /** domain mode: e.g. acme.com, and the part before @ (careers → careers@acme.com). */
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/)
      .or(z.literal('').transform(() => null))
      .nullable()
      .default(null),
    fromLocal: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9._-]{1,40}$/)
      .default('careers'),
    smtpHost: emailText(200),
    smtpPort: z.coerce.number().int().min(1).max(65535).nullable().default(null),
    /** true: TLS from the start (port 465); false: STARTTLS (587). */
    smtpSecure: z.boolean().default(false),
    smtpUser: emailText(200),
    /** Empty keeps the saved password. */
    smtpPassword: z.string().max(500).optional(),
    smtpFrom: optionalEmail,
    /** null when nothing was saved yet. */
    version: version.nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'domain' && !v.domain) ctx.addIssue({ code: 'custom', path: ['domain'], message: 'required' });
    if (v.mode === 'smtp') {
      for (const key of ['smtpHost', 'smtpPort', 'smtpUser', 'smtpFrom'] as const) {
        if (!v[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required' });
      }
    }
  });
export type EmailSettingsInput = z.input<typeof emailSettingsSchema>;
export type EmailSettingsValues = z.output<typeof emailSettingsSchema>;

export const testEmailSchema = z.object({ to: email });
export type TestEmailInput = z.infer<typeof testEmailSchema>;

// Platform (by the product owner)

export const createCompanySchema = z.object({
  name,
  slug: workspaceSlug,
  modules: z.array(moduleKey).default([]),
  defaultLocale: z.enum(LOCALES).default('en'),
  admin: z.object({ name, email, password }),
});
export type CreateCompanyInput = z.infer<typeof createCompanySchema>;

export const updateCompanyPlatformSchema = z.object({
  version,
  name: name.optional(),
  status: z.enum(['active', 'suspended']).optional(),
  modules: z.array(moduleKey).optional(),
});
export type UpdateCompanyPlatformInput = z.infer<typeof updateCompanyPlatformSchema>;

// Lists

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

/** An admin setting another user's password (they are then signed out everywhere). */
export const setUserPasswordSchema = z.object({ password });
export type SetUserPasswordInput = z.infer<typeof setUserPasswordSchema>;

export const auditQuerySchema = listQuerySchema.extend({
  entityType: z.string().trim().max(60).optional(),
  actorUserId: z.uuid().optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

/** A route's `:id`. */
export const idParam = z.uuid();

// Organization: departments and job titles

export const orgUnitSchema = z.object({ name });
export type OrgUnitInput = z.infer<typeof orgUnitSchema>;

export const updateOrgUnitSchema = orgUnitSchema.extend({ version });
export type UpdateOrgUnitInput = z.infer<typeof updateOrgUnitSchema>;

// Employees

export const CONTRACT_TYPES = ['full_time', 'part_time', 'contract', 'intern'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const EMPLOYEE_STATUSES = ['active', 'on_leave', 'terminated'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const GENDERS = ['male', 'female'] as const;
export type Gender = (typeof GENDERS)[number];

/** A calendar date, `YYYY-MM-DD`. */
const day = z.iso.date();
/** Optional text: an empty string from a form means "no value". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();
const optionalId = z
  .union([z.uuid(), z.literal('')])
  .transform((value) => value || null)
  .nullable()
  .optional();
const optionalDay = z
  .union([day, z.literal('')])
  .transform((value) => value || null)
  .nullable()
  .optional();

const employeeFields = {
  employeeNo: z.string().trim().min(1).max(40),
  firstName: name,
  lastName: name,
  workEmail: z
    .union([email, z.literal('')])
    .transform((value) => value || null)
    .nullable()
    .optional(),
  phone: optionalText(40),
  gender: z
    .union([z.enum(GENDERS), z.literal('')])
    .transform((value) => value || null)
    .nullable()
    .optional(),
  birthDate: optionalDay,
  nationalId: optionalText(40),
  address: optionalText(500),
  departmentId: optionalId,
  jobTitleId: optionalId,
  managerId: optionalId,
  /** The sign-in account of this employee, so they can see their own file. */
  userId: optionalId,
  hireDate: day,
  contractType: z.enum(CONTRACT_TYPES),
  status: z.enum(EMPLOYEE_STATUSES),
  terminationDate: optionalDay,
  notes: optionalText(2000),
};

/**
 * A sign-in account made together with the employee file. The password is generated and shown to HR
 * once. With no roles, the company's "Employee" role is given; choosing roles needs `core.users.manage`.
 */
export const employeeAccountSchema = z.object({
  /** Left out: the employee's work email. */
  email: email.optional(),
  roleIds: z.array(z.uuid()).max(20).default([]),
});
export type EmployeeAccountInput = z.infer<typeof employeeAccountSchema>;

export const createEmployeeSchema = z.object({ ...employeeFields, account: employeeAccountSchema.optional() });
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = z.object(employeeFields).partial().extend({ version });
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const employeeQuerySchema = listQuerySchema.extend({
  departmentId: z.uuid().optional(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
});
export type EmployeeQuery = z.infer<typeof employeeQuerySchema>;

// Leave

export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const leaveTypeSchema = z.object({
  name,
  /** Days granted each calendar year. */
  daysPerYear: z.number().min(0).max(365),
  paid: z.boolean(),
  /** A supporting document (e.g. a sick note) is needed before approval. */
  requiresDocument: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type LeaveTypeInput = z.infer<typeof leaveTypeSchema>;

export const updateLeaveTypeSchema = leaveTypeSchema.partial().extend({ version });
export type UpdateLeaveTypeInput = z.infer<typeof updateLeaveTypeSchema>;

export const holidaySchema = z.object({ date: day, name });
export type HolidayInput = z.infer<typeof holidaySchema>;

export const leaveRequestSchema = z
  .object({
    leaveTypeId: z.uuid(),
    startDate: day,
    endDate: day,
    reason: optionalText(1000),
  })
  .refine((value) => value.endDate >= value.startDate, {
    message: 'The end date is before the start date',
    path: ['endDate'],
  });
export type LeaveRequestInput = z.infer<typeof leaveRequestSchema>;

export const leaveDecisionSchema = z.object({
  version,
  decision: z.enum(['approved', 'rejected']),
  note: optionalText(1000),
});
export type LeaveDecisionInput = z.infer<typeof leaveDecisionSchema>;

export const leaveQuerySchema = listQuerySchema.extend({
  /** team: requests the signed-in user approves as a manager; all: every request (HR). */
  scope: z.enum(['team', 'all']).default('team'),
  status: z.enum(LEAVE_STATUSES).optional(),
});
export type LeaveQuery = z.infer<typeof leaveQuerySchema>;

export const holidayQuerySchema = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

// Attendance

/** A time of day, `HH:MM` (24-hour), in the company's time zone. */
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

export const shiftSchema = z.object({
  name,
  startTime: timeOfDay,
  endTime: timeOfDay,
  /** Minutes after the start before an arrival counts as late. */
  graceMinutes: z.number().int().min(0).max(240).default(15),
  isDefault: z.boolean().default(false),
  /** Employees who work this shift; others work the default shift. */
  employeeIds: z.array(z.uuid()).max(1000).default([]),
});
export type ShiftInput = z.infer<typeof shiftSchema>;

export const updateShiftSchema = shiftSchema.partial().extend({ version });
export type UpdateShiftInput = z.infer<typeof updateShiftSchema>;

export const attendanceMonthQuerySchema = z.object({ month });
export type AttendanceMonthQuery = z.infer<typeof attendanceMonthQuerySchema>;

export const attendanceDayQuerySchema = z.object({
  date: day,
  scope: z.enum(['team', 'all']).default('team'),
  departmentId: z.uuid().optional(),
});
export type AttendanceDayQuery = z.infer<typeof attendanceDayQuerySchema>;

export const attendanceSummaryQuerySchema = z.object({
  month,
  scope: z.enum(['team', 'all']).default('team'),
  departmentId: z.uuid().optional(),
});
export type AttendanceSummaryQuery = z.infer<typeof attendanceSummaryQuerySchema>;

/** A manager's or HR's correction of one employee's day. Empty times clear the record. */
export const correctAttendanceSchema = z.object({
  employeeId: z.uuid(),
  date: day,
  clockIn: z.union([timeOfDay, z.literal('')]).transform((value) => value || null),
  clockOut: z.union([timeOfDay, z.literal('')]).transform((value) => value || null),
  note: optionalText(500),
});
export type CorrectAttendanceInput = z.infer<typeof correctAttendanceSchema>;

export const clockSchema = z.object({ note: optionalText(500) });
export type ClockInput = z.infer<typeof clockSchema>;

// Timesheet

/** Hours a working day is expected to log, until companies can set their own. */
export const TIMESHEET_DAILY_HOURS = 8;

export const timesheetNamedSchema = z.object({
  name,
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  isActive: z.boolean().default(true),
});
export type TimesheetNamedInput = z.infer<typeof timesheetNamedSchema>;

export const updateTimesheetNamedSchema = timesheetNamedSchema.partial().extend({ version });
export type UpdateTimesheetNamedInput = z.infer<typeof updateTimesheetNamedSchema>;

const allocation = z
  .object({ employeeId: z.uuid(), startDate: day, endDate: optionalDay })
  .refine((a) => !a.endDate || a.endDate >= a.startDate, { message: 'The end is before the start', path: ['endDate'] });

export const projectSchema = z.object({
  name,
  code: optionalText(40),
  customer: optionalText(120),
  typeId: optionalId,
  /** Hours sold or planned; reports compare logged hours with it. */
  budgetHours: z.number().min(0).max(1_000_000).nullable().optional(),
  /** Anyone may log on it; otherwise only its allocated employees, during their allocation. */
  openToAll: z.boolean().default(true),
  isActive: z.boolean().default(true),
  allocations: z.array(allocation).max(500).default([]),
});
export type ProjectInput = z.infer<typeof projectSchema>;

export const updateProjectSchema = projectSchema.partial().extend({ version });
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const timesheetRangeSchema = z
  .object({ from: day, to: day })
  .refine((r) => r.to >= r.from, { message: 'The end is before the start', path: ['to'] })
  .refine((r) => Date.parse(r.to) - Date.parse(r.from) <= 92 * 86_400_000, {
    message: 'At most three months at a time',
    path: ['to'],
  });
export type TimesheetRange = z.infer<typeof timesheetRangeSchema>;

export const timesheetReportQuerySchema = z.object({
  from: day,
  to: day,
  scope: z.enum(['team', 'all']).default('team'),
  departmentId: z.uuid().optional(),
  projectId: z.uuid().optional(),
});
export type TimesheetReportQuery = z.infer<typeof timesheetReportQuerySchema>;

export const employeeEntriesQuerySchema = z.object({ employeeId: z.uuid(), from: day, to: day });
export type EmployeeEntriesQuery = z.infer<typeof employeeEntriesQuerySchema>;

export const timesheetEntrySchema = z.object({
  projectId: z.uuid(),
  activityId: optionalId,
  hours: z.number().gt(0).max(24),
  comment: optionalText(500),
});
export type TimesheetEntryInput = z.infer<typeof timesheetEntrySchema>;

/** Replaces the signed-in employee's entries for one day. */
export const saveDaySchema = z
  .object({ date: day, entries: z.array(timesheetEntrySchema).max(30) })
  .refine((d) => d.entries.reduce((sum, e) => sum + e.hours, 0) <= 24, {
    message: 'A day has 24 hours at most',
    path: ['entries'],
  });
export type SaveDayInput = z.infer<typeof saveDaySchema>;

// Recruitment

export const JOB_STATUSES = ['draft', 'open', 'on_hold', 'closed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Where a candidate is for one job. `hired`, `rejected` and `withdrawn` end the application. */
export const APPLICATION_STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected', 'withdrawn'] as const;
export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

export const INTERVIEW_STATUSES = ['scheduled', 'completed', 'cancelled'] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const RECOMMENDATIONS = ['strong_yes', 'yes', 'no', 'strong_no'] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];

export const jobSchema = z.object({
  title: name,
  departmentId: optionalId,
  jobTitleId: optionalId,
  /** The employee who decides; they see the job's pipeline. */
  hiringManagerId: optionalId,
  location: optionalText(120),
  contractType: z.enum(CONTRACT_TYPES),
  /** How many people to hire. */
  openings: z.number().int().min(1).max(500).default(1),
  description: optionalText(10_000),
  status: z.enum(JOB_STATUSES).default('open'),
  /** Listed on the company's public careers page (and its feed) while open. */
  published: z.boolean().default(false),
});
export type JobInput = z.infer<typeof jobSchema>;

export const updateJobSchema = jobSchema.partial().extend({ version });
export type UpdateJobInput = z.infer<typeof updateJobSchema>;

export const jobQuerySchema = z.object({ status: z.enum(JOB_STATUSES).optional() });
export type JobQuery = z.infer<typeof jobQuerySchema>;

export const candidateSchema = z.object({
  firstName: name,
  lastName: name,
  email,
  phone: optionalText(40),
  /** Where they came from: referral, LinkedIn, careers page… */
  source: optionalText(80),
  linkedinUrl: optionalText(300),
  notes: optionalText(5000),
  /** Apply to these jobs on creation. */
  jobIds: z.array(z.uuid()).max(20).default([]),
});
export type CandidateInput = z.infer<typeof candidateSchema>;

export const updateCandidateSchema = candidateSchema.omit({ jobIds: true }).partial().extend({ version });
export type UpdateCandidateInput = z.infer<typeof updateCandidateSchema>;

/** Folds a duplicate candidate into another; the duplicate's applications, messages and CV move over. */
export const mergeCandidateSchema = z.object({ intoId: z.uuid() });
export type MergeCandidateInput = z.infer<typeof mergeCandidateSchema>;

export const candidateQuerySchema = listQuerySchema.extend({ jobId: z.uuid().optional() });
export type CandidateQuery = z.infer<typeof candidateQuerySchema>;

export const applicationSchema = z.object({ jobId: z.uuid(), candidateId: z.uuid() });
export type ApplicationInput = z.infer<typeof applicationSchema>;

export const updateApplicationSchema = z.object({
  stage: z.enum(APPLICATION_STAGES).exclude(['hired']).optional(),
  rejectReason: optionalText(1000),
  offerSalary: z.number().min(0).max(100_000_000).nullable().optional(),
  offerStartDate: optionalDay,
  notes: optionalText(5000),
  version,
});
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;

/** Turning an accepted offer into an employee; names, email and phone come from the candidate. */
export const hireSchema = z.object({
  employeeNo: z.string().trim().min(1).max(40),
  departmentId: optionalId,
  jobTitleId: optionalId,
  managerId: optionalId,
  hireDate: day,
  contractType: z.enum(CONTRACT_TYPES),
  /** The new employee's work email; a login with that email is linked to the file. */
  workEmail: z.union([email, z.literal('')]).transform((value) => value || null).nullable().optional(),
  version,
});
export type HireInput = z.infer<typeof hireSchema>;

export const interviewSchema = z.object({
  applicationId: z.uuid(),
  /** ISO instant. */
  scheduledAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().min(5).max(480).default(60),
  /** Room, address or meeting link. */
  location: optionalText(300),
  interviewerIds: z.array(z.uuid()).min(1).max(10),
});
export type InterviewInput = z.infer<typeof interviewSchema>;

export const updateInterviewSchema = interviewSchema
  .omit({ applicationId: true })
  .partial()
  .extend({ status: z.enum(INTERVIEW_STATUSES).optional(), version });
export type UpdateInterviewInput = z.infer<typeof updateInterviewSchema>;

export const scorecardSchema = z.object({
  rating: z.number().int().min(1).max(5),
  recommendation: z.enum(RECOMMENDATIONS),
  strengths: optionalText(3000),
  concerns: optionalText(3000),
});
export type ScorecardInput = z.infer<typeof scorecardSchema>;

/** Where an application came from; `?source=` on the careers link sets it. */
export const APPLICATION_SOURCES = ['careers', 'linkedin', 'website', 'referral', 'manual', 'other'] as const;
export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];

export const OFFER_STATUSES = ['sent', 'accepted', 'declined'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

/** A candidate applying on the public careers page (multipart text fields, CV as the `cv` file). */
export const publicApplySchema = z.object({
  firstName: name,
  lastName: name,
  email,
  phone: optionalText(40),
  linkedinUrl: optionalText(300),
  source: z.enum(APPLICATION_SOURCES).catch('careers').default('careers'),
  /** The candidate agreed to the company keeping their data for recruiting. */
  consent: z.literal('true'),
});
export type PublicApplyInput = z.infer<typeof publicApplySchema>;

export const sendOfferSchema = z.object({ version });
export type SendOfferInput = z.infer<typeof sendOfferSchema>;

export const offerResponseSchema = z.object({ decision: z.enum(['accept', 'decline']) });
export type OfferResponseInput = z.infer<typeof offerResponseSchema>;

/** Messages sent to candidates on their own, from a template per company. */
export const MESSAGE_KEYS = ['application_received', 'interview_invite', 'rejection', 'offer'] as const;
export type MessageKey = (typeof MESSAGE_KEYS)[number];
export const MESSAGE_CHANNELS = ['email', 'sms'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
/** Words a template may use, replaced when it is sent: `{{candidateName}}`. */
export const MESSAGE_PLACEHOLDERS = [
  'candidateName',
  'jobTitle',
  'companyName',
  'interviewTime',
  'interviewLocation',
  'offerLink',
  'offerSalary',
  'offerStartDate',
] as const;

export const messageTemplateSchema = z.object({
  subject: optionalText(200),
  body: z.string().trim().min(1).max(5000),
  enabled: z.boolean(),
  /** Null when the company still uses the built-in template. */
  version: z.number().int().min(1).nullable(),
});
export type MessageTemplateInput = z.infer<typeof messageTemplateSchema>;

// Employee documents

export const DOCUMENT_CATEGORIES = [
  'contract',
  'national_id',
  'passport',
  'residence_permit',
  'certificate',
  'medical',
  'other',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/** Sent as multipart fields beside the file, so every value arrives as text. */
export const employeeDocumentSchema = z.object({
  employeeId: z.uuid(),
  category: z.enum(DOCUMENT_CATEGORIES),
  title: name,
  issueDate: optionalDay,
  /** Documents expiring soon are listed so HR renews them in time. */
  expiryDate: optionalDay,
  notes: optionalText(2000),
});
export type EmployeeDocumentInput = z.infer<typeof employeeDocumentSchema>;

export const updateEmployeeDocumentSchema = employeeDocumentSchema.omit({ employeeId: true }).partial().extend({ version });
export type UpdateEmployeeDocumentInput = z.infer<typeof updateEmployeeDocumentSchema>;

export const documentQuerySchema = listQuerySchema.extend({
  employeeId: z.uuid().optional(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  /** Only documents expiring within this many days, already expired included. */
  expiringWithinDays: z.coerce.number().int().min(0).max(365).optional(),
});
export type DocumentQuery = z.infer<typeof documentQuerySchema>;

// Onboarding and offboarding checklists

export const CHECKLIST_KINDS = ['onboarding', 'offboarding'] as const;
export type ChecklistKind = (typeof CHECKLIST_KINDS)[number];

/** Who does a task: HR, the employee's manager, or the employee. */
export const TASK_ASSIGNEES = ['hr', 'manager', 'employee'] as const;
export type TaskAssignee = (typeof TASK_ASSIGNEES)[number];

const templateTask = z.object({
  title: z.string().trim().min(1).max(200),
  assignee: z.enum(TASK_ASSIGNEES),
  /** Due this many days after the checklist's start date (negative: before it). */
  dueDays: z.number().int().min(-90).max(365),
});
export type TemplateTask = z.infer<typeof templateTask>;

export const checklistTemplateSchema = z.object({
  name,
  kind: z.enum(CHECKLIST_KINDS),
  /** Started by itself: onboarding when a candidate is hired. */
  isDefault: z.boolean().default(false),
  tasks: z.array(templateTask).min(1).max(100),
});
export type ChecklistTemplateInput = z.infer<typeof checklistTemplateSchema>;

export const updateChecklistTemplateSchema = checklistTemplateSchema.partial().extend({ version });
export type UpdateChecklistTemplateInput = z.infer<typeof updateChecklistTemplateSchema>;

export const startChecklistSchema = z.object({ employeeId: z.uuid(), templateId: z.uuid(), startDate: day });
export type StartChecklistInput = z.infer<typeof startChecklistSchema>;

export const checklistQuerySchema = z.object({
  kind: z.enum(CHECKLIST_KINDS).optional(),
  status: z.enum(['open', 'completed']).optional(),
});
export type ChecklistQuery = z.infer<typeof checklistQuerySchema>;

export const checklistTaskSchema = z.object({ done: z.boolean() });
export type ChecklistTaskInput = z.infer<typeof checklistTaskSchema>;

// Payroll

const money = z.number().min(0).max(100_000_000);
const percent = z.number().min(0).max(100);

export const taxBracketSchema = z.object({
  /** Upper bound of annual taxable income for this rate; null for the last bracket. */
  upTo: z.number().positive().nullable(),
  rate: percent,
});
export type TaxBracket = z.infer<typeof taxBracketSchema>;

export const payrollSettingsSchema = z.object({
  currency: z.string().trim().toUpperCase().length(3),
  /** A day's pay is the basic salary divided by this (30 under Egyptian labour law). */
  daysPerMonth: z.number().int().min(20).max(31),
  employeeInsuranceRate: percent,
  employerInsuranceRate: percent,
  /** Monthly insurable salary is clamped between these. */
  insurableMin: money.nullable(),
  insurableMax: money.nullable(),
  /** Annual amount free of income tax. */
  personalExemption: money,
  taxBrackets: z.array(taxBracketSchema).max(20),
  /** Deduct a day's pay for each working day without attendance (needs the attendance module). */
  deductAbsence: z.boolean(),
  /** Deduct late minutes at the per-minute rate (8-hour day). */
  deductLateness: z.boolean(),
  /** Omitted the first time the settings are saved. */
  version: version.optional(),
});
export type PayrollSettingsInput = z.infer<typeof payrollSettingsSchema>;

export const PAY_COMPONENT_KINDS = ['earning', 'deduction'] as const;
export type PayComponentKind = (typeof PAY_COMPONENT_KINDS)[number];

export const payComponentSchema = z.object({
  name,
  kind: z.enum(PAY_COMPONENT_KINDS),
  /** Earnings: counted in taxable income. */
  taxable: z.boolean().default(true),
  /** Earnings: counted in the insurable salary. */
  insurable: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type PayComponentInput = z.infer<typeof payComponentSchema>;

export const updatePayComponentSchema = payComponentSchema.partial().extend({ version });
export type UpdatePayComponentInput = z.infer<typeof updatePayComponentSchema>;

export const PAYMENT_METHODS = ['bank', 'cash'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const employeeSalarySchema = z.object({
  basicSalary: money,
  paymentMethod: z.enum(PAYMENT_METHODS),
  bankName: optionalText(120),
  /** Account number or IBAN. */
  bankAccount: optionalText(60),
  /** Recurring monthly allowances and deductions. */
  items: z.array(z.object({ componentId: z.uuid(), amount: money })).max(50).default([]),
  version: version.optional(),
});
export type EmployeeSalaryInput = z.infer<typeof employeeSalarySchema>;

export const payrollRunSchema = z.object({ month });
export type PayrollRunInput = z.infer<typeof payrollRunSchema>;

export const PAYROLL_RUN_STATUSES = ['draft', 'approved', 'paid'] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

export const payrollRunActionSchema = z.object({
  action: z.enum(['recalculate', 'approve', 'reopen', 'paid']),
  version,
});
export type PayrollRunAction = z.infer<typeof payrollRunActionSchema>;

/** A one-off line for one month: bonus, commission, penalty, advance… */
export const payrollAdjustmentSchema = z.object({
  employeeId: z.uuid(),
  kind: z.enum(PAY_COMPONENT_KINDS),
  name: z.string().trim().min(1).max(120),
  amount: money.refine((n) => n > 0, 'Must be more than 0'),
  taxable: z.boolean().default(true),
});
export type PayrollAdjustmentInput = z.infer<typeof payrollAdjustmentSchema>;

// Self-service requests: HR letters, loans and advances, expense claims

export const REQUEST_TYPES = ['letter', 'loan', 'expense'] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const LETTER_TYPES = ['salary_certificate', 'experience', 'embassy', 'other'] as const;
export type LetterType = (typeof LETTER_TYPES)[number];

export const EXPENSE_CATEGORIES = ['travel', 'transport', 'meals', 'accommodation', 'supplies', 'training', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const positiveMoney = z.number().gt(0).max(100_000_000);

export const expenseLineSchema = z.object({
  date: day,
  category: z.enum(EXPENSE_CATEGORIES),
  description: z.string().trim().min(1).max(200),
  amount: positiveMoney,
});
export type ExpenseLineInput = z.infer<typeof expenseLineSchema>;

export const employeeRequestSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('letter'),
    letterType: z.enum(LETTER_TYPES),
    /** "To whom it may concern" when empty. */
    addressedTo: optionalText(200),
    /** Show the monthly gross salary in the letter. */
    includeSalary: z.boolean().default(false),
    note: optionalText(1000),
  }),
  z.object({
    type: z.literal('loan'),
    amount: positiveMoney,
    /** Repaid in this many equal monthly payroll deductions; 1 is a salary advance. */
    installments: z.number().int().min(1).max(60),
    /** The first payroll month it is deducted from. */
    startMonth: month,
    note: optionalText(1000),
  }),
  z.object({
    type: z.literal('expense'),
    lines: z.array(expenseLineSchema).min(1).max(50),
    note: optionalText(1000),
  }),
]);
export type EmployeeRequestInput = z.infer<typeof employeeRequestSchema>;

export const requestQuerySchema = z.object({
  type: z.enum(REQUEST_TYPES).optional(),
  status: z.enum(LEAVE_STATUSES).optional(),
});
export type RequestQuery = z.infer<typeof requestQuerySchema>;

export const requestDecisionSchema = z.object({ approve: z.boolean(), note: optionalText(1000) });
export type RequestDecisionInput = z.infer<typeof requestDecisionSchema>;

// Performance

export const REVIEW_CYCLE_STATUSES = ['draft', 'active', 'closed'] as const;
export type ReviewCycleStatus = (typeof REVIEW_CYCLE_STATUSES)[number];
/** Where a review is: waiting for the employee, then for the reviewer (their manager), then done. */
export const REVIEW_STATUSES = ['self_review', 'manager_review', 'completed'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const GOAL_STATUSES = ['not_started', 'on_track', 'at_risk', 'done', 'cancelled'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export const RATINGS = [1, 2, 3, 4, 5] as const;

const reviewCycleFields = z.object({
  name,
  /** The period being reviewed. */
  startDate: day,
  endDate: day,
  /** When reviews should be finished. */
  dueDate: day,
  /** Employees rate themselves before their manager does. */
  selfReview: z.boolean().default(true),
});
export const reviewCycleSchema = reviewCycleFields.refine((v) => v.endDate >= v.startDate, {
  path: ['endDate'],
  message: 'Ends before it starts',
});
export type ReviewCycleInput = z.infer<typeof reviewCycleSchema>;
export const updateReviewCycleSchema = reviewCycleFields.partial().extend({ version });
export type UpdateReviewCycleInput = z.infer<typeof updateReviewCycleSchema>;
export const reviewCycleActionSchema = z.object({ action: z.enum(['launch', 'close', 'reopen']), version });
export type ReviewCycleActionInput = z.infer<typeof reviewCycleActionSchema>;

/** The self or manager part of a review. `submit: false` saves a draft. */
export const reviewPartSchema = z.object({
  rating: z.number().int().min(1).max(5).nullable(),
  strengths: optionalText(4000),
  improvements: optionalText(4000),
  submit: z.boolean(),
  version,
});
export type ReviewPartInput = z.infer<typeof reviewPartSchema>;

export const reviewQuerySchema = z.object({
  cycleId: z.uuid().optional(),
  /** team: reviews where I am the reviewer; all: everyone (needs performance.reviews.view). */
  scope: z.enum(['team', 'all']).default('team'),
  status: z.enum(REVIEW_STATUSES).optional(),
});
export type ReviewQuery = z.infer<typeof reviewQuerySchema>;

const goalFields = z.object({
  title: z.string().trim().min(1).max(200),
  description: optionalText(2000),
  cycleId: z.uuid().nullable().default(null),
  /** Share of the employee's goals, in percent. */
  weight: z.number().int().min(0).max(100).default(0),
  dueDate: day.nullable().default(null),
});
export const goalSchema = goalFields.extend({
  /** Left out: the signed-in employee's own goal. */
  employeeId: z.uuid().optional(),
});
export type GoalInput = z.infer<typeof goalSchema>;
export const updateGoalSchema = goalFields.partial().extend({
  progress: z.number().int().min(0).max(100).optional(),
  status: z.enum(GOAL_STATUSES).optional(),
  version,
});
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export const goalQuerySchema = z.object({ employeeId: z.uuid().optional(), cycleId: z.uuid().optional() });
export type GoalQuery = z.infer<typeof goalQuerySchema>;
