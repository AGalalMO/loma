import {
  boolean,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, stamps, tenantIsolation } from './columns.js';
import { companies } from './core.js';
import { employees } from './employees.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

const named = (table: string) =>
  pgTable(
    table,
    {
      id: id(),
      companyId: companyId(),
      name: text('name').notNull(),
      color: text('color'),
      isActive: boolean('is_active').notNull().default(true),
      ...stamps(),
    },
    (t) => [
      unique(`${table}_company_name_key`).on(t.companyId, t.name),
      unique(`${table}_id_company_key`).on(t.id, t.companyId),
      tenantIsolation(table),
    ],
  ).enableRLS();

/** Kinds of project (client work, internal, R&D…), coloured in reports. */
export const projectTypes = named('project_types');

/** What the time was spent on inside a project: development, support, meetings, learning… */
export const timesheetActivities = named('timesheet_activities');

export const projects = pgTable(
  'projects',
  {
    id: id(),
    companyId: companyId(),
    name: text('name').notNull(),
    code: text('code'),
    customer: text('customer'),
    typeId: uuid('type_id'),
    budgetHours: numeric('budget_hours', { precision: 10, scale: 2, mode: 'number' }),
    openToAll: boolean('open_to_all').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    ...stamps(),
  },
  (t) => [
    unique('projects_company_name_key').on(t.companyId, t.name),
    unique('projects_id_company_key').on(t.id, t.companyId),
    foreignKey({
      name: 'projects_type_fk',
      columns: [t.typeId, t.companyId],
      foreignColumns: [projectTypes.id, projectTypes.companyId],
    }),
    tenantIsolation('projects'),
  ],
).enableRLS();

/** Who works on a project, from when until when (open-ended without an end). */
export const projectAllocations = pgTable(
  'project_allocations',
  {
    id: id(),
    companyId: companyId(),
    projectId: uuid('project_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date'),
  },
  (t) => [
    foreignKey({
      name: 'project_allocations_project_fk',
      columns: [t.projectId, t.companyId],
      foreignColumns: [projects.id, projects.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'project_allocations_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    index('project_allocations_employee_idx').on(t.employeeId),
    index('project_allocations_project_idx').on(t.projectId),
    tenantIsolation('project_allocations'),
  ],
).enableRLS();

/** Hours an employee logged on a day, on a project and optionally an activity. */
export const timesheetEntries = pgTable(
  'timesheet_entries',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    date: date('date').notNull(),
    projectId: uuid('project_id').notNull(),
    activityId: uuid('activity_id'),
    hours: numeric('hours', { precision: 4, scale: 2, mode: 'number' }).notNull(),
    comment: text('comment'),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: 'timesheet_entries_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    // A project or activity with logged hours can't be deleted; deactivate it instead.
    foreignKey({
      name: 'timesheet_entries_project_fk',
      columns: [t.projectId, t.companyId],
      foreignColumns: [projects.id, projects.companyId],
    }),
    foreignKey({
      name: 'timesheet_entries_activity_fk',
      columns: [t.activityId, t.companyId],
      foreignColumns: [timesheetActivities.id, timesheetActivities.companyId],
    }),
    index('timesheet_entries_employee_date_idx').on(t.employeeId, t.date),
    index('timesheet_entries_company_date_idx').on(t.companyId, t.date),
    index('timesheet_entries_project_idx').on(t.projectId),
    tenantIsolation('timesheet_entries'),
  ],
).enableRLS();
