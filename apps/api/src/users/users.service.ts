import type { CreateUserInput, ListQuery, Paginated, UpdateUserInput, UserDto } from '@hrms/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SessionService } from '@nestjs/authentication';
import { and, asc, count, eq, ilike, inArray, or } from 'drizzle-orm';
import { CredentialsService } from '../auth/credentials.service.js';
import { AuditService } from '../common/audit.service.js';
import { escapeLike, rethrowConstraint } from '../common/db-errors.js';
import { iso, offsetOf, paginated } from '../common/pagination.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { employees, roles, userRoles, users } from '../database/schema/index.js';
import { linkUserByEmail } from '../employees/auto-link.js';

const CONSTRAINTS = {
  users_company_email_key: 'A user with this email already exists',
  user_roles_role_fk: 'One of the roles does not exist',
};

@Injectable()
export class UsersService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly credentials: CredentialsService,
    private readonly sessions: SessionService,
  ) {}

  list(query: ListQuery): Promise<Paginated<UserDto>> {
    return this.db.run(async (tx) => {
      const term = query.q && `%${escapeLike(query.q)}%`;
      const where = term ? or(ilike(users.name, term), ilike(users.email, term)) : undefined;

      const [{ total }] = (await tx.select({ total: count() }).from(users).where(where)) as [{ total: number }];
      const rows = await tx
        .select()
        .from(users)
        .where(where)
        .orderBy(asc(users.name), asc(users.id))
        .limit(query.pageSize)
        .offset(offsetOf(query));

      return paginated(await withRoles(tx, rows), total, query);
    });
  }

  get(id: string): Promise<UserDto> {
    return this.db.run((tx) => findUser(tx, id));
  }

  async create(input: CreateUserInput): Promise<UserDto> {
    const passwordHash = await this.credentials.hash(input.password);
    return this.db.run(async (tx, companyId) => {
      try {
        const [user] = await tx
          .insert(users)
          .values({ companyId, name: input.name, email: input.email, passwordHash })
          .returning({ id: users.id });
        await setRoles(tx, companyId, user!.id, input.roleIds);
        const employeeId = await linkUserByEmail(tx, user!.id, input.email);
        await this.audit.record(tx, {
          action: 'user.created',
          entityType: 'user',
          entityId: user!.id,
          changes: { name: input.name, email: input.email, roleIds: input.roleIds, linkedEmployeeId: employeeId },
        });
        return await findUser(tx, user!.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  async update(id: string, input: UpdateUserInput, actorId: string): Promise<UserDto> {
    const { version, roleIds, ...values } = input;
    if (id === actorId && values.isActive === false) {
      throw new ConflictException({ message: "You can't deactivate your own account", errorCode: 'self_deactivate' });
    }

    const result = await this.db.run(async (tx, companyId) => {
      try {
        await updateVersioned(tx, users, id, version, values);
        if (roleIds) await setRoles(tx, companyId, id, roleIds);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      // Checked after the change, in the same transaction, so it rolls back with it.
      await assertCompanyKeepsAnAdmin(tx);
      await this.audit.record(tx, { action: 'user.updated', entityType: 'user', entityId: id, changes: input });
      return findUser(tx, id);
    });

    // A deactivated user is signed out at once; the session check would refuse them anyway.
    if (values.isActive === false) await this.sessions.revokeAll(id);
    return result;
  }

  async setPassword(id: string, password: string): Promise<void> {
    await this.db.run((tx) => findUser(tx, id)); // 404 for another company's user
    await this.credentials.setPassword(id, password);
    await this.sessions.revokeAll(id);
    await this.db.run((tx) =>
      this.audit.record(tx, { action: 'user.password_set', entityType: 'user', entityId: id }),
    );
  }
}

async function findUser(tx: Tx, id: string): Promise<UserDto> {
  const rows = await tx.select().from(users).where(eq(users.id, id));
  if (rows.length === 0) throw new NotFoundException('User not found');
  return (await withRoles(tx, rows))[0]!;
}

async function withRoles(tx: Tx, rows: (typeof users.$inferSelect)[]): Promise<UserDto[]> {
  const ids = rows.map((row) => row.id);
  const assigned = ids.length
    ? await tx
        .select({ userId: userRoles.userId, id: roles.id, name: roles.name })
        .from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .where(inArray(userRoles.userId, ids))
        .orderBy(asc(roles.name))
    : [];

  const files = ids.length
    ? await tx
        .select({
          userId: employees.userId,
          id: employees.id,
          firstName: employees.firstName,
          lastName: employees.lastName,
        })
        .from(employees)
        .where(inArray(employees.userId, ids))
    : [];

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    isActive: row.isActive,
    lastSignInAt: iso(row.lastSignInAt),
    createdAt: iso(row.createdAt)!,
    roles: assigned.filter((role) => role.userId === row.id).map(({ id, name }) => ({ id, name })),
    employee: (() => {
      const file = files.find((f) => f.userId === row.id);
      return file ? { id: file.id, name: `${file.firstName} ${file.lastName}` } : null;
    })(),
    version: row.version,
  }));
}

/** Replaces a user's roles. Roles of another company fail the composite foreign key. */
async function setRoles(tx: Tx, companyId: string, userId: string, roleIds: string[]) {
  await tx.delete(userRoles).where(eq(userRoles.userId, userId));
  const unique = [...new Set(roleIds)];
  if (unique.length) {
    await tx.insert(userRoles).values(unique.map((roleId) => ({ userId, roleId, companyId })));
  }
}

/** A company must always have an active user holding the company admin role, or nobody could manage it. */
export async function assertCompanyKeepsAnAdmin(tx: Tx) {
  const [row] = await tx
    .select({ total: count() })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(and(eq(roles.key, 'company_admin'), eq(roles.isSystem, true), eq(users.isActive, true)));
  if (!row || row.total === 0) {
    throw new ConflictException({
      message: 'The company needs at least one active Company Admin',
      errorCode: 'last_admin',
    });
  }
}
