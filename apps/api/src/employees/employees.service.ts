import type {
  CreateEmployeeInput,
  EmployeeAccountInput,
  EmployeeWithLoginDto,
  EmployeeDto,
  EmployeeQuery,
  OrgChartNode,
  Paginated,
  UpdateEmployeeInput,
} from '@hrms/shared';
import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CredentialsService } from '../auth/credentials.service.js';
import { linkEmployeeByEmail } from './auto-link.js';
import { hasPermission } from '../common/policies.js';
import { and, asc, count, eq, ilike, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { AuditService } from '../common/audit.service.js';
import { escapeLike, rethrowConstraint } from '../common/db-errors.js';
import { iso, offsetOf, paginated } from '../common/pagination.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { departments, employees, jobTitles, roles, userRoles, users } from '../database/schema/index.js';

const CONSTRAINTS = {
  employees_company_no_key: 'An employee with this number already exists',
  employees_company_user_key: 'This user account is already linked to another employee',
  employees_department_fk: 'The department does not exist',
  employees_job_title_fk: 'The job title does not exist',
  employees_manager_fk: 'The manager does not exist',
  employees_user_fk: 'The user account does not exist',
  users_company_email_key: 'A user with this email already exists',
  user_roles_role_fk: 'One of the roles does not exist',
};

const managers = alias(employees, 'managers');

@Injectable()
export class EmployeesService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly credentials: CredentialsService,
  ) {}

  list(query: EmployeeQuery): Promise<Paginated<EmployeeDto>> {
    return this.db.run(async (tx) => {
      const filters: (SQL | undefined)[] = [];
      if (query.q) {
        const term = `%${escapeLike(query.q)}%`;
        filters.push(
          or(
            ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, term),
            ilike(employees.employeeNo, term),
            ilike(employees.workEmail, term),
          ),
        );
      }
      if (query.departmentId) filters.push(eq(employees.departmentId, query.departmentId));
      if (query.status) filters.push(eq(employees.status, query.status));
      const where = and(...filters);

      const [{ total }] = (await tx.select({ total: count() }).from(employees).where(where)) as [
        { total: number },
      ];
      const rows = await selectEmployees(tx)
        .where(where)
        .orderBy(asc(employees.firstName), asc(employees.lastName), asc(employees.id))
        .limit(query.pageSize)
        .offset(offsetOf(query));
      return paginated(rows.map(toDto), total, query);
    });
  }

  get(id: string): Promise<EmployeeDto> {
    return this.db.run((tx) => findEmployee(tx, id));
  }

  /** The signed-in user's own file, or null when no employee is linked to their account. */
  mine(userId: string): Promise<EmployeeDto | null> {
    return this.db.run(async (tx) => {
      const [row] = await selectEmployees(tx).where(eq(employees.userId, userId));
      return row ? toDto(row) : null;
    });
  }

  /** Everyone still on staff, with who they report to. */
  orgChart(): Promise<OrgChartNode[]> {
    return this.db.run(async (tx) => {
      const rows = await tx
        .select({
          id: employees.id,
          firstName: employees.firstName,
          lastName: employees.lastName,
          managerId: employees.managerId,
          jobTitle: jobTitles.name,
          department: departments.name,
        })
        .from(employees)
        .leftJoin(departments, eq(departments.id, employees.departmentId))
        .leftJoin(jobTitles, eq(jobTitles.id, employees.jobTitleId))
        .where(ne(employees.status, 'terminated'))
        .orderBy(asc(employees.firstName), asc(employees.lastName));
      return rows.map(({ firstName, lastName, ...row }) => ({ ...row, name: `${firstName} ${lastName}` }));
    });
  }

  create(input: CreateEmployeeInput, actor: AuthUser): Promise<EmployeeWithLoginDto> {
    const { account, ...values } = input;
    if (account) assertMayGrant(actor, account);
    return this.db.run(async (tx, companyId) => {
      let id: string;
      try {
        const [row] = await tx
          .insert(employees)
          .values({ ...values, companyId })
          .returning({ id: employees.id });
        id = row!.id;
        await this.audit.record(tx, { action: 'employee.created', entityType: 'employee', entityId: id, changes: values });
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      let login: EmployeeWithLoginDto['login'] = null;
      if (account) {
        login = await this.giveLogin(tx, companyId, id, `${values.firstName} ${values.lastName}`, account, values.workEmail);
      } else if (!values.userId && values.workEmail) {
        await this.autoLink(tx, id, values.workEmail);
      }
      return { ...(await findEmployee(tx, id)), login };
    });
  }

  /** Gives an employee who has none a sign-in account, linked to their file. */
  createAccount(id: string, account: EmployeeAccountInput, actor: AuthUser): Promise<EmployeeWithLoginDto> {
    assertMayGrant(actor, account);
    return this.db.run(async (tx, companyId) => {
      const [row] = await tx
        .select({
          userId: employees.userId,
          firstName: employees.firstName,
          lastName: employees.lastName,
          workEmail: employees.workEmail,
        })
        .from(employees)
        .where(eq(employees.id, id));
      if (!row) throw new NotFoundException();
      if (row.userId) {
        throw new ConflictException({ message: 'This employee already has an account', errorCode: 'has_account' });
      }
      const login = await this.giveLogin(tx, companyId, id, `${row.firstName} ${row.lastName}`, account, row.workEmail);
      return { ...(await findEmployee(tx, id)), login };
    });
  }

  /**
   * Links the file to the unlinked login with that email if there is one; otherwise opens a login with a
   * generated password, which is returned (to show HR once) and stored only as a hash.
   */
  private async giveLogin(
    tx: Tx,
    companyId: string,
    employeeId: string,
    name: string,
    account: EmployeeAccountInput,
    workEmail: string | null | undefined,
  ): Promise<EmployeeWithLoginDto['login']> {
    const email = account.email ?? workEmail;
    if (!email) {
      throw new BadRequestException({ message: 'Enter a work email or a login email', errorCode: 'email_required' });
    }
    if (await linkEmployeeByEmail(tx, employeeId, email)) {
      await this.audit.record(tx, { action: 'employee.account_linked', entityType: 'employee', entityId: employeeId, changes: { by: 'email' } });
      return null;
    }
    const password = generatePassword();
    try {
      await this.openAccount(tx, companyId, employeeId, name, email, account.roleIds, await this.credentials.hash(password));
    } catch (error) {
      rethrowConstraint(error, CONSTRAINTS);
    }
    return { email, password };
  }

  private async autoLink(tx: Tx, employeeId: string, workEmail: string) {
    const userId = await linkEmployeeByEmail(tx, employeeId, workEmail);
    if (userId) {
      await this.audit.record(tx, {
        action: 'employee.account_linked',
        entityType: 'employee',
        entityId: employeeId,
        changes: { userId, by: 'email' },
      });
    }
  }

  private async openAccount(
    tx: Tx,
    companyId: string,
    employeeId: string,
    name: string,
    email: string,
    chosenRoleIds: string[],
    passwordHash: string,
  ) {
    const [user] = await tx
      .insert(users)
      .values({ companyId, name, email, passwordHash })
      .returning({ id: users.id });
    const roleIds = chosenRoleIds.length
      ? [...new Set(chosenRoleIds)]
      : (await tx.select({ id: roles.id }).from(roles).where(eq(roles.key, 'employee'))).map((r) => r.id);
    if (roleIds.length) {
      await tx.insert(userRoles).values(roleIds.map((roleId) => ({ userId: user!.id, roleId, companyId })));
    }
    await tx.update(employees).set({ userId: user!.id }).where(eq(employees.id, employeeId));
    await this.audit.record(tx, {
      action: 'user.created',
      entityType: 'user',
      entityId: user!.id,
      changes: { name, email, roleIds, employeeId },
    });
  }

  update(id: string, input: UpdateEmployeeInput): Promise<EmployeeDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx) => {
      if (values.managerId) await assertNoManagerCycle(tx, id, values.managerId);
      const [before] = await tx.select({ workEmail: employees.workEmail }).from(employees).where(eq(employees.id, id));
      let row: typeof employees.$inferSelect;
      try {
        row = await updateVersioned(tx, employees, id, version, values);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await this.audit.record(tx, { action: 'employee.updated', entityType: 'employee', entityId: id, changes: input });
      // Only a new work email triggers the match, so an HR unlink isn't undone on the next save.
      if (!row.userId && row.workEmail && row.workEmail !== before?.workEmail) {
        await this.autoLink(tx, id, row.workEmail);
      }
      return findEmployee(tx, id);
    });
  }
}

