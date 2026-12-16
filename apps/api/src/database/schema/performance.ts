import type { GoalStatus, ReviewCycleStatus, ReviewStatus } from '@hrms/shared';
import { boolean, date, foreignKey, index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { at, id, stamps, tenantIsolation } from './columns.js';
import { companies, users } from './core.js';
import { employees } from './employees.js';

const companyId = () =>
  uuid('company_id')
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

/** A review round, e.g. "2026 annual review". Launching it creates one review per employee. */
export const reviewCycles = pgTable(
  'review_cycles',
  {
    id: id(),
    companyId: companyId(),
    name: text('name').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    dueDate: date('due_date').notNull(),
    selfReview: boolean('self_review').notNull().default(true),
    status: text('status').$type<ReviewCycleStatus>().notNull().default('draft'),
    launchedAt: at('launched_at'),
    ...stamps(),
  },
  (t) => [
    unique('review_cycles_company_name_key').on(t.companyId, t.name),
    unique('review_cycles_id_company_key').on(t.id, t.companyId),
    tenantIsolation('review_cycles'),
  ],
).enableRLS();

/**
 * One employee's review in a cycle: their self part, then their reviewer's part. The reviewer is the
 * employee's manager when the cycle was launched; with none, HR fills the manager part.
 */
export const performanceReviews = pgTable(
  'performance_reviews',
  {
    id: id(),
    companyId: companyId(),
    cycleId: uuid('cycle_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    reviewerEmployeeId: uuid('reviewer_employee_id'),
    status: text('status').$type<ReviewStatus>().notNull(),
    selfRating: integer('self_rating'),
    selfStrengths: text('self_strengths'),
    selfImprovements: text('self_improvements'),
    selfSubmittedAt: at('self_submitted_at'),
    managerRating: integer('manager_rating'),
    managerStrengths: text('manager_strengths'),
    managerImprovements: text('manager_improvements'),
    managerSubmittedAt: at('manager_submitted_at'),
    managerUserId: uuid('manager_user_id'),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: 'performance_reviews_cycle_fk',
      columns: [t.cycleId, t.companyId],
      foreignColumns: [reviewCycles.id, reviewCycles.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'performance_reviews_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'performance_reviews_reviewer_fk',
      columns: [t.reviewerEmployeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }),
    foreignKey({
      name: 'performance_reviews_manager_user_fk',
      columns: [t.managerUserId, t.companyId],
      foreignColumns: [users.id, users.companyId],
    }),
    unique('performance_reviews_cycle_employee_key').on(t.cycleId, t.employeeId),
    index('performance_reviews_reviewer_idx').on(t.reviewerEmployeeId),
    index('performance_reviews_employee_idx').on(t.employeeId),
    tenantIsolation('performance_reviews'),
  ],
).enableRLS();

/** An employee's objective, optionally tied to a cycle, with progress the employee or manager updates. */
export const performanceGoals = pgTable(
  'performance_goals',
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid('employee_id').notNull(),
    cycleId: uuid('cycle_id'),
    title: text('title').notNull(),
    description: text('description'),
    weight: integer('weight').notNull().default(0),
    dueDate: date('due_date'),
    progress: integer('progress').notNull().default(0),
    status: text('status').$type<GoalStatus>().notNull().default('not_started'),
    ...stamps(),
  },
  (t) => [
    foreignKey({
      name: 'performance_goals_employee_fk',
      columns: [t.employeeId, t.companyId],
      foreignColumns: [employees.id, employees.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'performance_goals_cycle_fk',
      columns: [t.cycleId, t.companyId],
      foreignColumns: [reviewCycles.id, reviewCycles.companyId],
    }),
    index('performance_goals_employee_idx').on(t.employeeId),
    tenantIsolation('performance_goals'),
  ],
).enableRLS();
