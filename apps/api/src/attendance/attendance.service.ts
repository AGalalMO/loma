import type {
  AttendanceDayQuery,
  AttendanceDayRowDto,
  AttendanceRecordDto,
  AttendanceSummaryQuery,
  AttendanceSummaryRowDto,
  CorrectAttendanceInput,
  DayStatus,
  MyAttendanceDto,
  ShiftDto,
  ShiftInput,
  UpdateShiftInput,
} from '@hrms/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, between, desc, eq, gte, inArray, isNull, lte, ne, or, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { iso } from '../common/pagination.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  attendanceRecords,
  companies,
  departments,
  employeeShifts,
  employees,
  leaveRequests,
  publicHolidays,
  workShifts,
} from '../database/schema/index.js';
import { canSeeAllAttendance } from './attendance.policy.js';
import {
  addDays,
  datesOfMonth,
  localDate,
  minutesBetween,
  weekdayOf,
  zonedInstant,
} from './zoned-time.js';

const CONSTRAINTS = {
  work_shifts_company_name_key: 'A shift with this name already exists',
  employee_shifts_employee_fk: 'One of the employees does not exist',
};

type Shift = typeof workShifts.$inferSelect;
type RecordRow = typeof attendanceRecords.$inferSelect;

@Injectable()
export class AttendanceService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  // The signed-in employee

  me(user: AuthUser, month?: string): Promise<MyAttendanceDto> {
    return this.db.run(async (tx, companyId) => {
      const { timezone } = await companyOf(tx, companyId);
      const today = localDate(new Date(), timezone);
      const employee = await employeeOf(tx, user.id);
      if (!employee) return { employee: null, timezone, today, shift: null, current: null, records: [] };

      const shift = await shiftOf(tx, employee.id);
      const current = await openOrToday(tx, employee.id, today);
      const dates = datesOfMonth(month ?? today.slice(0, 7));
      const records = await tx
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.employeeId, employee.id),
            between(attendanceRecords.date, dates[0]!, dates.at(-1)!),
          ),
        )
        .orderBy(desc(attendanceRecords.date));
      return {
        employee,
        timezone,
        today,
        shift: shift && shiftBrief(shift),
        current: current ? recordDto(current) : null,
        records: records.map(recordDto),
      };
    });
  }

  clockIn(user: AuthUser, note: string | null | undefined): Promise<AttendanceRecordDto> {
    return this.db.run(async (tx, companyId) => {
      const employee = await requireEmployee(tx, user.id);
      const { timezone } = await companyOf(tx, companyId);
      const now = new Date();
      const today = localDate(now, timezone);

      const open = await openOrToday(tx, employee.id, today);
      if (open) {
        throw new ConflictException({
          message: open.clockOut ? 'You already worked a day today' : 'You are already clocked in',
          errorCode: 'already_clocked_in',
        });
      }
      const shift = await shiftOf(tx, employee.id);
      try {
        const [row] = await tx
          .insert(attendanceRecords)
          .values({
            companyId,
            employeeId: employee.id,
            date: today,
            clockIn: now,
            lateMinutes: lateness(shift, today, now, timezone),
            note: note ?? null,
          })
          .returning();
        await this.audit.record(tx, { action: 'attendance.clock_in', entityType: 'attendance', entityId: row!.id });
        return recordDto(row!);
      } catch (error) {
        // Two clicks at once: the unique (employee, date) key keeps one.
        rethrowConstraint(error, { attendance_records_employee_date_key: 'You are already clocked in' });
      }
    });
  }

  clockOut(user: AuthUser, note: string | null | undefined): Promise<AttendanceRecordDto> {
    return this.db.run(async (tx, companyId) => {
      const employee = await requireEmployee(tx, user.id);
      const { timezone } = await companyOf(tx, companyId);
      const open = await openOrToday(tx, employee.id, localDate(new Date(), timezone));
      if (!open || open.clockOut) {
        throw new ConflictException({ message: 'You are not clocked in', errorCode: 'not_clocked_in' });
      }
      const row = await updateVersioned(tx, attendanceRecords, open.id, open.version, {
        clockOut: new Date(),
        note: note ?? open.note,
      });
      await this.audit.record(tx, { action: 'attendance.clock_out', entityType: 'attendance', entityId: open.id });
      return recordDto(row);
    });
  }

  // Managers and HR

  day(user: AuthUser, query: AttendanceDayQuery): Promise<AttendanceDayRowDto[]> {
    return this.db.run(async (tx, companyId) => {
      const company = await companyOf(tx, companyId);
      const today = localDate(new Date(), company.timezone);
      const people = await employeesInScope(
        tx,
        user,
        query.scope,
        query.departmentId,
        query.date,
        query.date,
        canSeeAllAttendance(user),
      );
      if (people.length === 0) return [];
      const ids = people.map((p) => p.id);

      const [records, onLeave, holidays, shifts] = await Promise.all([
        tx
          .select()
          .from(attendanceRecords)
          .where(and(eq(attendanceRecords.date, query.date), inArray(attendanceRecords.employeeId, ids))),
        leaveBetween(tx, ids, query.date, query.date),
        holidaysBetween(tx, query.date, query.date),
        shiftsOf(tx, ids),
      ]);

      return people.map((person) => {
        const record = records.find((r) => r.employeeId === person.id) ?? null;
        const status = statusOf({
          date: query.date,
          today,
          record,
          onLeave: onLeave.some((l) => l.employeeId === person.id && l.startDate <= query.date && l.endDate >= query.date),
          holiday: holidays.has(query.date),
          weekend: company.weekendDays.includes(weekdayOf(query.date)),
        });
        const shift = shifts.get(person.id);
        return {
          employee: { id: person.id, name: person.name, department: person.department },
          shift: shift ? shiftBrief(shift) : null,
          status,
          record: record && recordDto(record),
        };
      });
    });
  }

  summary(user: AuthUser, query: AttendanceSummaryQuery): Promise<AttendanceSummaryRowDto[]> {
    return this.db.run(async (tx, companyId) => {
      const company = await companyOf(tx, companyId);
      const today = localDate(new Date(), company.timezone);
      const dates = datesOfMonth(query.month).filter((date) => date <= today);
      if (dates.length === 0) return [];
      const [from, to] = [dates[0]!, dates.at(-1)!];

      const people = await employeesInScope(
        tx,
        user,
        query.scope,
        query.departmentId,
        from,
        to,
        canSeeAllAttendance(user),
      );
      if (people.length === 0) return [];
      const ids = people.map((p) => p.id);
      const [records, leave, holidays] = await Promise.all([
        tx
          .select()
          .from(attendanceRecords)
          .where(and(between(attendanceRecords.date, from, to), inArray(attendanceRecords.employeeId, ids))),
        leaveBetween(tx, ids, from, to),
        holidaysBetween(tx, from, to),
      ]);

      return people.map((person) => {
        const row: AttendanceSummaryRowDto = {
          employee: { id: person.id, name: person.name, department: person.department },
          workingDays: 0,
          presentDays: 0,
          lateDays: 0,
          lateMinutes: 0,
          absentDays: 0,
          leaveDays: 0,
          workedMinutes: 0,
        };
        for (const date of dates) {
          if (date < person.hireDate) continue;
          const record = records.find((r) => r.employeeId === person.id && r.date === date);
          if (record) {
            row.presentDays++;
            if (record.lateMinutes > 0) row.lateDays++;
            row.lateMinutes += record.lateMinutes;
            if (record.clockOut) row.workedMinutes += minutesBetween(record.clockIn, record.clockOut);
          }
          if (company.weekendDays.includes(weekdayOf(date)) || holidays.has(date)) continue;
          row.workingDays++;
          if (record) continue;
          if (leave.some((l) => l.employeeId === person.id && l.startDate <= date && l.endDate >= date)) {
            row.leaveDays++;
          } else if (date < today) {
            row.absentDays++;
          }
        }
        return row;
      });
    });
  }

  /** Sets one employee's day by hand: a forgotten clock-out, a missed day, a mistake. Empty times remove it. */
  correct(user: AuthUser, input: CorrectAttendanceInput): Promise<AttendanceRecordDto | null> {
    return this.db.run(async (tx, companyId) => {
      const { timezone } = await companyOf(tx, companyId);
      const [existing] = await tx
        .select()
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.employeeId, input.employeeId), eq(attendanceRecords.date, input.date)));

      if (!input.clockIn) {
        if (input.clockOut) throw new BadRequestException('A clock-out needs a clock-in');
        if (existing) await tx.delete(attendanceRecords).where(eq(attendanceRecords.id, existing.id));
        await this.audit.record(tx, {
          action: 'attendance.cleared',
          entityType: 'attendance',
          entityId: existing?.id ?? null,
          changes: input,
        });
        return null;
      }

      const clockIn = zonedInstant(input.date, input.clockIn, timezone);
      let clockOut = input.clockOut ? zonedInstant(input.date, input.clockOut, timezone) : null;
      // An end before the start is the next morning (a night shift).
      if (clockOut && clockOut <= clockIn) clockOut = zonedInstant(addDays(input.date, 1), input.clockOut!, timezone);
      const shift = await shiftOf(tx, input.employeeId);
      const values = {
        clockIn,
        clockOut,
        lateMinutes: lateness(shift, input.date, clockIn, timezone),
        source: 'manual' as const,
        note: input.note ?? null,
        editedByUserId: user.id,
      };

      try {
        const [row] = existing
          ? [await updateVersioned(tx, attendanceRecords, existing.id, existing.version, values)]
          : await tx
              .insert(attendanceRecords)
              .values({ companyId, employeeId: input.employeeId, date: input.date, ...values })
              .returning();
        await this.audit.record(tx, {
          action: 'attendance.corrected',
          entityType: 'attendance',
          entityId: row!.id,
          changes: input,
        });
        return recordDto(row!);
      } catch (error) {
        rethrowConstraint(error, { attendance_records_employee_fk: 'The employee does not exist' });
      }
    });
  }

  // Shifts

  listShifts(): Promise<ShiftDto[]> {
    return this.db.run(async (tx) => {
      const [rows, assigned] = await Promise.all([
        tx.select().from(workShifts).orderBy(desc(workShifts.isDefault), asc(workShifts.name)),
        tx.select().from(employeeShifts),
      ]);
      return rows.map((row) =>
        shiftDto(
          row,
          assigned.filter((a) => a.shiftId === row.id).map((a) => a.employeeId),
        ),
      );
    });
  }

  createShift(input: ShiftInput): Promise<ShiftDto> {
    const { employeeIds, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      try {
        if (values.isDefault) await tx.update(workShifts).set({ isDefault: false });
        const [row] = await tx.insert(workShifts).values({ ...values, companyId }).returning();
        await assign(tx, companyId, row!.id, employeeIds);
        await this.audit.record(tx, { action: 'shift.created', entityType: 'shift', entityId: row!.id, changes: input });
        return shiftDto(row!, employeeIds);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateShift(id: string, input: UpdateShiftInput): Promise<ShiftDto> {
    const { version, employeeIds, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      try {
        if (values.isDefault) await tx.update(workShifts).set({ isDefault: false }).where(ne(workShifts.id, id));
        const row = await updateVersioned(tx, workShifts, id, version, values);
        if (employeeIds) await assign(tx, companyId, id, employeeIds);
        await this.audit.record(tx, { action: 'shift.updated', entityType: 'shift', entityId: id, changes: input });
        const assigned = await tx
          .select({ employeeId: employeeShifts.employeeId })
          .from(employeeShifts)
          .where(eq(employeeShifts.shiftId, id));
        return shiftDto(
          row,
          assigned.map((a) => a.employeeId),
        );
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  /** Its employees fall back to the default shift. Past records keep their lateness. */
  removeShift(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const deleted = await tx.delete(workShifts).where(eq(workShifts.id, id)).returning({ id: workShifts.id });
      if (deleted.length === 0) throw new NotFoundException();
      await this.audit.record(tx, { action: 'shift.deleted', entityType: 'shift', entityId: id });
    });
  }
}

/** Puts exactly these employees on the shift, moving them from any other. */
async function assign(tx: Tx, companyId: string, shiftId: string, employeeIds: string[]) {
  const unique = [...new Set(employeeIds)];
  await tx
    .delete(employeeShifts)
    .where(
      unique.length
        ? or(eq(employeeShifts.shiftId, shiftId), inArray(employeeShifts.employeeId, unique))
        : eq(employeeShifts.shiftId, shiftId),
    );
  if (unique.length) {
    await tx.insert(employeeShifts).values(unique.map((employeeId) => ({ companyId, employeeId, shiftId })));
  }
}

export async function companyOf(tx: Tx, companyId: string) {
  const [row] = await tx
    .select({ timezone: companies.timezone, weekendDays: companies.weekendDays })
    .from(companies)
    .where(eq(companies.id, companyId));
  return row ?? { timezone: 'UTC', weekendDays: [5, 6] };
}

export async function employeeOf(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
    .from(employees)
    .where(eq(employees.userId, userId));
  return row && { id: row.id, name: `${row.firstName} ${row.lastName}` };
}

export async function requireEmployee(tx: Tx, userId: string) {
  const employee = await employeeOf(tx, userId);
  if (!employee) {
    throw new ConflictException({ message: 'Your account is not linked to an employee file', errorCode: 'no_employee' });
  }
  return employee;
}

/** The employee's assigned shift, else the company's default one, else none. */
async function shiftOf(tx: Tx, employeeId: string): Promise<Shift | null> {
  const [assigned] = await tx
    .select({ shift: workShifts })
    .from(employeeShifts)
    .innerJoin(workShifts, eq(workShifts.id, employeeShifts.shiftId))
    .where(eq(employeeShifts.employeeId, employeeId));
  if (assigned) return assigned.shift;
  const [fallback] = await tx.select().from(workShifts).where(eq(workShifts.isDefault, true)).limit(1);
  return fallback ?? null;
}

async function shiftsOf(tx: Tx, employeeIds: string[]): Promise<Map<string, Shift>> {
  const [assigned, [fallback]] = await Promise.all([
    tx
      .select({ employeeId: employeeShifts.employeeId, shift: workShifts })
      .from(employeeShifts)
      .innerJoin(workShifts, eq(workShifts.id, employeeShifts.shiftId))
      .where(inArray(employeeShifts.employeeId, employeeIds)),
    tx.select().from(workShifts).where(eq(workShifts.isDefault, true)).limit(1),
  ]);
  const result = new Map<string, Shift>();
  for (const id of employeeIds) {
    const shift = assigned.find((a) => a.employeeId === id)?.shift ?? fallback;
    if (shift) result.set(id, shift);
  }
  return result;
}

/** Today's record, or one still open from yesterday (a night shift clocking out after midnight). */
async function openOrToday(tx: Tx, employeeId: string, today: string): Promise<RecordRow | null> {
  const rows = await tx
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.employeeId, employeeId),
        or(
          eq(attendanceRecords.date, today),
          and(eq(attendanceRecords.date, addDays(today, -1)), isNull(attendanceRecords.clockOut)),
        ),
      ),
    )
    .orderBy(desc(attendanceRecords.date));
  return rows[0] ?? null;
}

