import type { ModuleKey } from './modules.js';
import type { Permission } from './permissions.js';
import type {
  ApplicationSource,
  EmailMode,
  ApplicationStage,
  ChecklistKind,
  ContractType,
  DocumentCategory,
  ExpenseCategory,
  EmployeeStatus,
  Gender,
  GoalStatus,
  InterviewStatus,
  JobStatus,
  LetterType,
  LeaveStatus,
  Locale,
  MessageChannel,
  MessageKey,
  OfferStatus,
  PayComponentKind,
  PaymentMethod,
  PayrollRunStatus,
  TaxBracket,
  Recommendation,
  RequestType,
  ReviewCycleStatus,
  ReviewStatus,
  TaskAssignee,
} from './schemas.js';

/** What `GET /me` answers: everything the web app needs to build the shell. */
export interface Me {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  isPlatformAdmin: boolean;
  /** Null for a platform admin. */
  company: {
    id: string;
    slug: string;
    name: string;
    modules: ModuleKey[];
  } | null;
  permissions: Permission[];
  /** The account is linked to an employee file: self-service pages (my leave, timesheet…) apply. */
  hasEmployee: boolean;
  /** Someone reports to this user's employee file: team pages (approvals, team reviews…) apply. */
  isManager: boolean;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RoleDto {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  permissions: Permission[];
  isSystem: boolean;
  userCount: number;
  version: number;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  lastSignInAt: string | null;
  createdAt: string;
  roles: { id: string; name: string }[];
  /** The employee file this login is linked to; null for admins and other non-employee logins. */
  employee: { id: string; name: string } | null;
  version: number;
}

export interface DnsRecordDto {
  type: string;
  name: string;
  value: string;
  priority: number | null;
  status: string | null;
}

export type DomainStatus = 'not_started' | 'pending' | 'verified' | 'failed';

export interface EmailSettingsDto {
  mode: EmailMode;
  senderName: string | null;
  replyTo: string | null;
  domain: string | null;
  fromLocal: string;
  domainStatus: DomainStatus | null;
  /** DNS records the company adds at its domain provider. */
  dnsRecords: DnsRecordDto[];
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean;
  smtpUser: string | null;
  smtpPasswordSet: boolean;
  smtpFrom: string | null;
  /** What recipients see as the sender with the saved settings, e.g. `Acme Careers <careers@acme.com>`. */
  sendsAs: string;
  /** Whether the server can register domains (Resend key) and keep mailbox passwords (EMAIL_SECRET). */
  domainAvailable: boolean;
  smtpAvailable: boolean;
  /** Whether emails go out at all with these settings (else they're logged as skipped). */
  ready: boolean;
  version: number | null;
}

export interface TestEmailResultDto {
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
}

export interface CompanyDto {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  modules: ModuleKey[];
  defaultLocale: Locale;
  timezone: string;
  userCount: number;
  createdAt: string;
  version: number;
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; name: string } | null;
  changes: Record<string, unknown> | null;
  createdAt: string;
}

/** A department or a job title. */
export interface OrgUnitDto {
  id: string;
  name: string;
  employeeCount: number;
  version: number;
}

export interface EmployeeDto {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullName: string;
  workEmail: string | null;
  phone: string | null;
  gender: Gender | null;
  birthDate: string | null;
  nationalId: string | null;
  address: string | null;
  department: { id: string; name: string } | null;
  jobTitle: { id: string; name: string } | null;
  manager: { id: string; name: string } | null;
  user: { id: string; name: string; email: string } | null;
  hireDate: string;
  contractType: ContractType;
  status: EmployeeStatus;
  terminationDate: string | null;
  notes: string | null;
  createdAt: string;
  version: number;
}

/** One person on the org chart; the web app builds the tree from `managerId`. */
/**
 * What creating an employee (or their account) answers. `login` holds the generated password, shown
 * to HR this once and never stored in clear; null when no new login was made (none asked, or an
 * existing login with that email was linked instead).
 */
export interface EmployeeWithLoginDto extends EmployeeDto {
  login: { email: string; password: string } | null;
}

export interface OrgChartNode {
  id: string;
  name: string;
  jobTitle: string | null;
  department: string | null;
  managerId: string | null;
}

export interface LeaveTypeDto {
  id: string;
  name: string;
  daysPerYear: number;
  paid: boolean;
  requiresDocument: boolean;
  isActive: boolean;
  version: number;
}

export interface HolidayDto {
  id: string;
  date: string;
  name: string;
}

