import {
  TIMESHEET_DAILY_HOURS,
  type EmployeeEntriesQuery,
  type MyTimesheetDto,
  type ProjectDto,
  type ProjectInput,
  type SaveDayInput,
  type TimesheetEntryDto,
  type TimesheetNamedDto,
  type TimesheetNamedInput,
  type TimesheetReportQuery,
  type TimesheetReportRowDto,
  type UpdateProjectInput,
  type UpdateTimesheetNamedInput,
} from '@hrms/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, between, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import {
  companyOf,
  employeeOf,
  employeesInScope,
  holidaysBetween,
  leaveBetween,
  requireEmployee,
} from '../attendance/attendance.service.js';
import { addDays, localDate, weekdayOf } from '../attendance/zoned-time.js';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  employees,
  projectAllocations,
  projectTypes,
  projects,
  timesheetActivities,
  timesheetEntries,
} from '../database/schema/index.js';
import { canSeeAllTimesheets } from './timesheet.policy.js';

const CONSTRAINTS = {
  project_types_company_name_key: 'A project type with this name already exists',
  timesheet_activities_company_name_key: 'An activity with this name already exists',
  projects_company_name_key: 'A project with this name already exists',
  projects_type_fk: 'The project type does not exist',
  project_allocations_employee_fk: 'One of the employees does not exist',
};

// Project types and activities have the same columns, so one type serves both.
const NAMED = {
  project_type: projectTypes,
  activity: timesheetActivities as unknown as typeof projectTypes,
};
type NamedKind = keyof typeof NAMED;

const MAX_RANGE_DAYS = 92;

function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to && dates.length <= MAX_RANGE_DAYS; date = addDays(date, 1)) dates.push(date);
  return dates;
}