/** Minutes late past the shift start and its grace; 0 without a shift. */
function lateness(shift: Shift | null, date: string, clockIn: Date, timezone: string) {
  if (!shift) return 0;
  const late = minutesBetween(zonedInstant(date, shift.startTime, timezone), clockIn) - shift.graceMinutes;
  return late > 0 ? late + shift.graceMinutes : 0;
}

/** Employees on staff during the dates: a manager's reports, or everyone for HR. */
export async function employeesInScope(
  tx: Tx,
  user: AuthUser,
  scope: 'team' | 'all',
  departmentId: string | undefined,
  from: string,
  to: string,
  /** Whether the user may see everyone (the module's view permission). */
  canSeeAll: boolean,
) {
  const filters: (SQL | undefined)[] = [lte(employees.hireDate, to)];
  filters.push(or(isNull(employees.terminationDate), gte(employees.terminationDate, from)));
  if (scope === 'all') {
    if (!canSeeAll) throw new ForbiddenException();
  } else {
    const me = await employeeOf(tx, user.id);
    if (!me) return [];
    filters.push(eq(employees.managerId, me.id));
  }
  if (departmentId) filters.push(eq(employees.departmentId, departmentId));

  const rows = await tx
    .select({
      id: employees.id,
      firstName: employees.firstName,
      lastName: employees.lastName,
      hireDate: employees.hireDate,
      department: departments.name,
    })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(...filters))
    .orderBy(asc(employees.firstName), asc(employees.lastName));
  return rows.map((r) => ({ ...r, name: `${r.firstName} ${r.lastName}` }));
}

