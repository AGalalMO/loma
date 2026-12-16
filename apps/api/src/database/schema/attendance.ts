import {
  boolean,
  date,
  foreignKey,
  index,
  integer,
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

/** Working hours. Times are `HH:MM` in the company's time zone; an end before the start crosses midnight. */
export const workShifts = pgTable(
  'work_shifts',
  {
    id: id(),
    companyId: companyId(),
    name: text('name').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    graceMinutes: integer('grace_minutes').notNull().default(15),
    /** The shift of every employee not assigned to another one. One per company at most (app rule). */
    isDefault: boolean('is_default').notNull().default(false),
    ...stamps(),
  },
  (t) => [
    unique('work_shifts_company_name_key').on(t.companyId, t.name),
    unique('work_shifts_id_company_key').on(t.id, t.companyId),
    tenantIsolation('work_shifts'),
  ],
).enableRLS();

/** Which shift an employee works, when not the default one. */
export const employeeShifts = pgTable(
  'employee_shifts',
  {
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    shiftId: uuid('shift_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.employeeId] }),
    foreignKey({
      name: 'employee_shifts_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'employee_shifts_shift_fk',
      columns: [t.shiftId, t.companyId],
      foreignColumns: [workShifts.id, workShifts.companyId],
    }).onDelete('cascade'),
    index('employee_shifts_shift_idx').on(t.shiftId),
    tenantIsolation('employee_shifts'),
  ],
).enableRLS();

/** One employee's working day: the local date it started on, and when they clocked in and out. */
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    date: date('date').notNull(),
    clockIn: at('clock_in').notNull(),
    clockOut: at('clock_out'),
    lateMinutes: integer('late_minutes').notNull().default(0),
    source: text('source').$type<'self' | 'manual'>().notNull().default('self'),
    note: text('note'),
    editedByUserId: uuid('edited_by_user_id'),
    ...stamps(),
  },
  (t) => [
    unique('attendance_records_employee_date_key').on(t.companyId, t.employeeId, t.date),
    foreignKey({
      name: 'attendance_records_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'attendance_records_edited_by_fk',
      columns: [t.editedByUserId, t.companyId],
      foreignColumns: [users.id, users.companyId],
    }),
    index('attendance_records_company_date_idx').on(t.companyId, t.date),
    tenantIsolation('attendance_records'),
  ],
).enableRLS();
