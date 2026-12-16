import {
  checklistQuerySchema,
  checklistTaskSchema,
  checklistTemplateSchema,
  idParam,
  startChecklistSchema,
  updateChecklistTemplateSchema,
  type ChecklistDto,
  type ChecklistKind,
  type ChecklistQuery,
  type ChecklistTaskInput,
  type ChecklistTemplateDto,
  type ChecklistTemplateInput,
  type StartChecklistInput,
  type UpdateChecklistTemplateInput,
} from '@hrms/shared';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, type SQL } from 'drizzle-orm';
import type { AuthUser } from '../auth/auth-user.js';
import { employeeOf } from '../attendance/attendance.service.js';
import { addDays } from '../attendance/zoned-time.js';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { iso } from '../common/pagination.js';
import { CorePolicy, hasPermission, SelfPolicy } from '../common/policies.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { checklistTasks, checklistTemplates, employeeChecklists, employees, users } from '../database/schema/index.js';

const CONSTRAINTS = {
  checklist_templates_company_name_key: 'A template with this name already exists',
  employee_checklists_employee_fk: 'The employee does not exist',
};

const isHr = (user: AuthUser) => hasPermission(user, 'core.onboarding.manage');

/** Copies a template's tasks onto an employee, due relative to the start date. Also used on hire. */
export async function startChecklist(
  tx: Tx,
  companyId: string,
  employeeId: string,
  template: typeof checklistTemplates.$inferSelect,
  startDate: string,
): Promise<string> {
  const [row] = await tx
    .insert(employeeChecklists)
    .values({ companyId, employeeId, kind: template.kind, name: template.name, startDate })
    .returning({ id: employeeChecklists.id });
  await tx.insert(checklistTasks).values(
    template.tasks.map((task, position) => ({
      companyId,
      checklistId: row!.id,
      position,
      title: task.title,
      assignee: task.assignee,
      dueDate: addDays(startDate, task.dueDays),
    })),
  );
  return row!.id;
}

/** The company's default template of a kind, if it has one. */
export async function defaultTemplate(tx: Tx, kind: ChecklistKind) {
  const [row] = await tx
    .select()
    .from(checklistTemplates)
    .where(and(eq(checklistTemplates.kind, kind), eq(checklistTemplates.isDefault, true)));
  return row;
}

