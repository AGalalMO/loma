import {
  countLeaveDays,
  loanSchedule,
  type EmployeeSalaryDto,
  type EmployeeSalaryInput,
  type PayComponentDto,
  type PayComponentInput,
  type PayrollAdjustmentDto,
  type PayrollAdjustmentInput,
  type PayrollRunAction,
  type PayrollRunDetailDto,
  type PayrollRunDto,
  type PayrollSettingsDto,
  type PayrollSettingsInput,
  type PayslipDto,
  type UpdatePayComponentInput,
} from '@hrms/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, ne, or, sql, sum, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { employeeOf, holidaysBetween, leaveBetween } from '../attendance/attendance.service.js';
import { addDays, localDate, weekdayOf } from '../attendance/zoned-time.js';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { iso } from '../common/pagination.js';
import { hasPermission } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  attendanceRecords,
  companies,
  departments,
  employeePayItems,
  employeeRequests,
  employees,
  employeeSalaries,
  jobTitles,
  leaveRequests,
  leaveTypes,
  payComponents,
  payrollAdjustments,
  payrollRuns,
  payrollSettings,
  payslips,
  users,
} from '../database/schema/index.js';
import { calculatePay, DEFAULT_PAYROLL_SETTINGS, round2, type PayInput } from './calculate.js';

type PayItem = PayInput['items'][number];

const CONSTRAINTS = {
  pay_components_company_name_key: 'A component with this name already exists',
  employee_pay_items_component_fk: 'One of the components does not exist',
  employee_salaries_employee_fk: 'The employee does not exist',
  payroll_runs_company_month_key: 'There is already a payroll for this month',
  payroll_adjustments_employee_fk: 'The employee does not exist',
  payslips_employee_fk: 'The employee has payslips and cannot be removed',
};

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

