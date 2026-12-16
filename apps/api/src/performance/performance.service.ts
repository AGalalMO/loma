import type {
  GoalDto,
  GoalInput,
  GoalQuery,
  MyPerformanceDto,
  PerformanceReviewDto,
  ReviewCycleActionInput,
  ReviewCycleDto,
  ReviewCycleInput,
  ReviewPartInput,
  ReviewQuery,
  UpdateGoalInput,
  UpdateReviewCycleInput,
} from '@hrms/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, lte, ne, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../auth/auth-user.js';
import { employeeOf, requireEmployee } from '../attendance/attendance.service.js';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { iso } from '../common/pagination.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  departments,
  employees,
  jobTitles,
  performanceGoals,
  performanceReviews,
  reviewCycles,
} from '../database/schema/index.js';
import { canManagePerformance, canSeeAllPerformance } from './performance.policy.js';

const CONSTRAINTS = {
  review_cycles_company_name_key: 'A review cycle with this name already exists',
  performance_goals_cycle_fk: 'The review cycle does not exist',
  performance_goals_employee_fk: 'The employee does not exist',
};

const wrongStatus = (message: string) => new ConflictException({ message, errorCode: 'wrong_status' });

const reviewer = alias(employees, 'reviewer');

@Injectable()
export class PerformanceService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  me(user: AuthUser): Promise<MyPerformanceDto> {
    return this.db.run(async (tx) => {
      const employee = await employeeOf(tx, user.id);
      if (!employee) return { employee: null, reviews: [], goals: [] };
      const [reviews, goals] = await Promise.all([
        selectReviews(tx)
          .where(eq(performanceReviews.employeeId, employee.id))
          .orderBy(desc(reviewCycles.startDate))
          .limit(20),
        selectGoals(tx)
          .where(eq(performanceGoals.employeeId, employee.id))
          .orderBy(asc(performanceGoals.dueDate), asc(performanceGoals.createdAt)),
      ]);
      return {
        employee,
        reviews: reviews.map((r) => reviewDto(r, user)),
        goals: goals.map((g) => goalDto(g, user, employee.id)),
      };
    });
  }

  // Cycles

  listCycles(): Promise<ReviewCycleDto[]> {
    return this.db.run(async (tx) => {
      const [cycles, counts] = await Promise.all([
        tx.select().from(reviewCycles).orderBy(desc(reviewCycles.startDate)),
        tx
          .select({
            cycleId: performanceReviews.cycleId,
            total: count(),
            completed: sql<number>`count(*) filter (where ${performanceReviews.status} = 'completed')`.mapWith(Number),
          })
          .from(performanceReviews)
          .groupBy(performanceReviews.cycleId),
      ]);
      return cycles.map((c) => cycleDto(c, counts.find((n) => n.cycleId === c.id)));
    });
  }

  createCycle(input: ReviewCycleInput): Promise<ReviewCycleDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(reviewCycles).values({ ...input, companyId }).returning();
        await this.audit.record(tx, { action: 'review_cycle.created', entityType: 'review_cycle', entityId: row!.id, changes: input });
        return cycleDto(row!);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateCycle(id: string, input: UpdateReviewCycleInput): Promise<ReviewCycleDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      const cycle = await findCycle(tx, id);
      if (cycle.status === 'closed') throw wrongStatus('A closed cycle cannot be changed');
      // Once launched, the period and the self-review step are fixed: reviews already exist for them.
      if (
        cycle.status !== 'draft' &&
        (values.startDate !== undefined || values.endDate !== undefined || values.selfReview !== undefined)
      ) {
        throw wrongStatus('Only the name and due date of a launched cycle can change');
      }
      const start = values.startDate ?? cycle.startDate;
      const end = values.endDate ?? cycle.endDate;
      if (end < start) throw new BadRequestException({ message: 'Ends before it starts', errorCode: 'invalid_period' });
      try {
        const row = await updateVersioned(tx, reviewCycles, id, version, values);
        await this.audit.record(tx, { action: 'review_cycle.updated', entityType: 'review_cycle', entityId: id, changes: input });
        return cycleDto(row);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  /** launch: draft → active, creating a review for every current employee; close / reopen. */
  cycleAction(id: string, input: ReviewCycleActionInput): Promise<ReviewCycleDto> {
    return this.db.run(async (tx, companyId) => {
      const cycle = await findCycle(tx, id);
      const from = { launch: 'draft', close: 'active', reopen: 'closed' } as const;
      if (cycle.status !== from[input.action]) throw wrongStatus(`The cycle is ${cycle.status}`);

      if (input.action === 'launch') {
        const people = await tx
          .select({ id: employees.id, managerId: employees.managerId })
          .from(employees)
          .where(and(ne(employees.status, 'terminated'), lte(employees.hireDate, cycle.endDate)));
        if (people.length === 0) {
          throw new ConflictException({ message: 'There are no employees to review', errorCode: 'no_employees' });
        }
        await tx.insert(performanceReviews).values(
          people.map((p) => ({
            companyId,
            cycleId: id,
            employeeId: p.id,
            reviewerEmployeeId: p.managerId,
            status: cycle.selfReview ? ('self_review' as const) : ('manager_review' as const),
          })),
        );
      }

      const status = { launch: 'active', close: 'closed', reopen: 'active' } as const;
      const row = await updateVersioned(tx, reviewCycles, id, input.version, {
        status: status[input.action],
        ...(input.action === 'launch' ? { launchedAt: new Date() } : {}),
      });
      await this.audit.record(tx, { action: `review_cycle.${input.action}`, entityType: 'review_cycle', entityId: id });
      const [counts] = await tx
        .select({
          cycleId: performanceReviews.cycleId,
          total: count(),
          completed: sql<number>`count(*) filter (where ${performanceReviews.status} = 'completed')`.mapWith(Number),
        })
        .from(performanceReviews)
        .where(eq(performanceReviews.cycleId, id))
        .groupBy(performanceReviews.cycleId);
      return cycleDto(row, counts);
    });
  }

  removeCycle(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const cycle = await findCycle(tx, id);
      if (cycle.status !== 'draft') throw wrongStatus('Only a draft cycle can be deleted');
      // A composite FK can't "set null" without nulling company_id too, so goals are unlinked here.
      await tx.update(performanceGoals).set({ cycleId: null }).where(eq(performanceGoals.cycleId, id));
      await tx.delete(reviewCycles).where(eq(reviewCycles.id, id));
      await this.audit.record(tx, { action: 'review_cycle.deleted', entityType: 'review_cycle', entityId: id });
    });
  }

  // Reviews

  listReviews(user: AuthUser, query: ReviewQuery): Promise<PerformanceReviewDto[]> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.scope === 'all') {
        if (!canSeeAllPerformance(user)) throw new ForbiddenException();
      } else {
        const me = await employeeOf(tx, user.id);
        if (!me) return [];
        filters.push(eq(performanceReviews.reviewerEmployeeId, me.id));
      }
      if (query.cycleId) filters.push(eq(performanceReviews.cycleId, query.cycleId));
      if (query.status) filters.push(eq(performanceReviews.status, query.status));
      const rows = await selectReviews(tx)
        .where(and(...filters))
        .orderBy(desc(reviewCycles.startDate), asc(employees.firstName), asc(employees.lastName))
        .limit(1000);
      return rows.map((r) => reviewDto(r, user));
    });
  }

  getReview(user: AuthUser, id: string): Promise<PerformanceReviewDto> {
    return this.db.run(async (tx) => reviewDto(await findReview(tx, user, id), user));
  }

  saveSelf(user: AuthUser, id: string, input: ReviewPartInput): Promise<PerformanceReviewDto> {
    return this.db.run(async (tx) => {
      const row = await findReview(tx, user, id);
      const dto = reviewDto(row, user);
      if (!dto.canEditSelf) {
        if (row.employeeUserId !== user.id) throw new ForbiddenException();
        throw wrongStatus('The self review is closed');
      }
      if (input.submit && input.rating == null) throw ratingRequired();
      await updateVersioned(tx, performanceReviews, id, input.version, {
        selfRating: input.rating,
        selfStrengths: input.strengths,
        selfImprovements: input.improvements,
        ...(input.submit ? { selfSubmittedAt: new Date(), status: 'manager_review' as const } : {}),
      });
      await this.audit.record(tx, {
        action: input.submit ? 'review.self_submitted' : 'review.self_saved',
        entityType: 'performance_review',
        entityId: id,
      });
      return reviewDto(await findReview(tx, user, id), user);
    });
  }

  saveManager(user: AuthUser, id: string, input: ReviewPartInput): Promise<PerformanceReviewDto> {
    return this.db.run(async (tx) => {
      const row = await findReview(tx, user, id);
      const dto = reviewDto(row, user);
      if (!dto.canEditManager) {
        if (!isReviewerOf(row, user)) throw new ForbiddenException();
        throw wrongStatus(row.review.status === 'self_review' ? 'The employee has not submitted yet' : 'The review is closed');
      }
      if (input.submit && input.rating == null) throw ratingRequired();
      await updateVersioned(tx, performanceReviews, id, input.version, {
        managerRating: input.rating,
        managerStrengths: input.strengths,
        managerImprovements: input.improvements,
        managerUserId: user.id,
        ...(input.submit ? { managerSubmittedAt: new Date(), status: 'completed' as const } : {}),
      });
      await this.audit.record(tx, {
        action: input.submit ? 'review.manager_submitted' : 'review.manager_saved',
        entityType: 'performance_review',
        entityId: id,
      });
      return reviewDto(await findReview(tx, user, id), user);
    });
  }

  // Goals

  listGoals(user: AuthUser, query: GoalQuery): Promise<GoalDto[]> {
    return this.db.run(async (tx) => {
      const me = await employeeOf(tx, user.id);
      const employeeId = query.employeeId ?? me?.id;
      if (!employeeId) return [];
      const target = await findEmployee(tx, employeeId);
      if (!canEditGoalsOf(user, target, me?.id) && !canSeeAllPerformance(user)) throw new NotFoundException();
      const filters: (SQL | undefined)[] = [eq(performanceGoals.employeeId, employeeId)];
      if (query.cycleId) filters.push(eq(performanceGoals.cycleId, query.cycleId));
      const rows = await selectGoals(tx)
        .where(and(...filters))
        .orderBy(asc(performanceGoals.dueDate), asc(performanceGoals.createdAt));
      return rows.map((g) => goalDto(g, user, me?.id));
    });
  }

  createGoal(user: AuthUser, input: GoalInput): Promise<GoalDto> {
    const { employeeId: requested, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      const me = requested ? await employeeOf(tx, user.id) : await requireEmployee(tx, user.id);
      const employeeId = requested ?? me!.id;
      const target = await findEmployee(tx, employeeId);
      if (!canEditGoalsOf(user, target, me?.id)) throw new ForbiddenException();
      if (values.cycleId) await openCycle(tx, values.cycleId);
      try {
        const [row] = await tx.insert(performanceGoals).values({ ...values, employeeId, companyId }).returning();
        await this.audit.record(tx, { action: 'goal.created', entityType: 'goal', entityId: row!.id, changes: input });
        return goalDto((await selectGoals(tx).where(eq(performanceGoals.id, row!.id)))[0]!, user, me?.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateGoal(user: AuthUser, id: string, input: UpdateGoalInput): Promise<GoalDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      const me = await employeeOf(tx, user.id);
      const goal = await findGoal(tx, id);
      if (!canEditGoalsOf(user, goal, me?.id)) throw new ForbiddenException();
      if (values.cycleId) await openCycle(tx, values.cycleId);
      // Reaching 100% marks it done unless a status was chosen.
      if (values.progress === 100 && values.status === undefined) values.status = 'done';
      try {
        await updateVersioned(tx, performanceGoals, id, version, values);
        await this.audit.record(tx, { action: 'goal.updated', entityType: 'goal', entityId: id, changes: input });
        return goalDto((await selectGoals(tx).where(eq(performanceGoals.id, id)))[0]!, user, me?.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  removeGoal(user: AuthUser, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const me = await employeeOf(tx, user.id);
      const goal = await findGoal(tx, id);
      if (!canEditGoalsOf(user, goal, me?.id)) throw new ForbiddenException();
      await tx.delete(performanceGoals).where(eq(performanceGoals.id, id));
      await this.audit.record(tx, { action: 'goal.deleted', entityType: 'goal', entityId: id });
    });
  }
}

const ratingRequired = () =>
  new BadRequestException({ message: 'Choose a rating before submitting', errorCode: 'rating_required' });

// Cycles

type CycleRow = typeof reviewCycles.$inferSelect;

async function findCycle(tx: Tx, id: string) {
  const [row] = await tx.select().from(reviewCycles).where(eq(reviewCycles.id, id));
  if (!row) throw new NotFoundException();
  return row;
}

/** Goals can be tied only to a cycle that is still open. */
async function openCycle(tx: Tx, id: string) {
  const cycle = await findCycle(tx, id);
  if (cycle.status === 'closed') throw wrongStatus('The review cycle is closed');
}

function cycleDto(c: CycleRow, counts?: { total: number; completed: number }): ReviewCycleDto {
  return {
    id: c.id,
    name: c.name,
    startDate: c.startDate,
    endDate: c.endDate,
    dueDate: c.dueDate,
    selfReview: c.selfReview,
    status: c.status,
    launchedAt: iso(c.launchedAt),
    total: counts?.total ?? 0,
    completed: counts?.completed ?? 0,
    version: c.version,
  };
}

// Reviews

const selectReviews = (tx: Tx) =>
  tx
    .select({
      review: performanceReviews,
      cycle: {
        id: reviewCycles.id,
        name: reviewCycles.name,
        status: reviewCycles.status,
        dueDate: reviewCycles.dueDate,
        selfReview: reviewCycles.selfReview,
      },
      employeeFirst: employees.firstName,
      employeeLast: employees.lastName,
      employeeUserId: employees.userId,
      department: departments.name,
      jobTitle: jobTitles.name,
      reviewerFirst: reviewer.firstName,
      reviewerLast: reviewer.lastName,
      reviewerUserId: reviewer.userId,
    })
    .from(performanceReviews)
    .innerJoin(reviewCycles, eq(reviewCycles.id, performanceReviews.cycleId))
    .innerJoin(employees, eq(employees.id, performanceReviews.employeeId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(jobTitles, eq(jobTitles.id, employees.jobTitleId))
    .leftJoin(reviewer, eq(reviewer.id, performanceReviews.reviewerEmployeeId));

type ReviewRow = Awaited<ReturnType<typeof selectReviews>>[number];

/** The reviewer, or HR when the employee has no manager. Never the employee themself. */
const isReviewerOf = (row: ReviewRow, user: AuthUser) =>
  row.employeeUserId !== user.id &&
  (row.reviewerUserId === user.id || (!row.review.reviewerEmployeeId && canManagePerformance(user)));

/** The review, if the user is its employee, its reviewer or HR; otherwise it doesn't exist for them. */
async function findReview(tx: Tx, user: AuthUser, id: string) {
  const [row] = await selectReviews(tx).where(eq(performanceReviews.id, id));
  if (!row) throw new NotFoundException();
  if (row.employeeUserId !== user.id && !isReviewerOf(row, user) && !canSeeAllPerformance(user)) {
    throw new NotFoundException();
  }
  return row;
}

function reviewDto(row: ReviewRow, user: AuthUser): PerformanceReviewDto {
  const r = row.review;
  const owner = row.employeeUserId === user.id;
  const reviewerHere = isReviewerOf(row, user);
  const hr = canSeeAllPerformance(user) && !owner;
  const active = row.cycle.status === 'active';
  const selfVisible = owner || hr || (reviewerHere && !!r.selfSubmittedAt);
  const managerVisible = hr || reviewerHere || (owner && r.status === 'completed');
  return {
    id: r.id,
    cycle: row.cycle,
    employee: {
      id: r.employeeId,
      name: `${row.employeeFirst} ${row.employeeLast}`,
      department: row.department,
      jobTitle: row.jobTitle,
    },
    reviewer:
      r.reviewerEmployeeId && row.reviewerFirst
        ? { id: r.reviewerEmployeeId, name: `${row.reviewerFirst} ${row.reviewerLast}` }
        : null,
    status: r.status,
    self: selfVisible
      ? {
          rating: r.selfRating,
          strengths: r.selfStrengths,
          improvements: r.selfImprovements,
          submittedAt: iso(r.selfSubmittedAt),
        }
      : null,
    manager: managerVisible
      ? {
          rating: r.managerRating,
          strengths: r.managerStrengths,
          improvements: r.managerImprovements,
          submittedAt: iso(r.managerSubmittedAt),
        }
      : null,
    canEditSelf: owner && active && r.status === 'self_review',
    canEditManager: reviewerHere && active && r.status === 'manager_review',
    version: r.version,
  };
}

// Goals

const selectGoals = (tx: Tx) =>
  tx
    .select({
      goal: performanceGoals,
      employeeFirst: employees.firstName,
      employeeLast: employees.lastName,
      employeeUserId: employees.userId,
      managerId: employees.managerId,
      cycleName: reviewCycles.name,
    })
    .from(performanceGoals)
    .innerJoin(employees, eq(employees.id, performanceGoals.employeeId))
    .leftJoin(reviewCycles, eq(reviewCycles.id, performanceGoals.cycleId));

type GoalRow = Awaited<ReturnType<typeof selectGoals>>[number];

async function findEmployee(tx: Tx, id: string) {
  const [row] = await tx
    .select({ employeeUserId: employees.userId, managerId: employees.managerId })
    .from(employees)
    .where(eq(employees.id, id));
  if (!row) throw new NotFoundException();
  return row;
}

async function findGoal(tx: Tx, id: string) {
  const [row] = await tx
    .select({ employeeUserId: employees.userId, managerId: employees.managerId })
    .from(performanceGoals)
    .innerJoin(employees, eq(employees.id, performanceGoals.employeeId))
    .where(eq(performanceGoals.id, id));
  if (!row) throw new NotFoundException();
  return row;
}

/** The employee, their direct manager, and HR who manage performance. */
const canEditGoalsOf = (
  user: AuthUser,
  target: { employeeUserId: string | null; managerId: string | null },
  myEmployeeId: string | undefined,
) =>
  target.employeeUserId === user.id ||
  (!!myEmployeeId && target.managerId === myEmployeeId) ||
  canManagePerformance(user);

function goalDto(row: GoalRow, user: AuthUser, myEmployeeId: string | undefined): GoalDto {
  const g = row.goal;
  return {
    id: g.id,
    employee: { id: g.employeeId, name: `${row.employeeFirst} ${row.employeeLast}` },
    cycle: g.cycleId && row.cycleName ? { id: g.cycleId, name: row.cycleName } : null,
    title: g.title,
    description: g.description,
    weight: g.weight,
    dueDate: g.dueDate,
    progress: g.progress,
    status: g.status,
    canEdit: canEditGoalsOf(user, row, myEmployeeId),
    version: g.version,
  };
}