@Injectable()
export class TimesheetService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  // Project types and activities

  listNamed(kind: NamedKind): Promise<TimesheetNamedDto[]> {
    const table = NAMED[kind];
    return this.db.run(async (tx) => (await tx.select().from(table).orderBy(asc(table.name))).map(namedDto));
  }

  createNamed(kind: NamedKind, input: TimesheetNamedInput): Promise<TimesheetNamedDto> {
    const table = NAMED[kind];
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(table).values({ ...input, companyId }).returning();
        await this.audit.record(tx, { action: `${kind}.created`, entityType: kind, entityId: row!.id, changes: input });
        return namedDto(row!);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateNamed(kind: NamedKind, id: string, input: UpdateTimesheetNamedInput): Promise<TimesheetNamedDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      try {
        const row = await updateVersioned(tx, NAMED[kind], id, version, values);
        await this.audit.record(tx, { action: `${kind}.updated`, entityType: kind, entityId: id, changes: input });
        return namedDto(row);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  // Projects

  listProjects(): Promise<ProjectDto[]> {
    return this.db.run(async (tx) => {
      const rows = await tx
        .select({ project: projects, type: { id: projectTypes.id, name: projectTypes.name, color: projectTypes.color } })
        .from(projects)
        .leftJoin(projectTypes, eq(projectTypes.id, projects.typeId))
        .orderBy(asc(projects.name));
      return withDetails(tx, rows);
    });
  }

  createProject(input: ProjectInput): Promise<ProjectDto> {
    const { allocations, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      try {
        const [row] = await tx.insert(projects).values({ ...values, companyId }).returning({ id: projects.id });
        await setAllocations(tx, companyId, row!.id, allocations);
        await this.audit.record(tx, { action: 'project.created', entityType: 'project', entityId: row!.id, changes: input });
        return findProject(tx, row!.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateProject(id: string, input: UpdateProjectInput): Promise<ProjectDto> {
    const { version, allocations, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      try {
        await updateVersioned(tx, projects, id, version, values);
        if (allocations) await setAllocations(tx, companyId, id, allocations);
        await this.audit.record(tx, { action: 'project.updated', entityType: 'project', entityId: id, changes: input });
        return findProject(tx, id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  // The signed-in employee

  me(user: AuthUser, from: string, to: string): Promise<MyTimesheetDto> {
    return this.db.run(async (tx, companyId) => {
      const base = { from, to, dailyHours: TIMESHEET_DAILY_HOURS };
      const employee = await employeeOf(tx, user.id);
      if (!employee) return { ...base, employee: null, workingDates: [], entries: [], projects: [] };

      const company = await companyOf(tx, companyId);
      const today = localDate(new Date(), company.timezone);
      const [entries, calendar, available] = await Promise.all([
        entriesOf(tx, employee.id, from, to),
        workingDatesOf(tx, [employee.id], from, to, company.weekendDays),
        loggableProjects(tx, employee.id, today),
      ]);
      return {
        ...base,
        employee,
        workingDates: calendar.get(employee.id) ?? [],
        entries,
        projects: available.map(({ id, name, color }) => ({ id, name, color })),
      };
    });
  }

  /** Replaces the employee's entries for a day; an empty list clears it. */
  saveDay(user: AuthUser, input: SaveDayInput): Promise<TimesheetEntryDto[]> {
    return this.db.run(async (tx, companyId) => {
      const employee = await requireEmployee(tx, user.id);
      const { timezone } = await companyOf(tx, companyId);
      if (input.date > localDate(new Date(), timezone)) {
        throw new BadRequestException({ message: "Hours can't be logged ahead", errorCode: 'future_date' });
      }

      const allowed = new Set((await loggableProjects(tx, employee.id, input.date)).map((p) => p.id));
      // Entries already on a project stay editable after it closes, so a day can be corrected.
      const existing = await tx
        .select({ projectId: timesheetEntries.projectId })
        .from(timesheetEntries)
        .where(and(eq(timesheetEntries.employeeId, employee.id), eq(timesheetEntries.date, input.date)));
      for (const row of existing) allowed.add(row.projectId);
      if (input.entries.some((entry) => !allowed.has(entry.projectId))) {
        throw new BadRequestException({
          message: "You can't log hours on one of these projects",
          errorCode: 'project_not_allowed',
        });
      }

      await tx
        .delete(timesheetEntries)
        .where(and(eq(timesheetEntries.employeeId, employee.id), eq(timesheetEntries.date, input.date)));
      if (input.entries.length) {
        try {
          await tx.insert(timesheetEntries).values(
            input.entries.map((entry) => ({
              companyId,
              employeeId: employee.id,
              date: input.date,
              projectId: entry.projectId,
              activityId: entry.activityId ?? null,
              hours: entry.hours,
              comment: entry.comment ?? null,
            })),
          );
        } catch (error) {
          rethrowConstraint(error, { timesheet_entries_activity_fk: 'The activity does not exist' });
        }
      }
      await this.audit.record(tx, {
        action: 'timesheet.day_saved',
        entityType: 'timesheet',
        entityId: employee.id,
        changes: input,
      });
      return entriesOf(tx, employee.id, input.date, input.date);
    });
  }

  // Managers and HR

  /** One employee's entries: theirs, their manager's view, or HR's. */
  employeeEntries(user: AuthUser, query: EmployeeEntriesQuery): Promise<TimesheetEntryDto[]> {
    return this.db.run(async (tx) => {
      const [target] = await tx
        .select({ userId: employees.userId, managerId: employees.managerId })
        .from(employees)
        .where(eq(employees.id, query.employeeId));
      if (!target) throw new NotFoundException();
      const me = await employeeOf(tx, user.id);
      const allowed = target.userId === user.id || (!!me && target.managerId === me.id) || canSeeAllTimesheets(user);
      if (!allowed) throw new NotFoundException();
      return entriesOf(tx, query.employeeId, query.from, query.to);
    });
  }

  report(user: AuthUser, query: TimesheetReportQuery): Promise<TimesheetReportRowDto[]> {
    if (query.to < query.from || datesBetween(query.from, query.to).length > MAX_RANGE_DAYS) {
      throw new BadRequestException('Choose a range of at most three months');
    }
    return this.db.run(async (tx, companyId) => {
      const company = await companyOf(tx, companyId);
      const today = localDate(new Date(), company.timezone);
      const to = query.to > today ? today : query.to;
      if (to < query.from) return [];

      const people = await employeesInScope(
        tx,
        user,
        query.scope,
        query.departmentId,
        query.from,
        to,
        canSeeAllTimesheets(user),
      );
      if (people.length === 0) return [];
      const ids = people.map((p) => p.id);

      const [entries, calendar] = await Promise.all([
        tx
          .select({
            employeeId: timesheetEntries.employeeId,
            date: timesheetEntries.date,
            hours: timesheetEntries.hours,
            projectId: projects.id,
            projectName: projects.name,
            activityId: timesheetActivities.id,
            activityName: timesheetActivities.name,
          })
          .from(timesheetEntries)
          .innerJoin(projects, eq(projects.id, timesheetEntries.projectId))
          .leftJoin(timesheetActivities, eq(timesheetActivities.id, timesheetEntries.activityId))
          .where(
            and(
              inArray(timesheetEntries.employeeId, ids),
              between(timesheetEntries.date, query.from, to),
              query.projectId ? eq(timesheetEntries.projectId, query.projectId) : undefined,
            ),
          ),
        workingDatesOf(tx, ids, query.from, to, company.weekendDays),
      ]);

      return people
        .map((person) => {
          const mine = entries.filter((e) => e.employeeId === person.id);
          const working = (calendar.get(person.id) ?? []).filter((date) => date >= person.hireDate);
          const logged = round(mine.reduce((sum, e) => sum + e.hours, 0));
          const target = working.length * TIMESHEET_DAILY_HOURS;
          const loggedDates = new Set(mine.map((e) => e.date));
          return {
            employee: { id: person.id, name: person.name, department: person.department },
            workingDays: working.length,
            targetHours: target,
            loggedHours: logged,
            gapHours: round(logged - target),
            missingDays: working.filter((date) => !loggedDates.has(date)).length,
            byProject: totals(mine.map((e) => ({ id: e.projectId, name: e.projectName, hours: e.hours }))),
            byActivity: totals(mine.map((e) => ({ id: e.activityId, name: e.activityName, hours: e.hours }))),
          };
        })
        .filter((row) => !query.projectId || row.loggedHours > 0);
    });
  }
}

const round = (hours: number) => Math.round(hours * 100) / 100;

function totals<K>(items: { id: K; name: string | null; hours: number }[]) {
  const sums = new Map<K, { id: K; name: string | null; hours: number }>();
  for (const item of items) {
    const sum = sums.get(item.id) ?? { id: item.id, name: item.name, hours: 0 };
    sum.hours = round(sum.hours + item.hours);
    sums.set(item.id, sum);
  }
  return [...sums.values()].sort((a, b) => b.hours - a.hours) as { id: K; name: string; hours: number }[];
}

/** Each employee's dates that expect hours: not weekends, holidays or approved leave. */
async function workingDatesOf(tx: Tx, employeeIds: string[], from: string, to: string, weekendDays: number[]) {
  const [holidays, leave] = await Promise.all([holidaysBetween(tx, from, to), leaveBetween(tx, employeeIds, from, to)]);
  const common = datesBetween(from, to).filter((date) => !weekendDays.includes(weekdayOf(date)) && !holidays.has(date));
  return new Map(
    employeeIds.map((id) => [
      id,
      common.filter((date) => !leave.some((l) => l.employeeId === id && l.startDate <= date && l.endDate >= date)),
    ]),
  );
}

/** Active projects the employee may log on that day: open ones, and those they're allocated to then. */
function loggableProjects(tx: Tx, employeeId: string, date: string) {
  return tx
    .selectDistinct({ id: projects.id, name: projects.name, color: projectTypes.color })
    .from(projects)
    .leftJoin(projectTypes, eq(projectTypes.id, projects.typeId))
    .leftJoin(
      projectAllocations,
      and(
        eq(projectAllocations.projectId, projects.id),
        eq(projectAllocations.employeeId, employeeId),
        lte(projectAllocations.startDate, date),
        or(isNull(projectAllocations.endDate), gte(projectAllocations.endDate, date)),
      ),
    )
    .where(and(eq(projects.isActive, true), or(eq(projects.openToAll, true), sql`${projectAllocations.id} is not null`)))
    .orderBy(asc(projects.name));
}

async function entriesOf(tx: Tx, employeeId: string, from: string, to: string): Promise<TimesheetEntryDto[]> {
  const rows = await tx
    .select({
      entry: timesheetEntries,
      project: { id: projects.id, name: projects.name, color: projectTypes.color },
      activity: { id: timesheetActivities.id, name: timesheetActivities.name },
    })
    .from(timesheetEntries)
    .innerJoin(projects, eq(projects.id, timesheetEntries.projectId))
    .leftJoin(projectTypes, eq(projectTypes.id, projects.typeId))
    .leftJoin(timesheetActivities, eq(timesheetActivities.id, timesheetEntries.activityId))
    .where(and(eq(timesheetEntries.employeeId, employeeId), between(timesheetEntries.date, from, to)))
    .orderBy(asc(timesheetEntries.date), asc(timesheetEntries.createdAt));
  return rows.map(({ entry, project, activity }) => ({
    id: entry.id,
    date: entry.date,
    // Inner join: the project is always there; Drizzle types the nested object as nullable.
    project: project!,
    activity,
    hours: entry.hours,
    comment: entry.comment,
  }));
}

async function setAllocations(tx: Tx, companyId: string, projectId: string, allocations: ProjectInput['allocations']) {
  await tx.delete(projectAllocations).where(eq(projectAllocations.projectId, projectId));
  if (allocations.length) {
    await tx.insert(projectAllocations).values(
      allocations.map((a) => ({
        companyId,
        projectId,
        employeeId: a.employeeId,
        startDate: a.startDate,
        endDate: a.endDate ?? null,
      })),
    );
  }
}

type ProjectRow = {
  project: typeof projects.$inferSelect;
  type: { id: string; name: string; color: string | null } | null;
};

async function findProject(tx: Tx, id: string): Promise<ProjectDto> {
  const rows = await tx
    .select({ project: projects, type: { id: projectTypes.id, name: projectTypes.name, color: projectTypes.color } })
    .from(projects)
    .leftJoin(projectTypes, eq(projectTypes.id, projects.typeId))
    .where(eq(projects.id, id));
  if (rows.length === 0) throw new NotFoundException();
  return (await withDetails(tx, rows))[0]!;
}

/** Adds allocations (with names) and logged hours to projects. */
async function withDetails(tx: Tx, rows: ProjectRow[]): Promise<ProjectDto[]> {
  const ids = rows.map((r) => r.project.id);
  if (ids.length === 0) return [];
  const [allocations, logged] = await Promise.all([
    tx
      .select({
        projectId: projectAllocations.projectId,
        employeeId: projectAllocations.employeeId,
        firstName: employees.firstName,
        lastName: employees.lastName,
        startDate: projectAllocations.startDate,
        endDate: projectAllocations.endDate,
      })
      .from(projectAllocations)
      .innerJoin(employees, eq(employees.id, projectAllocations.employeeId))
      .where(inArray(projectAllocations.projectId, ids))
      .orderBy(asc(employees.firstName)),
    tx
      .select({
        projectId: timesheetEntries.projectId,
        hours: sql<number>`coalesce(sum(${timesheetEntries.hours}), 0)`.mapWith(Number),
      })
      .from(timesheetEntries)
      .where(inArray(timesheetEntries.projectId, ids))
      .groupBy(timesheetEntries.projectId),
  ]);
  return rows.map(({ project: p, type }) => ({
    id: p.id,
    name: p.name,
    code: p.code,
    customer: p.customer,
    type,
    budgetHours: p.budgetHours,
    loggedHours: logged.find((l) => l.projectId === p.id)?.hours ?? 0,
    openToAll: p.openToAll,
    isActive: p.isActive,
    allocations: allocations
      .filter((a) => a.projectId === p.id)
      .map((a) => ({
        employeeId: a.employeeId,
        employeeName: `${a.firstName} ${a.lastName}`,
        startDate: a.startDate,
        endDate: a.endDate,
      })),
    version: p.version,
  }));
}

const namedDto = (row: typeof projectTypes.$inferSelect): TimesheetNamedDto => ({
  id: row.id,
  name: row.name,
  color: row.color,
  isActive: row.isActive,
  version: row.version,
});
