import type { ChecklistKind, DocumentCategory, TaskAssignee, TemplateTask } from '@hrms/shared';
import { boolean, date, foreignKey, index, integer, jsonb, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { at, id, stamps, tenantIsolation } from './columns.js';
import { companies, users } from './core.js';
import { employees } from './employees.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

/** Files kept in an employee's record: contract, ID, passport, certificates… with their expiry. */
export const employeeDocuments = pgTable(
  'employee_documents',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    category: text('category').$type<DocumentCategory>().notNull(),
    title: text('title').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    storageKey: text('storage_key').notNull(),
    issueDate: date('issue_date'),
    expiryDate: date('expiry_date'),
    notes: text('notes'),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: 'employee_documents_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    index('employee_documents_employee_idx').on(t.employeeId),
    index('employee_documents_company_expiry_idx').on(t.companyId, t.expiryDate),
    tenantIsolation('employee_documents'),
  ],
).enableRLS();

/** A reusable list of tasks for joiners or leavers. */
export const checklistTemplates = pgTable(
  'checklist_templates',
  {
    id: id(),
    companyId: companyId(),
    name: text('name').notNull(),
    kind: text('kind').$type<ChecklistKind>().notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    tasks: jsonb('tasks').$type<TemplateTask[]>().notNull(),
    ...stamps(),
  },
  (t) => [
    unique('checklist_templates_company_name_key').on(t.companyId, t.name),
    unique('checklist_templates_id_company_key').on(t.id, t.companyId),
    tenantIsolation('checklist_templates'),
  ],
).enableRLS();

/** A template started for one employee; its tasks are copied so later template edits don't change it. */
export const employeeChecklists = pgTable(
  'employee_checklists',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    kind: text('kind').$type<ChecklistKind>().notNull(),
    name: text('name').notNull(),
    startDate: date('start_date').notNull(),
    completedAt: at('completed_at'),
    ...stamps(),
  },
  (t) => [
    unique('employee_checklists_id_company_key').on(t.id, t.companyId),
    foreignKey({
      name: 'employee_checklists_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    index('employee_checklists_employee_idx').on(t.employeeId),
    tenantIsolation('employee_checklists'),
  ],
).enableRLS();

export const checklistTasks = pgTable(
  'checklist_tasks',
  {
    id: id(),
    companyId: companyId(),
    checklistId: uuid('checklist_id').notNull(),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    assignee: text('assignee').$type<TaskAssignee>().notNull(),
    dueDate: date('due_date').notNull(),
    doneAt: at('done_at'),
    doneByUserId: uuid('done_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    foreignKey({
      name: 'checklist_tasks_checklist_fk',
      columns: [t.checklistId, t.companyId],
      foreignColumns: [employeeChecklists.id, employeeChecklists.companyId],
    }).onDelete('cascade'),
    index('checklist_tasks_checklist_idx').on(t.checklistId),
    tenantIsolation('checklist_tasks'),
  ],
).enableRLS();