@Injectable()
export class PayrollService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  // Settings

  getSettings(): Promise<PayrollSettingsDto> {
    return this.db.run((tx) => settingsOf(tx));
  }

  saveSettings(input: PayrollSettingsInput): Promise<PayrollSettingsDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      const [existing] = await tx.select({ version: payrollSettings.version }).from(payrollSettings);
      if (!existing) {
        await tx.insert(payrollSettings).values({ ...values, companyId });
      } else {
        const [row] = await tx
          .update(payrollSettings)
          .set({ ...values, version: sql`${payrollSettings.version} + 1`, updatedAt: new Date() })
          .where(and(eq(payrollSettings.companyId, companyId), eq(payrollSettings.version, version ?? -1)))
          .returning({ companyId: payrollSettings.companyId });
        if (!row) {
          throw new ConflictException({ message: 'Someone else changed this', errorCode: 'version_conflict' });
        }
      }
      await this.audit.record(tx, { action: 'payroll_settings.updated', entityType: 'company', entityId: companyId, changes: input });
      return settingsOf(tx);
    });
  }

  // Components

  listComponents(): Promise<PayComponentDto[]> {
    return this.db.run(async (tx) =>
      (await tx.select().from(payComponents).orderBy(asc(payComponents.kind), asc(payComponents.name))).map(componentDto),
    );
  }

  createComponent(input: PayComponentInput): Promise<PayComponentDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(payComponents).values({ ...input, companyId }).returning();
        await this.audit.record(tx, { action: 'pay_component.created', entityType: 'pay_component', entityId: row!.id, changes: input });
        return componentDto(row!);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateComponent(id: string, input: UpdatePayComponentInput): Promise<PayComponentDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      try {
        const row = await updateVersioned(tx, payComponents, id, version, values);
        await this.audit.record(tx, { action: 'pay_component.updated', entityType: 'pay_component', entityId: id, changes: input });
        return componentDto(row);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  // Salaries

  /** Every current employee, with their salary when set. */
  listSalaries(): Promise<EmployeeSalaryDto[]> {
    return this.db.run(async (tx) => {
      const rows = await tx
        .select({
          employee: {
            id: employees.id,
            firstName: employees.firstName,
            lastName: employees.lastName,
            employeeNo: employees.employeeNo,
            status: employees.status,
          },
          department: departments.name,
          salary: employeeSalaries,
        })
        .from(employees)
        .leftJoin(departments, eq(departments.id, employees.departmentId))
        .leftJoin(employeeSalaries, eq(employeeSalaries.employeeId, employees.id))
        .where(ne(employees.status, 'terminated'))
        .orderBy(asc(employees.firstName), asc(employees.lastName));
      const items = await tx
        .select({
          employeeId: employeePayItems.employeeId,
          componentId: employeePayItems.componentId,
          amount: employeePayItems.amount,
          name: payComponents.name,
          kind: payComponents.kind,
        })
        .from(employeePayItems)
        .innerJoin(payComponents, eq(payComponents.id, employeePayItems.componentId))
        .orderBy(asc(payComponents.name));
      return rows.map(({ employee, department, salary }) => ({
        employee: {
          id: employee.id,
          name: `${employee.firstName} ${employee.lastName}`,
          employeeNo: employee.employeeNo,
          department,
          status: employee.status,
        },
        salary: salary && {
          basicSalary: salary.basicSalary,
          paymentMethod: salary.paymentMethod,
          bankName: salary.bankName,
          bankAccount: salary.bankAccount,
          items: items
            .filter((i) => i.employeeId === employee.id)
            .map(({ employeeId: _employeeId, ...i }) => i),
          version: salary.version,
        },
      }));
    });
  }

  saveSalary(employeeId: string, input: EmployeeSalaryInput): Promise<void> {
    const { version, items, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      try {
        const [existing] = await tx
          .select({ version: employeeSalaries.version })
          .from(employeeSalaries)
          .where(eq(employeeSalaries.employeeId, employeeId));
        if (!existing) {
          await tx.insert(employeeSalaries).values({ ...values, employeeId, companyId });
        } else {
          const [row] = await tx
            .update(employeeSalaries)
            .set({ ...values, version: sql`${employeeSalaries.version} + 1`, updatedAt: new Date() })
            .where(and(eq(employeeSalaries.employeeId, employeeId), eq(employeeSalaries.version, version ?? -1)))
            .returning({ id: employeeSalaries.employeeId });
          if (!row) throw new ConflictException({ message: 'Someone else changed this', errorCode: 'version_conflict' });
        }
        await tx.delete(employeePayItems).where(eq(employeePayItems.employeeId, employeeId));
        const unique = [...new Map(items.filter((i) => i.amount > 0).map((i) => [i.componentId, i])).values()];
        if (unique.length) {
          await tx.insert(employeePayItems).values(unique.map((i) => ({ ...i, employeeId, companyId })));
        }
        await this.audit.record(tx, { action: 'salary.updated', entityType: 'employee', entityId: employeeId, changes: input });
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  // Runs

  listRuns(): Promise<PayrollRunDto[]> {
    return this.db.run(async (tx) => runDtos(tx));
  }

  getRun(id: string): Promise<PayrollRunDetailDto> {
    return this.db.run((tx) => runDetail(tx, id));
  }

  createRun(month: string): Promise<PayrollRunDetailDto> {
    return this.db.run(async (tx, companyId) => {
      const settings = await settingsOf(tx);
      let id: string;
      try {
        const [row] = await tx
          .insert(payrollRuns)
          .values({ companyId, month, currency: settings.currency })
          .returning({ id: payrollRuns.id });
        id = row!.id;
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await calculateRun(tx, companyId, id, month);
      await this.audit.record(tx, { action: 'payroll_run.created', entityType: 'payroll_run', entityId: id, changes: { month } });
      return runDetail(tx, id);
    });
  }

  /** recalculate (draft), approve (draft → approved), reopen (approved → draft), paid (approved → paid). */
  act(user: AuthUser, id: string, input: PayrollRunAction): Promise<PayrollRunDetailDto> {
    return this.db.run(async (tx, companyId) => {
      const run = await findRun(tx, id);
      const need = { recalculate: 'draft', approve: 'draft', reopen: 'approved', paid: 'approved' } as const;
      if (run.status !== need[input.action]) {
        throw new ConflictException({ message: `The payroll is ${run.status}`, errorCode: 'wrong_status' });
      }
      const values =
        input.action === 'approve'
          ? { status: 'approved' as const, approvedByUserId: user.id, approvedAt: new Date() }
          : input.action === 'reopen'
            ? { status: 'draft' as const, approvedByUserId: null, approvedAt: null }
            : input.action === 'paid'
              ? { status: 'paid' as const, paidAt: new Date() }
              : {};
      await updateVersioned(tx, payrollRuns, id, input.version, values);
      if (input.action === 'recalculate') {
        const settings = await settingsOf(tx);
        await tx.update(payrollRuns).set({ currency: settings.currency }).where(eq(payrollRuns.id, id));
        await calculateRun(tx, companyId, id, run.month);
      }
      await this.audit.record(tx, { action: `payroll_run.${input.action}`, entityType: 'payroll_run', entityId: id, changes: input });
      return runDetail(tx, id);
    });
  }

  removeRun(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const run = await findRun(tx, id);
      if (run.status !== 'draft') {
        throw new ConflictException({ message: 'Only a draft payroll can be deleted', errorCode: 'wrong_status' });
      }
      await tx.delete(payrollRuns).where(eq(payrollRuns.id, id));
      // Expenses it reimbursed go back to waiting for the next payroll.
      await tx.update(employeeRequests).set({ paidInMonth: null }).where(eq(employeeRequests.paidInMonth, run.month));
      await this.audit.record(tx, { action: 'payroll_run.deleted', entityType: 'payroll_run', entityId: id, changes: { month: run.month } });
    });
  }

  addAdjustment(runId: string, input: PayrollAdjustmentInput): Promise<PayrollRunDetailDto> {
    return this.db.run(async (tx, companyId) => {
      const run = await requireDraft(tx, runId);
      try {
        await tx.insert(payrollAdjustments).values({ ...input, runId, companyId });
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await calculateRun(tx, companyId, runId, run.month);
      await this.audit.record(tx, { action: 'payroll_run.adjustment_added', entityType: 'payroll_run', entityId: runId, changes: input });
      return runDetail(tx, runId);
    });
  }

  removeAdjustment(runId: string, adjustmentId: string): Promise<PayrollRunDetailDto> {
    return this.db.run(async (tx, companyId) => {
      const run = await requireDraft(tx, runId);
      const [row] = await tx
        .delete(payrollAdjustments)
        .where(and(eq(payrollAdjustments.id, adjustmentId), eq(payrollAdjustments.runId, runId)))
        .returning();
      if (!row) throw new NotFoundException();
      await calculateRun(tx, companyId, runId, run.month);
      await this.audit.record(tx, { action: 'payroll_run.adjustment_removed', entityType: 'payroll_run', entityId: runId, changes: row });
      return runDetail(tx, runId);
    });
  }

  // Payslips

  /** The signed-in employee's payslips, once their payroll is approved. */
  myPayslips(user: AuthUser): Promise<PayslipDto[]> {
    return this.db.run(async (tx) => {
      const me = await employeeOf(tx, user.id);
      if (!me) return [];
      return loadPayslips(tx, and(eq(payslips.employeeId, me.id), ne(payrollRuns.status, 'draft')));
    });
  }

  /** Payroll staff any payslip; an employee their own once approved. */
  getPayslip(user: AuthUser, id: string): Promise<PayslipDto> {
    return this.db.run(async (tx) => {
      const [slip] = await loadPayslips(tx, eq(payslips.id, id));
      if (!slip) throw new NotFoundException();
      if (!hasPermission(user, 'payroll.runs.manage')) {
        const me = await employeeOf(tx, user.id);
        if (me?.id !== slip.employee.id || slip.status === 'draft') throw new NotFoundException();
      }
      return slip;
    });
  }
}

async function settingsOf(tx: Tx): Promise<PayrollSettingsDto> {
  const [row] = await tx.select().from(payrollSettings);
  if (!row) return DEFAULT_PAYROLL_SETTINGS;
  const { companyId: _companyId, createdAt: _createdAt, updatedAt: _updatedAt, ...settings } = row;
  return settings;
}

const componentDto = (row: typeof payComponents.$inferSelect): PayComponentDto => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  taxable: row.taxable,
  insurable: row.insurable,
  isActive: row.isActive,
  version: row.version,
});

async function findRun(tx: Tx, id: string) {
  const [run] = await tx.select().from(payrollRuns).where(eq(payrollRuns.id, id));
  if (!run) throw new NotFoundException();
  return run;
}

async function requireDraft(tx: Tx, id: string) {
  const run = await findRun(tx, id);
  if (run.status !== 'draft') {
    throw new ConflictException({ message: 'Reopen the payroll to change it', errorCode: 'wrong_status' });
  }
  return run;
}

async function runDtos(tx: Tx, where?: SQL): Promise<PayrollRunDto[]> {
  const rows = await tx
    .select({ run: payrollRuns, approvedBy: users.name })
    .from(payrollRuns)
    .leftJoin(users, eq(users.id, payrollRuns.approvedByUserId))
    .where(where)
    .orderBy(desc(payrollRuns.month));
  if (!rows.length) return [];
  const totals = await tx
    .select({
      runId: payslips.runId,
      employees: count(),
      gross: sum(payslips.gross),
      deductions: sum(payslips.totalDeductions),
      net: sum(payslips.net),
      employer: sum(payslips.employerInsurance),
    })
    .from(payslips)
    .where(
      inArray(
        payslips.runId,
        rows.map((r) => r.run.id),
      ),
    )
    .groupBy(payslips.runId);
  return rows.map(({ run, approvedBy }) => {
    const total = totals.find((x) => x.runId === run.id);
    const gross = Number(total?.gross ?? 0);
    return {
      id: run.id,
      month: run.month,
      status: run.status,
      currency: run.currency,
      employeeCount: Number(total?.employees ?? 0),
      totalGross: round2(gross),
      totalDeductions: round2(Number(total?.deductions ?? 0)),
      totalNet: round2(Number(total?.net ?? 0)),
      totalEmployerCost: round2(gross + Number(total?.employer ?? 0)),
      approvedBy,
      approvedAt: iso(run.approvedAt),
      paidAt: iso(run.paidAt),
      createdAt: iso(run.createdAt)!,
      version: run.version,
    };
  });
}

async function runDetail(tx: Tx, id: string): Promise<PayrollRunDetailDto> {
  const [run] = await runDtos(tx, eq(payrollRuns.id, id));
  if (!run) throw new NotFoundException();
  const slips = await loadPayslips(tx, eq(payslips.runId, id));
  const adjustments = await tx
    .select({ adjustment: payrollAdjustments, firstName: employees.firstName, lastName: employees.lastName })
    .from(payrollAdjustments)
    .innerJoin(employees, eq(employees.id, payrollAdjustments.employeeId))
    .where(eq(payrollAdjustments.runId, id))
    .orderBy(asc(employees.firstName));
  const withoutSalary = await tx
    .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
    .from(employees)
    .leftJoin(employeeSalaries, eq(employeeSalaries.employeeId, employees.id))
    .where(and(ne(employees.status, 'terminated'), isNull(employeeSalaries.employeeId)))
    .orderBy(asc(employees.firstName));
  return {
    ...run,
    payslips: slips,
    adjustments: adjustments.map(
      ({ adjustment: a, firstName, lastName }): PayrollAdjustmentDto => ({
        id: a.id,
        employeeId: a.employeeId,
        employeeName: `${firstName} ${lastName}`,
        kind: a.kind,
        name: a.name,
        amount: a.amount,
        taxable: a.taxable,
      }),
    ),
    withoutSalary: withoutSalary.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}` })),
  };
}

async function loadPayslips(tx: Tx, where: SQL | undefined): Promise<PayslipDto[]> {
  const rows = await tx
    .select({ slip: payslips, month: payrollRuns.month, status: payrollRuns.status, currency: payrollRuns.currency })
    .from(payslips)
    .innerJoin(payrollRuns, eq(payrollRuns.id, payslips.runId))
    .where(where)
    .orderBy(desc(payrollRuns.month), asc(payslips.employeeName));
  return rows.map(({ slip: s, month, status, currency }) => ({
    id: s.id,
    runId: s.runId,
    month,
    status,
    currency,
    employee: { id: s.employeeId, name: s.employeeName, employeeNo: s.employeeNo, department: s.department, jobTitle: s.jobTitle },
    paidDays: s.paidDays,
    monthDays: s.monthDays,
    absenceDays: s.absenceDays,
    unpaidLeaveDays: s.unpaidLeaveDays,
    lateMinutes: s.lateMinutes,
    earnings: s.earnings,
    deductions: s.deductions,
    gross: s.gross,
    employeeInsurance: s.employeeInsurance,
    employerInsurance: s.employerInsurance,
    tax: s.tax,
    totalDeductions: s.totalDeductions,
    net: s.net,
    paymentMethod: s.paymentMethod,
    bankName: s.bankName,
    bankAccount: s.bankAccount,
  }));
}

/**
 * (Re)builds every payslip of a run from current salaries, the month's adjustments, approved unpaid
 * leave, and (with the attendance module) absences and lateness.
 */
async function calculateRun(tx: Tx, companyId: string, runId: string, month: string) {
  const from = `${month}-01`;
  const to = monthEnd(month);
  const monthDays = daysBetween(from, to);
  const settings = await settingsOf(tx);
  const [company] = await tx
    .select({ timezone: companies.timezone, weekendDays: companies.weekendDays, modules: companies.modules })
    .from(companies)
    .where(eq(companies.id, companyId));
  const weekend = company?.weekendDays ?? [5, 6];
  const hasAttendance = !!company?.modules.includes('attendance');
  const today = localDate(new Date(), company?.timezone ?? 'UTC');

  const people = await tx
    .select({
      employee: employees,
      salary: employeeSalaries,
      department: departments.name,
      jobTitle: jobTitles.name,
    })
    .from(employees)
    .innerJoin(employeeSalaries, eq(employeeSalaries.employeeId, employees.id))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(jobTitles, eq(jobTitles.id, employees.jobTitleId))
    .where(
      and(
        lte(employees.hireDate, to),
        or(
          and(ne(employees.status, 'terminated'), or(isNull(employees.terminationDate), gte(employees.terminationDate, from))),
          gte(employees.terminationDate, from),
        ),
      ),
    );

  await tx.delete(payslips).where(eq(payslips.runId, runId));
  // Expenses this month reimbursed are picked again below, with any approved since.
  await tx.update(employeeRequests).set({ paidInMonth: null }).where(eq(employeeRequests.paidInMonth, month));
  if (!people.length) return;
  const ids = people.map((p) => p.employee.id);

  const [items, adjustments, unpaidLeave, allLeave, holidays, records, requests] = await Promise.all([
    tx
      .select({
        employeeId: employeePayItems.employeeId,
        amount: employeePayItems.amount,
        name: payComponents.name,
        kind: payComponents.kind,
        taxable: payComponents.taxable,
        insurable: payComponents.insurable,
      })
      .from(employeePayItems)
      .innerJoin(payComponents, eq(payComponents.id, employeePayItems.componentId))
      .where(and(inArray(employeePayItems.employeeId, ids), eq(payComponents.isActive, true))),
    tx.select().from(payrollAdjustments).where(eq(payrollAdjustments.runId, runId)),
    tx
      .select({ employeeId: leaveRequests.employeeId, startDate: leaveRequests.startDate, endDate: leaveRequests.endDate })
      .from(leaveRequests)
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .where(
        and(
          inArray(leaveRequests.employeeId, ids),
          eq(leaveRequests.status, 'approved'),
          eq(leaveTypes.paid, false),
          lte(leaveRequests.startDate, to),
          gte(leaveRequests.endDate, from),
        ),
      ),
    leaveBetween(tx, ids, from, to),
    holidaysBetween(tx, from, to),
    hasAttendance
      ? tx
          .select({ employeeId: attendanceRecords.employeeId, date: attendanceRecords.date, lateMinutes: attendanceRecords.lateMinutes })
          .from(attendanceRecords)
          .where(and(inArray(attendanceRecords.employeeId, ids), gte(attendanceRecords.date, from), lte(attendanceRecords.date, to)))
      : Promise.resolve([]),
    // Approved loans (deducted by schedule) and approved expenses not yet reimbursed.
    tx
      .select()
      .from(employeeRequests)
      .where(
        and(
          inArray(employeeRequests.employeeId, ids),
          eq(employeeRequests.status, 'approved'),
          or(
            eq(employeeRequests.type, 'loan'),
            and(eq(employeeRequests.type, 'expense'), isNull(employeeRequests.paidInMonth)),
          ),
        ),
      ),
  ]);
  const holidayList = [...holidays];
  const reimbursed: string[] = [];

  const rows = [];
  for (const { employee, salary, department, jobTitle } of people) {
    const start = later(from, employee.hireDate);
    const end = employee.terminationDate ? earlier(to, employee.terminationDate) : to;
    if (end < start) continue;
    const paidDays = daysBetween(start, end);

    const unpaidLeaveDays = unpaidLeave
      .filter((l) => l.employeeId === employee.id)
      .reduce((total, l) => {
        const a = later(l.startDate, start);
        const b = earlier(l.endDate, end);
        return b < a ? total : total + countLeaveDays(a, b, weekend, holidayList);
      }, 0);

    const mine = records.filter((r) => r.employeeId === employee.id);
    const lateMinutes = mine.reduce((total, r) => total + r.lateMinutes, 0);
    let absenceDays = 0;
    if (hasAttendance && settings.deductAbsence) {
      const present = new Set(mine.map((r) => r.date));
      const leave = allLeave.filter((l) => l.employeeId === employee.id);
      const last = earlier(end, addDays(today, -1));
      for (let date = start; date <= last; date = addDays(date, 1)) {
        if (weekend.includes(weekdayOf(date)) || holidays.has(date) || present.has(date)) continue;
        if (leave.some((l) => l.startDate <= date && l.endDate >= date)) continue;
        absenceDays++;
      }
    }

    const pay = calculatePay({
      settings,
      basicSalary: salary.basicSalary,
      items: [
        ...items
          .filter((i) => i.employeeId === employee.id)
          .map((i) => ({ name: i.name, kind: i.kind, amount: i.amount, taxable: i.taxable, insurable: i.insurable, oneOff: false })),
        ...adjustments
          .filter((a) => a.employeeId === employee.id)
          .map((a) => ({ name: a.name, kind: a.kind, amount: a.amount, taxable: a.taxable, insurable: false, oneOff: true })),
        ...requests
          .filter((r) => r.employeeId === employee.id)
          .flatMap((r): PayItem[] => {
            if (r.type === 'expense') {
              reimbursed.push(r.id);
              return [{ name: 'Expense reimbursement', kind: 'earning' as const, amount: r.amount ?? 0, taxable: false, insurable: false, oneOff: true }];
            }
            const due = loanSchedule(r.amount ?? 0, r.installments ?? 1, r.startMonth ?? month).find((x) => x.month === month);
            return due ? [{ name: 'Loan repayment', kind: 'deduction' as const, amount: due.amount, taxable: false, insurable: false, oneOff: true }] : [];
          }),
      ],
      paidDays,
      monthDays,
      absenceDays,
      unpaidLeaveDays,
      lateMinutes,
    });

    rows.push({
      companyId,
      runId,
      employeeId: employee.id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      employeeNo: employee.employeeNo,
      department,
      jobTitle,
      paidDays,
      monthDays,
      absenceDays,
      unpaidLeaveDays,
      lateMinutes,
      ...pay,
      paymentMethod: salary.paymentMethod,
      bankName: salary.bankName,
      bankAccount: salary.bankAccount,
    });
  }
  if (rows.length) await tx.insert(payslips).values(rows);
  if (reimbursed.length) {
    await tx.update(employeeRequests).set({ paidInMonth: month }).where(inArray(employeeRequests.id, reimbursed));
  }
}
