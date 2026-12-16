import type { PayComponentKind, PaymentMethod, PayrollRunStatus, PayslipLine, TaxBracket } from '@hrms/shared';
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, id, stamps, tenantIsolation } from './columns.js';
import { companies, users } from './core.js';
import { employees } from './employees.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

const amount = (name: string) => numeric(name, { precision: 14, scale: 2, mode: 'number' });

/** One row per company; until it exists the defaults apply. */
export const payrollSettings = pgTable(
  'payroll_settings',
  {
    companyId: companyId().primaryKey(),
    currency: text('currency').notNull(),
    daysPerMonth: integer('days_per_month').notNull(),
    employeeInsuranceRate: numeric('employee_insurance_rate', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    employerInsuranceRate: numeric('employer_insurance_rate', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    insurableMin: amount('insurable_min'),
    insurableMax: amount('insurable_max'),
    personalExemption: amount('personal_exemption').notNull(),
    taxBrackets: jsonb('tax_brackets').$type<TaxBracket[]>().notNull(),
    deductAbsence: boolean('deduct_absence').notNull(),
    deductLateness: boolean('deduct_lateness').notNull(),
    ...stamps(),
  },
  () => [tenantIsolation('payroll_settings')],
).enableRLS();

/** Allowances and deductions a salary is made of: housing, transport, medical, union fee… */
export const payComponents = pgTable(
  'pay_components',
  {
    id: id(),
    companyId: companyId(),
    name: text('name').notNull(),
    kind: text('kind').$type<PayComponentKind>().notNull(),
    taxable: boolean('taxable').notNull().default(true),
    insurable: boolean('insurable').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    ...stamps(),
  },
  (t) => [
    unique('pay_components_company_name_key').on(t.companyId, t.name),
    unique('pay_components_id_company_key').on(t.id, t.companyId),
    tenantIsolation('pay_components'),
  ],
).enableRLS();

/** An employee's current pay. */
export const employeeSalaries = pgTable(
  'employee_salaries',
  {
    employeeId: uuid('employee_id').primaryKey(),
    companyId: companyId(),
    basicSalary: amount('basic_salary').notNull(),
    paymentMethod: text('payment_method').$type<PaymentMethod>().notNull().default('bank'),
    bankName: text('bank_name'),
    bankAccount: text('bank_account'),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: 'employee_salaries_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    tenantIsolation('employee_salaries'),
  ],
).enableRLS();

/** Recurring monthly amounts of an employee's salary. */
export const employeePayItems = pgTable(
  'employee_pay_items',
  {
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    componentId: uuid('component_id').notNull(),
    amount: amount('amount').notNull(),
  },
  (t) => [
    primaryKey({ name: 'employee_pay_items_pk', columns: [t.employeeId, t.componentId] }),
    foreignKey({
      name: 'employee_pay_items_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    // A component in use can't be deleted; deactivate it instead.
    foreignKey({
      name: 'employee_pay_items_component_fk',
      columns: [t.componentId, t.companyId],
      foreignColumns: [payComponents.id, payComponents.companyId],
    }),
    tenantIsolation('employee_pay_items'),
  ],
).enableRLS();

/** A month's payroll: draft (recalculated freely), approved (locked, visible to employees), paid. */
export const payrollRuns = pgTable(
  'payroll_runs',
  {
    id: id(),
    companyId: companyId(),
    month: text('month').notNull(),
    status: text('status').$type<PayrollRunStatus>().notNull().default('draft'),
    currency: text('currency').notNull(),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: at('approved_at'),
    paidAt: at('paid_at'),
    ...stamps(),
  },
  (t) => [
    unique('payroll_runs_company_month_key').on(t.companyId, t.month),
    unique('payroll_runs_id_company_key').on(t.id, t.companyId),
    tenantIsolation('payroll_runs'),
  ],
).enableRLS();

/** One-off amounts for one employee in one run. */
export const payrollAdjustments = pgTable(
  'payroll_adjustments',
  {
    id: id(),
    companyId: companyId(),
    runId: uuid('run_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    kind: text('kind').$type<PayComponentKind>().notNull(),
    name: text('name').notNull(),
    amount: amount('amount').notNull(),
    taxable: boolean('taxable').notNull().default(true),
  },
  (t) => [
    foreignKey({
      name: 'payroll_adjustments_run_fk',
      columns: [t.runId, t.companyId],
      foreignColumns: [payrollRuns.id, payrollRuns.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'payroll_adjustments_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    index('payroll_adjustments_run_idx').on(t.runId),
    tenantIsolation('payroll_adjustments'),
  ],
).enableRLS();

/** The calculated pay of one employee in a run, with a snapshot of their details at the time. */
export const payslips = pgTable(
  'payslips',
  {
    id: id(),
    companyId: companyId(),
    runId: uuid('run_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    employeeName: text('employee_name').notNull(),
    employeeNo: text('employee_no').notNull(),
    department: text('department'),
    jobTitle: text('job_title'),
    paidDays: integer('paid_days').notNull(),
    monthDays: integer('month_days').notNull(),
    absenceDays: integer('absence_days').notNull().default(0),
    unpaidLeaveDays: numeric('unpaid_leave_days', { precision: 5, scale: 1, mode: 'number' }).notNull().default(0),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earnings: jsonb('earnings').$type<PayslipLine[]>().notNull(),
    deductions: jsonb('deductions').$type<PayslipLine[]>().notNull(),
    gross: amount('gross').notNull(),
    employeeInsurance: amount('employee_insurance').notNull(),
    employerInsurance: amount('employer_insurance').notNull(),
    tax: amount('tax').notNull(),
    totalDeductions: amount('total_deductions').notNull(),
    net: amount('net').notNull(),
    paymentMethod: text('payment_method').$type<PaymentMethod>().notNull(),
    bankName: text('bank_name'),
    bankAccount: text('bank_account'),
  },
  (t) => [
    unique('payslips_run_employee_key').on(t.runId, t.employeeId),
    foreignKey({
      name: 'payslips_run_fk',
      columns: [t.runId, t.companyId],
      foreignColumns: [payrollRuns.id, payrollRuns.companyId],
    }).onDelete('cascade'),
    // Payslips are payroll records: an employee with payslips can't be deleted.
    foreignKey({
      name: 'payslips_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }),
    index('payslips_employee_idx').on(t.employeeId),
    tenantIsolation('payslips'),
  ],
).enableRLS();
