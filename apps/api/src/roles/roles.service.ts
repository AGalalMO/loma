import type { RoleDto, UpdateRoleInput, UpsertRoleInput } from '@hrms/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { asc, count, desc, eq } from 'drizzle-orm';
import { AuditService } from '../common/audit.service.js';
import { rethrowConstraint } from '../common/db-errors.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import { roles, userRoles } from '../database/schema/index.js';

const CONSTRAINTS = { roles_company_name_key: 'A role with this name already exists' };

@Injectable()
export class RolesService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  list(): Promise<RoleDto[]> {
    return this.db.run((tx) => selectRoles(tx));
  }

  create(input: UpsertRoleInput): Promise<RoleDto> {
    return this.db.run(async (tx, companyId) => {
      try {
        const [role] = await tx
          .insert(roles)
          .values({ companyId, name: input.name, description: input.description ?? null, permissions: input.permissions })
          .returning({ id: roles.id });
        await this.audit.record(tx, { action: 'role.created', entityType: 'role', entityId: role!.id, changes: input });
        return await findRole(tx, role!.id);
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
    });
  }

  update(id: string, input: UpdateRoleInput): Promise<RoleDto> {
    return this.db.run(async (tx) => {
      const current = await findRole(tx, id);
      const { version, ...values } = input;
      // The company admin role always holds every permission (see the session loader), so its
      // list isn't editable; its name and description are.
      if (current.key === 'company_admin' && current.isSystem) delete (values as Partial<UpsertRoleInput>).permissions;
      try {
        await updateVersioned(tx, roles, id, version, { ...values, description: values.description ?? null });
      } catch (error) {
        rethrowConstraint(error, CONSTRAINTS);
      }
      await this.audit.record(tx, { action: 'role.updated', entityType: 'role', entityId: id, changes: input });
      return findRole(tx, id);
    });
  }

  remove(id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const role = await findRole(tx, id);
      if (role.isSystem) {
        throw new ConflictException({ message: 'Built-in roles can’t be deleted', errorCode: 'system_role' });
      }
      if (role.userCount > 0) {
        throw new ConflictException({
          message: 'Remove this role from its users before deleting it',
          errorCode: 'role_in_use',
        });
      }
      await tx.delete(roles).where(eq(roles.id, id));
      await this.audit.record(tx, { action: 'role.deleted', entityType: 'role', entityId: id, changes: { name: role.name } });
    });
  }
}

async function selectRoles(tx: Tx, id?: string): Promise<RoleDto[]> {
  const rows = await tx
    .select({ role: roles, userCount: count(userRoles.userId) })
    .from(roles)
    .leftJoin(userRoles, eq(userRoles.roleId, roles.id))
    .where(id ? eq(roles.id, id) : undefined)
    .groupBy(roles.id)
    // Built-in roles first, then the company's own, by name.
    .orderBy(desc(roles.isSystem), asc(roles.name));
  return rows.map(({ role, userCount }) => ({
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    permissions: role.permissions,
    isSystem: role.isSystem,
    userCount,
    version: role.version,
  }));
}

async function findRole(tx: Tx, id: string): Promise<RoleDto> {
  const [role] = await selectRoles(tx, id);
  if (!role) throw new NotFoundException('Role not found');
  return role;
}
