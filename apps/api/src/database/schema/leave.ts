import type { LeaveStatus } from '@hrms/shared';
import {
  boolean,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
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

/** Annual, sick, unpaid…: each company sets its own, with the days granted per year. */
export const leaveTypes = pgTable(
  'leave_types',
  {
    id: id(),
    companyId: companyId(),
    name: text('name').notNull(),
    daysPerYear: numeric('days_per_year', { precision: 5, scale: 1, mode: 'number' }).notNull(),
    paid: boolean('paid').notNull().default(true),
    /** A supporting document (e.g. a sick note) must be attached before approval. */
    requiresDocument: boolean('requires_document').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    ...stamps(),
  },
  (t) => [
    unique('leave_types_company_name_key').on(t.companyId, t.name),
    unique('leave_types_id_company_key').on(t.id, t.companyId),
    tenantIsolation('leave_types'),
  ],
).enableRLS();

/** Days off for everyone; they don't count as leave days. */
export const publicHolidays = pgTable(
  'public_holidays',
  {
    id: id(),
    companyId: companyId(),
    date: date('date').notNull(),
    name: text('name').notNull(),
    ...stamps(),
  },
  (t) => [unique('public_holidays_company_date_key').on(t.companyId, t.date), tenantIsolation('public_holidays')],
).enableRLS();

export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    leaveTypeId: uuid('leave_type_id').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    /** Working days charged, counted when the request was made. */
    days: numeric('days', { precision: 5, scale: 1, mode: 'number' }).notNull(),
    reason: text('reason'),
    status: text('status').$type<LeaveStatus>().notNull().default('pending'),
    decidedByUserId: uuid('decided_by_user_id'),
    decidedAt: at('decided_at'),
    decisionNote: text('decision_note'),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: 'leave_requests_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'leave_requests_type_fk',
      columns: [t.leaveTypeId, t.companyId],
      foreignColumns: [leaveTypes.id, leaveTypes.companyId],
    }),
    foreignKey({
      name: 'leave_requests_decided_by_fk',
      columns: [t.decidedByUserId, t.companyId],
      foreignColumns: [users.id, users.companyId],
    }),
    unique('leave_requests_id_company_key').on(t.id, t.companyId),
    index('leave_requests_employee_start_idx').on(t.employeeId, t.startDate),
    index('leave_requests_company_status_idx').on(t.companyId, t.status),
    tenantIsolation('leave_requests'),
  ],
).enableRLS();

/** Supporting documents on a request, such as a sick note. The file itself is in `FileStorage`. */
export const leaveAttachments = pgTable(
  'leave_attachments',
  {
    id: id(),
    companyId: companyId(),
    leaveRequestId: uuid('leave_request_id').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    storageKey: text('storage_key').notNull(),
    uploadedByUserId: uuid('uploaded_by_user_id'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'leave_attachments_request_fk',
      columns: [t.leaveRequestId, t.companyId],
      foreignColumns: [leaveRequests.id, leaveRequests.companyId],
    }).onDelete('cascade'),
    index('leave_attachments_request_idx').on(t.leaveRequestId),
    tenantIsolation('leave_attachments'),
  ],
).enableRLS();