@Injectable()
export class OnboardingService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  // Templates

  listTemplates(): Promise<ChecklistTemplateDto[]> {
    return this.db.run(async (tx) =>
      (await tx.select().from(checklistTemplates).orderBy(asc(checklistTemplates.kind), asc(checklistTemplates.name))).map(
        templateDto,
      ),
    );
  }

  createTemplate(input: ChecklistTemplateInput): Promise<ChecklistTemplateDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        if (input.isDefault) await clearDefault(tx, input.kind);
        const [row] = await tx.insert(checklistTemplates).values({ ...input, companyId }).returning();
        await this.audit.record(tx, { action: 'checklist_template.created', entityType: 'checklist_template', entityId: row!.id, changes: input });
        return templateDto(row!);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  updateTemplate(id: string, input: UpdateChecklistTemplateInput): Promise<ChecklistTemplateDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      try {
        if (values.isDefault) {
          const [current] = await tx.select({ kind: checklistTemplates.kind }).from(checklistTemplates).where(eq(checklistTemplates.id, id));
          if (!current) throw new NotFoundException();
          await clearDefault(tx, values.kind ?? current.kind, id);
        }
        const row = await updateVersioned(tx, checklistTemplates, id, version, values);
        await this.audit.record(tx, { action: 'checklist_template.updated', entityType: 'checklist_template', entityId: id, changes: input });
        return templateDto(row);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  removeTemplate(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const [row] = await tx.delete(checklistTemplates).where(eq(checklistTemplates.id, id)).returning({ name: checklistTemplates.name });
      if (!row) throw new NotFoundException();
      await this.audit.record(tx, { action: 'checklist_template.deleted', entityType: 'checklist_template', entityId: id, changes: row });
    });
  }

  // Checklists

  list(user: AuthUser, query: ChecklistQuery): Promise<ChecklistDto[]> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.kind) filters.push(eq(employeeChecklists.kind, query.kind));
      if (query.status === 'open') filters.push(isNull(employeeChecklists.completedAt));
      if (query.status === 'completed') filters.push(isNotNull(employeeChecklists.completedAt));
      return loadChecklists(tx, and(...filters), await viewerOf(tx, user));
    });
  }

  /** Open checklists where the signed-in employee has tasks: their own, and their reports'. */
  mine(user: AuthUser): Promise<ChecklistDto[]> {
    return this.db.run(async (tx) => {
      const viewer = await viewerOf(tx, user);
      if (!viewer.employeeId) return [];
      const lists = await loadChecklists(
        tx,
        and(
          isNull(employeeChecklists.completedAt),
          or(eq(employeeChecklists.employeeId, viewer.employeeId), eq(employees.managerId, viewer.employeeId)),
        ),
        viewer,
      );
      // A manager sees only the tasks that are theirs on a report's list; the employee all of their own.
      return lists
        .map((list) =>
          list.employee.id === viewer.employeeId
            ? list
            : { ...list, tasks: list.tasks.filter((task) => task.assignee === 'manager') },
        )
        .filter((list) => list.tasks.length > 0);
    });
  }

  start(user: AuthUser, input: StartChecklistInput): Promise<ChecklistDto> {
    return this.db.run(async (tx, companyId) => {
      const [template] = await tx.select().from(checklistTemplates).where(eq(checklistTemplates.id, input.templateId));
      if (!template) throw new NotFoundException();
      try {
        const id = await startChecklist(tx, companyId, input.employeeId, template, input.startDate);
        await this.audit.record(tx, { action: 'checklist.started', entityType: 'checklist', entityId: id, changes: input });
        return (await loadChecklists(tx, eq(employeeChecklists.id, id), await viewerOf(tx, user)))[0]!;
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  remove(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const [row] = await tx.delete(employeeChecklists).where(eq(employeeChecklists.id, id)).returning({ name: employeeChecklists.name });
      if (!row) throw new NotFoundException();
      await this.audit.record(tx, { action: 'checklist.deleted', entityType: 'checklist', entityId: id, changes: row });
    });
  }

  /** Ticks or unticks a task; the checklist completes when every task is done. */
  setTask(user: AuthUser, taskId: string, input: ChecklistTaskInput): Promise<ChecklistDto> {
    return this.db.run(async (tx) => {
      const [task] = await tx
        .select({
          assignee: checklistTasks.assignee,
          checklistId: checklistTasks.checklistId,
          employeeId: employeeChecklists.employeeId,
          managerId: employees.managerId,
        })
        .from(checklistTasks)
        .innerJoin(employeeChecklists, eq(employeeChecklists.id, checklistTasks.checklistId))
        .innerJoin(employees, eq(employees.id, employeeChecklists.employeeId))
        .where(eq(checklistTasks.id, taskId));
      if (!task) throw new NotFoundException();
      const viewer = await viewerOf(tx, user);
      if (!canComplete(viewer, task)) throw new ForbiddenException();

      await tx
        .update(checklistTasks)
        .set(input.done ? { doneAt: new Date(), doneByUserId: user.id } : { doneAt: null, doneByUserId: null })
        .where(eq(checklistTasks.id, taskId));
      const [open] = await tx
        .select({ id: checklistTasks.id })
        .from(checklistTasks)
        .where(and(eq(checklistTasks.checklistId, task.checklistId), isNull(checklistTasks.doneAt)))
        .limit(1);
      await tx
        .update(employeeChecklists)
        .set({ completedAt: open ? null : new Date(), updatedAt: new Date() })
        .where(eq(employeeChecklists.id, task.checklistId));
      await this.audit.record(tx, {
        action: input.done ? 'checklist.task_done' : 'checklist.task_reopened',
        entityType: 'checklist',
        entityId: task.checklistId,
        changes: { taskId },
      });
      return (await loadChecklists(tx, eq(employeeChecklists.id, task.checklistId), viewer))[0]!;
    });
  }
}

interface Viewer {
  hr: boolean;
  employeeId: string | null;
}

async function viewerOf(tx: Tx, user: AuthUser): Promise<Viewer> {
  const me = await employeeOf(tx, user.id);
  return { hr: isHr(user), employeeId: me?.id ?? null };
}

const canComplete = (
  viewer: Viewer,
  task: { assignee: string; employeeId: string; managerId: string | null },
) =>
  viewer.hr ||
  (!!viewer.employeeId &&
    ((task.assignee === 'employee' && task.employeeId === viewer.employeeId) ||
      (task.assignee === 'manager' && task.managerId === viewer.employeeId)));

async function clearDefault(tx: Tx, kind: ChecklistKind, exceptId?: string) {
  await tx
    .update(checklistTemplates)
    .set({ isDefault: false })
    .where(
      and(
        eq(checklistTemplates.kind, kind),
        eq(checklistTemplates.isDefault, true),
        exceptId ? ne(checklistTemplates.id, exceptId) : undefined,
      ),
    );
}

const templateDto = (row: typeof checklistTemplates.$inferSelect): ChecklistTemplateDto => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  isDefault: row.isDefault,
  tasks: row.tasks,
  version: row.version,
});