/** Approved leave touching the dates. */
export const leaveBetween = (tx: Tx, employeeIds: string[], from: string, to: string) =>
  tx
    .select({ employeeId: leaveRequests.employeeId, startDate: leaveRequests.startDate, endDate: leaveRequests.endDate })
    .from(leaveRequests)
    .where(
      and(
        inArray(leaveRequests.employeeId, employeeIds),
        eq(leaveRequests.status, 'approved'),
        lte(leaveRequests.startDate, to),
        gte(leaveRequests.endDate, from),
      ),
    );

export async function holidaysBetween(tx: Tx, from: string, to: string) {
  const rows = await tx.select({ date: publicHolidays.date }).from(publicHolidays).where(between(publicHolidays.date, from, to));
  return new Set(rows.map((r) => r.date));
}

function statusOf(day: {
  date: string;
  today: string;
  record: RecordRow | null;
  onLeave: boolean;
  holiday: boolean;
  weekend: boolean;
}): DayStatus {
  if (day.record) return day.record.lateMinutes > 0 ? 'late' : 'present';
  if (day.onLeave) return 'on_leave';
  if (day.holiday) return 'holiday';
  if (day.weekend) return 'weekend';
  return day.date >= day.today ? 'upcoming' : 'absent';
}

const shiftBrief = (shift: Shift) => ({ name: shift.name, startTime: shift.startTime, endTime: shift.endTime });

const shiftDto = (row: Shift, employeeIds: string[]): ShiftDto => ({
  id: row.id,
  name: row.name,
  startTime: row.startTime,
  endTime: row.endTime,
  graceMinutes: row.graceMinutes,
  isDefault: row.isDefault,
  employeeIds,
  version: row.version,
});

const recordDto = (row: RecordRow): AttendanceRecordDto => ({
  id: row.id,
  date: row.date,
  clockIn: iso(row.clockIn)!,
  clockOut: iso(row.clockOut),
  lateMinutes: row.lateMinutes,
  workedMinutes: row.clockOut ? minutesBetween(row.clockIn, row.clockOut) : null,
  source: row.source,
  note: row.note,
});
