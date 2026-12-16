import type { ExpenseCategory, LeaveStatus, LetterType, RequestType } from '@hrms/shared';
import { boolean, date, foreignKey, index, integer, numeric, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { at, id, stamps, tenantIsolation } from './columns.js';
import { companies, users } from './core.js';
import { employees } from './employees.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

/** An employee's request to HR: a letter, a loan or advance, or an expense claim. */
export const employeeRequests = pgTable(
  'employee_requests',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    type: text('type').$type<RequestType>().notNull(),
    status: text('status').$type<LeaveStatus>().notNull().default('pending'),
    note: text('note'),
    letterType: text('letter_type').$type<LetterType>(),
    addressedTo: text('addressed_to'),
    includeSalary: boolean('include_salary').notNull().default(false),
    amount: numeric('amount', { precision: 14, scale: 2, mode: 'number' }),
    installments: integer('installments'),
    startMonth: text('start_month'),
    /** Expense: set when a payroll reimburses it. */
    paidInMonth: text('paid_in_month'),
    decidedByUserId: uuid('decided_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: at('decided_at'),
    decisionNote: text('decision_note'),
    ...stamps(),
  },
  (t) => [
    unique('employee_requests_id_company_key').on(t.id, t.companyId),
    foreignKey({
      name: 'employee_requests_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    index('employee_requests_employee_idx').on(t.employeeId),
    index('employee_requests_company_status_idx').on(t.companyId, t.status),
    tenantIsolation('employee_requests'),
  ],
).enableRLS();

export const expenseLines = pgTable(
  'expense_lines',
  {
    id: id(),
    companyId: companyId(),
    requestId: uuid('request_id').notNull(),
    position: integer('position').notNull(),
    date: date('date').notNull(),
    category: text('category').$type<ExpenseCategory>().notNull(),
    description: text('description').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2, mode: 'number' }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'expense_lines_request_fk',
      columns: [t.requestId, t.companyId],
      foreignColumns: [employeeRequests.id, employeeRequests.companyId],
    }).onDelete('cascade'),
    index('expense_lines_request_idx').on(t.requestId),
    tenantIsolation('expense_lines'),
  ],
).enableRLS();

/** Receipts attached to an expense claim (or any request). */
export const requestAttachments = pgTable(
  'request_attachments',
  {
    id: id(),
    companyId: companyId(),
    requestId: uuid('request_id').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    storageKey: text('storage_key').notNull(),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'request_attachments_request_fk',
      columns: [t.requestId, t.companyId],
      foreignColumns: [employeeRequests.id, employeeRequests.companyId],
    }).onDelete('cascade'),
    index('request_attachments_request_idx').on(t.requestId),
    tenantIsolation('request_attachments'),
  ],
).enableRLS();