const selectEmployees = (tx: Tx) =>
  tx
    .select({
      employee: employees,
      department: { id: departments.id, name: departments.name },
      jobTitle: { id: jobTitles.id, name: jobTitles.name },
      manager: { id: managers.id, firstName: managers.firstName, lastName: managers.lastName },
      user: { id: users.id, name: users.name, email: users.email },
    })
    .from(employees)
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(jobTitles, eq(jobTitles.id, employees.jobTitleId))
    .leftJoin(managers, eq(managers.id, employees.managerId))
    .leftJoin(users, eq(users.id, employees.userId))
    .$dynamic();

type Row = Awaited<ReturnType<typeof selectEmployees>>[number];

async function findEmployee(tx: Tx, id: string): Promise<EmployeeDto> {
  const [row] = await selectEmployees(tx).where(eq(employees.id, id));
  if (!row) throw new NotFoundException('Employee not found');
  return toDto(row);
}

/** A manager can't be the employee, nor anyone who reports to them, directly or further down. */
async function assertNoManagerCycle(tx: Tx, employeeId: string, managerId: string) {
  let current: string | null = managerId;
  for (let depth = 0; current && depth < 100; depth++) {
    if (current === employeeId) {
      throw new ConflictException({
        message: 'An employee cannot report to themselves or to someone who reports to them',
        errorCode: 'manager_cycle',
      });
    }
    const [next] = await tx
      .select({ managerId: employees.managerId })
      .from(employees)
      .where(eq(employees.id, current));
    current = next?.managerId ?? null;
  }
}

function toDto({ employee: e, department, jobTitle, manager, user }: Row): EmployeeDto {
  return {
    id: e.id,
    employeeNo: e.employeeNo,
    firstName: e.firstName,
    lastName: e.lastName,
    fullName: `${e.firstName} ${e.lastName}`,
    workEmail: e.workEmail,
    phone: e.phone,
    gender: e.gender,
    birthDate: e.birthDate,
    nationalId: e.nationalId,
    address: e.address,
    department,
    jobTitle,
    manager: manager && { id: manager.id, name: `${manager.firstName} ${manager.lastName}` },
    user,
    hireDate: e.hireDate,
    contractType: e.contractType,
    status: e.status,
    terminationDate: e.terminationDate,
    notes: e.notes,
    createdAt: iso(e.createdAt)!,
    version: e.version,
  };
}

/** HR with employees.manage may open an account with the default Employee role; other roles need users.manage. */
function assertMayGrant(actor: AuthUser, account: EmployeeAccountInput) {
  if (account.roleIds.length && !hasPermission(actor, 'core.users.manage')) {
    throw new ForbiddenException({ message: 'Choosing roles needs permission to manage users', errorCode: 'forbidden' });
  }
}

/** A 12-character password without look-alike characters (0/O, 1/l/I), easy to read out or type. */
function generatePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 12 }, () => chars[randomInt(chars.length)]).join('');
}