async function loadChecklists(tx: Tx, where: SQL | undefined, viewer: Viewer): Promise<ChecklistDto[]> {
  const rows = await tx
    .select({
      list: employeeChecklists,
      employee: {
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        employeeNo: employees.employeeNo,
        managerId: employees.managerId,
      },
    })
    .from(employeeChecklists)
    .innerJoin(employees, eq(employees.id, employeeChecklists.employeeId))
    .where(where)
    .orderBy(desc(employeeChecklists.startDate))
    .limit(300);
  if (!rows.length) return [];
  const tasks = await tx
    .select({ task: checklistTasks, doneBy: users.name })
    .from(checklistTasks)
    .leftJoin(users, eq(users.id, checklistTasks.doneByUserId))
    .where(
      inArray(
        checklistTasks.checklistId,
        rows.map((r) => r.list.id),
      ),
    )
    .orderBy(asc(checklistTasks.position));

  return rows.map(({ list, employee }) => ({
    id: list.id,
    employee: { id: employee.id, name: `${employee.firstName} ${employee.lastName}`, employeeNo: employee.employeeNo },
    kind: list.kind,
    name: list.name,
    startDate: list.startDate,
    status: list.completedAt ? 'completed' : 'open',
    tasks: tasks
      .filter((t) => t.task.checklistId === list.id)
      .map(({ task, doneBy }) => ({
        id: task.id,
        title: task.title,
        assignee: task.assignee,
        dueDate: task.dueDate,
        doneAt: iso(task.doneAt),
        doneBy,
        canComplete: canComplete(viewer, { assignee: task.assignee, employeeId: employee.id, managerId: employee.managerId }),
      })),
    createdAt: iso(list.createdAt)!,
  }));
}

@Controller()
export class OnboardingController {
  constructor(private readonly service: OnboardingService) {}

  @Get('checklist-templates')
  @Can(CorePolicy, 'manageOnboarding')
  listTemplates() {
    return this.service.listTemplates();
  }

  @Post('checklist-templates')
  @Can(CorePolicy, 'manageOnboarding')
  createTemplate(@Body({ schema: checklistTemplateSchema }) body: ChecklistTemplateInput) {
    return this.service.createTemplate(body);
  }

  @Patch('checklist-templates/:id')
  @Can(CorePolicy, 'manageOnboarding')
  updateTemplate(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateChecklistTemplateSchema }) body: UpdateChecklistTemplateInput,
  ) {
    return this.service.updateTemplate(id, body);
  }

  @Delete('checklist-templates/:id')
  @Can(CorePolicy, 'manageOnboarding')
  @HttpCode(204)
  removeTemplate(@Param('id', { schema: idParam }) id: string) {
    return this.service.removeTemplate(id);
  }

  @Get('checklists')
  @Can(CorePolicy, 'manageOnboarding')
  list(@CurrentUser() user: AuthUser, @Query({ schema: checklistQuerySchema }) query: ChecklistQuery) {
    return this.service.list(user, query);
  }

  @Get('checklists/mine')
  @Can(SelfPolicy, 'use')
  mine(@CurrentUser() user: AuthUser) {
    return this.service.mine(user);
  }

  @Post('checklists')
  @Can(CorePolicy, 'manageOnboarding')
  start(@CurrentUser() user: AuthUser, @Body({ schema: startChecklistSchema }) body: StartChecklistInput) {
    return this.service.start(user, body);
  }

  @Delete('checklists/:id')
  @Can(CorePolicy, 'manageOnboarding')
  @HttpCode(204)
  remove(@Param('id', { schema: idParam }) id: string) {
    return this.service.remove(id);
  }

  @Patch('checklists/tasks/:id')
  @Can(SelfPolicy, 'use')
  setTask(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: checklistTaskSchema }) body: ChecklistTaskInput,
  ) {
    return this.service.setTask(user, id, body);
  }
}