export interface LeaveBalanceDto {
  leaveType: { id: string; name: string; paid: boolean };
  year: number;
  entitled: number;
  /** Approved days in the year. */
  taken: number;
  /** Days waiting for a decision; they are held from the balance. */
  pending: number;
  remaining: number;
}

export interface LeaveRequestDto {
  id: string;
  employee: { id: string; name: string };
  leaveType: { id: string; name: string; requiresDocument: boolean };
  attachments: AttachmentDto[];
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  version: number;
}

/** What `GET /leave/me` answers. `employee` is null when the account has no employee file. */
export interface MyLeaveDto {
  employee: { id: string; name: string } | null;
  year: number;
  balances: LeaveBalanceDto[];
  requests: LeaveRequestDto[];
  weekendDays: number[];
}

export interface AttachmentDto {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export interface ShiftDto {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  isDefault: boolean;
  employeeIds: string[];
  version: number;
}

export interface AttendanceRecordDto {
  id: string;
  date: string;
  /** ISO instants. */
  clockIn: string;
  clockOut: string | null;
  lateMinutes: number;
  workedMinutes: number | null;
  source: 'self' | 'manual';
  note: string | null;
}

export type DayStatus = 'present' | 'late' | 'absent' | 'on_leave' | 'weekend' | 'holiday' | 'upcoming';

/** One employee's line on the daily sheet. */
export interface AttendanceDayRowDto {
  employee: { id: string; name: string; department: string | null };
  shift: { name: string; startTime: string; endTime: string } | null;
  status: DayStatus;
  record: AttendanceRecordDto | null;
}

export interface MyAttendanceDto {
  employee: { id: string; name: string } | null;
  timezone: string;
  today: string;
  shift: { name: string; startTime: string; endTime: string } | null;
  /** Today's record, or a still-open one from yesterday (night shifts). */
  current: AttendanceRecordDto | null;
  records: AttendanceRecordDto[];
}

export interface AttendanceSummaryRowDto {
  employee: { id: string; name: string; department: string | null };
  workingDays: number;
  presentDays: number;
  lateDays: number;
  lateMinutes: number;
  absentDays: number;
  leaveDays: number;
  workedMinutes: number;
}

/** A project type or a timesheet activity. */
export interface TimesheetNamedDto {
  id: string;
  name: string;
  color: string | null;
  isActive: boolean;
  version: number;
}

export interface ProjectDto {
  id: string;
  name: string;
  code: string | null;
  customer: string | null;
  type: { id: string; name: string; color: string | null } | null;
  budgetHours: number | null;
  loggedHours: number;
  openToAll: boolean;
  isActive: boolean;
  allocations: { employeeId: string; employeeName: string; startDate: string; endDate: string | null }[];
  version: number;
}

export interface TimesheetEntryDto {
  id: string;
  date: string;
  project: { id: string; name: string; color: string | null };
  activity: { id: string; name: string } | null;
  hours: number;
  comment: string | null;
}

export interface MyTimesheetDto {
  employee: { id: string; name: string } | null;
  from: string;
  to: string;
  dailyHours: number;
  /** Dates in the range that expect hours: not weekends, holidays or approved leave. */
  workingDates: string[];
  entries: TimesheetEntryDto[];
  /** Projects this employee may log on today. */
  projects: { id: string; name: string; color: string | null }[];
}

export interface TimesheetReportRowDto {
  employee: { id: string; name: string; department: string | null };
  workingDays: number;
  targetHours: number;
  loggedHours: number;
  /** Logged minus target: negative means missing hours. */
  gapHours: number;
  /** Working days with nothing logged. */
  missingDays: number;
  byProject: { id: string; name: string; hours: number }[];
  byActivity: { id: string | null; name: string | null; hours: number }[];
}

// Recruitment

export interface JobDto {
  id: string;
  title: string;
  department: { id: string; name: string } | null;
  jobTitle: { id: string; name: string } | null;
  hiringManager: { id: string; name: string } | null;
  location: string | null;
  contractType: ContractType;
  openings: number;
  description: string | null;
  status: JobStatus;
  published: boolean;
  /** Open applications per stage, plus hired. */
  stageCounts: Partial<Record<ApplicationStage, number>>;
  createdAt: string;
  version: number;
}

export interface CandidateDto {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  source: string | null;
  linkedinUrl: string | null;
  notes: string | null;
  cv: { fileName: string; contentType: string; size: number } | null;
  applications: { id: string; jobId: string; jobTitle: string; stage: ApplicationStage }[];
  createdAt: string;
  version: number;
}

export interface ScorecardDto {
  interviewerId: string;
  interviewerName: string;
  /** The signed-in employee's own scorecard. */
  mine: boolean;
  rating: number | null;
  recommendation: Recommendation | null;
  strengths: string | null;
  concerns: string | null;
  submittedAt: string | null;
}

export interface InterviewDto {
  id: string;
  applicationId: string;
  candidateName: string;
  jobTitle: string;
  scheduledAt: string;
  durationMinutes: number;
  location: string | null;
  status: InterviewStatus;
  /** Every panelist; others' scorecards are hidden from an interviewer who hasn't submitted theirs. */
  panel: ScorecardDto[];
  version: number;
}

export interface ApplicationDto {
  id: string;
  job: { id: string; title: string };
  candidate: CandidateDto;
  stage: ApplicationStage;
  source: ApplicationSource | null;
  rejectReason: string | null;
  offerSalary: number | null;
  offerStartDate: string | null;
  /** Null until the offer is sent to the candidate. */
  offerStatus: OfferStatus | null;
  offerSentAt: string | null;
  offerRespondedAt: string | null;
  notes: string | null;
  employeeId: string | null;
  interviews: InterviewDto[];
  /** Emails and SMS sent to the candidate about this application, newest first. */
  messages: MessageLogDto[];
  /** Average of submitted ratings. */
  averageRating: number | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface MessageLogDto {
  id: string;
  key: MessageKey;
  channel: MessageChannel;
  recipient: string;
  subject: string | null;
  /** The text sent (or that would have been sent when skipped). */
  body: string;
  /** `skipped`: the channel isn't set up, the template is off, or the candidate has no address. */
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
  createdAt: string;
}

export interface MessageTemplateDto {
  key: MessageKey;
  channel: MessageChannel;
  subject: string | null;
  body: string;
  enabled: boolean;
  /** Null: the built-in template, not yet saved by the company. */
  version: number | null;
}

/** Recruitment settings: the careers page links and whether email and SMS are set up on the server. */
export interface RecruitmentSetupDto {
  slug: string;
  emailReady: boolean;
  smsReady: boolean;
}

// Public careers pages (no sign-in)

export interface PublicJobDto {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  contractType: ContractType;
  description: string | null;
  postedAt: string;
}

export interface PublicCareersDto {
  company: { name: string; slug: string; locale: Locale };
  jobs: PublicJobDto[];
}

export interface PublicOfferDto {
  companyName: string;
  candidateName: string;
  jobTitle: string;
  salary: number | null;
  currency: string | null;
  startDate: string | null;
  status: OfferStatus;
  sentAt: string;
  respondedAt: string | null;
}

// Employee documents

export interface EmployeeDocumentDto {
  id: string;
  employee: { id: string; name: string; employeeNo: string };
  category: DocumentCategory;
  title: string;
  fileName: string;
  contentType: string;
  size: number;
  issueDate: string | null;
  expiryDate: string | null;
  notes: string | null;
  createdAt: string;
  version: number;
}

// Checklists

export interface ChecklistTemplateDto {
  id: string;
  name: string;
  kind: ChecklistKind;
  isDefault: boolean;
  tasks: { title: string; assignee: TaskAssignee; dueDays: number }[];
  version: number;
}

export interface ChecklistTaskDto {
  id: string;
  title: string;
  assignee: TaskAssignee;
  dueDate: string;
  doneAt: string | null;
  doneBy: string | null;
  /** The signed-in user may tick it: HR any task, a manager their report's, the employee their own. */
  canComplete: boolean;
}

export interface ChecklistDto {
  id: string;
  employee: { id: string; name: string; employeeNo: string };
  kind: ChecklistKind;
  name: string;
  startDate: string;
  status: 'open' | 'completed';
  tasks: ChecklistTaskDto[];
  createdAt: string;
}

// Payroll

export interface PayrollSettingsDto {
  currency: string;
  daysPerMonth: number;
  employeeInsuranceRate: number;
  employerInsuranceRate: number;
  insurableMin: number | null;
  insurableMax: number | null;
  personalExemption: number;
  taxBrackets: TaxBracket[];
  deductAbsence: boolean;
  deductLateness: boolean;
  /** Null until the company saves its own settings (defaults shown). */
  version: number | null;
}

export interface PayComponentDto {
  id: string;
  name: string;
  kind: PayComponentKind;
  taxable: boolean;
  insurable: boolean;
  isActive: boolean;
  version: number;
}

export interface EmployeeSalaryDto {
  employee: { id: string; name: string; employeeNo: string; department: string | null; status: string };
  salary: {
    basicSalary: number;
    paymentMethod: PaymentMethod;
    bankName: string | null;
    bankAccount: string | null;
    items: { componentId: string; name: string; kind: PayComponentKind; amount: number }[];
    version: number;
  } | null;
}

export interface PayslipLine {
  name: string;
  amount: number;
}

export interface PayslipDto {
  id: string;
  runId: string;
  month: string;
  status: PayrollRunStatus;
  currency: string;
  employee: { id: string; name: string; employeeNo: string; department: string | null; jobTitle: string | null };
  /** Calendar days employed in the month, of the month's days (joiners and leavers are prorated). */
  paidDays: number;
  monthDays: number;
  absenceDays: number;
  unpaidLeaveDays: number;
  lateMinutes: number;
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  gross: number;
  employeeInsurance: number;
  employerInsurance: number;
  tax: number;
  totalDeductions: number;
  net: number;
  paymentMethod: PaymentMethod;
  bankName: string | null;
  bankAccount: string | null;
}

export interface PayrollAdjustmentDto {
  id: string;
  employeeId: string;
  employeeName: string;
  kind: PayComponentKind;
  name: string;
  amount: number;
  taxable: boolean;
}

export interface PayrollRunDto {
  id: string;
  month: string;
  status: PayrollRunStatus;
  currency: string;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  /** Gross plus the employer's social insurance share. */
  totalEmployerCost: number;
  approvedBy: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  version: number;
}

export interface PayrollRunDetailDto extends PayrollRunDto {
  payslips: PayslipDto[];
  adjustments: PayrollAdjustmentDto[];
  /** Active employees left out because they have no salary set. */
  withoutSalary: { id: string; name: string }[];
}

// Self-service requests

export interface EmployeeRequestDto {
  id: string;
  type: RequestType;
  status: LeaveStatus;
  employee: { id: string; name: string; employeeNo: string };
  note: string | null;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  // letter
  letterType: LetterType | null;
  addressedTo: string | null;
  includeSalary: boolean;
  // loan and expense
  /** Loan amount, or the expense claim's total. */
  amount: number | null;
  installments: number | null;
  startMonth: string | null;
  /** Loan: one deduction per payroll month. */
  schedule: { month: string; amount: number }[];
  // expense
  lines: { date: string; category: ExpenseCategory; description: string; amount: number }[];
  attachments: AttachmentDto[];
  /** Expense: the payroll month it was reimbursed in. */
  paidInMonth: string | null;
  /** The company's payroll currency. */
  currency: string;
  version: number;
}

/** What a printed HR letter needs. */
export interface LetterDto {
  letterType: LetterType;
  addressedTo: string | null;
  issuedOn: string;
  company: { name: string };
  employee: {
    name: string;
    employeeNo: string;
    nationalId: string | null;
    jobTitle: string | null;
    department: string | null;
    hireDate: string;
    terminationDate: string | null;
    status: EmployeeStatus;
  };
  salary: { gross: number; currency: string } | null;
}

// Performance

export interface ReviewCycleDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  dueDate: string;
  selfReview: boolean;
  status: ReviewCycleStatus;
  launchedAt: string | null;
  /** Reviews in the cycle, and how many are completed. */
  total: number;
  completed: number;
  version: number;
}

export interface ReviewPartDto {
  rating: number | null;
  strengths: string | null;
  improvements: string | null;
  submittedAt: string | null;
}

/**
 * One employee's review in a cycle. A part the viewer may not see yet is null: the employee sees the
 * manager part once completed; the reviewer sees the self part once submitted; HR sees both.
 */
export interface PerformanceReviewDto {
  id: string;
  cycle: { id: string; name: string; status: ReviewCycleStatus; dueDate: string; selfReview: boolean };
  employee: { id: string; name: string; department: string | null; jobTitle: string | null };
  reviewer: { id: string; name: string } | null;
  status: ReviewStatus;
  self: ReviewPartDto | null;
  manager: ReviewPartDto | null;
  canEditSelf: boolean;
  canEditManager: boolean;
  version: number;
}

export interface GoalDto {
  id: string;
  employee: { id: string; name: string };
  cycle: { id: string; name: string } | null;
  title: string;
  description: string | null;
  weight: number;
  dueDate: string | null;
  progress: number;
  status: GoalStatus;
  canEdit: boolean;
  version: number;
}

/** What `GET /performance/me` answers. `employee` is null when the account has no employee file. */
export interface MyPerformanceDto {
  employee: { id: string; name: string } | null;
  reviews: PerformanceReviewDto[];
  goals: GoalDto[];
}
