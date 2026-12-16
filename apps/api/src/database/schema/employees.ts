import type { ContractType, EmployeeStatus, Gender } from '@hrms/shared';
import { date, foreignKey, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { id, stamps, tenantIsolation } from './columns.js';
import { companies, users } from './core.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

export const departments = pgTable(
  'departments',
  { id: id(), companyId: companyId(), name: text('name').notNull(), ...stamps() },
  (t) => [
    unique('departments_company_name_key').on(t.companyId, t.name),
    unique('departments_id_company_key').on(t.id, t.companyId),
    tenantIsolation('departments'),
  ],
).enableRLS();

export const jobTitles = pgTable(
  'job_titles',
  { id: id(), companyId: companyId(), name: text('name').notNull(), ...stamps() },
  (t) => [
    unique('job_titles_company_name_key').on(t.companyId, t.name),
    unique('job_titles_id_company_key').on(t.id, t.companyId),
    tenantIsolation('job_titles'),
  ],
).enableRLS();

/**
 * A person on the company's staff. Not every employee signs in; `userId` links the one who does.
 * Every reference is paired with company_id, so a row can't point into another company.
 */
export const employees = pgTable(
  'employees',
  {
    id: id(),
    companyId: companyId(),
    employeeNo: text('employee_no').notNull(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    workEmail: text('work_email'),
    phone: text('phone'),
    gender: text('gender').$type<Gender>(),
    birthDate: date('birth_date'),
    nationalId: text('national_id'),
    address: text('address'),
    departmentId: uuid('department_id'),
    jobTitleId: uuid('job_title_id'),
    managerId: uuid('manager_id'),
    userId: uuid('user_id'),
    hireDate: date('hire_date').notNull(),
    contractType: text('contract_type').$type<ContractType>().notNull(),
    status: text('status').$type<EmployeeStatus>().notNull().default('active'),
    terminationDate: date('termination_date'),
    notes: text('notes'),
    ...stamps(),
  },
  (t) => [
    unique('employees_company_no_key').on(t.companyId, t.employeeNo),
    unique('employees_company_user_key').on(t.companyId, t.userId),
    unique('employees_id_company_key').on(t.id, t.companyId),
    // Deleting a department, title or manager is refused while employees still point at it.
    foreignKey({
      name: 'employees_department_fk',
      columns: [t.departmentId, t.companyId],
      foreignColumns: [departments.id, departments.companyId],
    }),
    foreignKey({
      name: 'employees_job_title_fk',
      columns: [t.jobTitleId, t.companyId],
      foreignColumns: [jobTitles.id, jobTitles.companyId],
    }),
    foreignKey({
      name: 'employees_manager_fk',
      columns: [t.managerId, t.companyId],
      foreignColumns: [t.id, t.companyId],
    }),
    foreignKey({
      name: 'employees_user_fk',
      columns: [t.userId, t.companyId],
      foreignColumns: [users.id, users.companyId],
    }),
    index('employees_department_idx').on(t.departmentId),
    index('employees_manager_idx').on(t.managerId),
    tenantIsolation('employees'),
  ],
).enableRLS();
