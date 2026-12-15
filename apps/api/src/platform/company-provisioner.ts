import { ALL_PERMISSIONS, DEFAULT_ROLES, type CreateCompanyInput, type Permission } from '@hrms/shared';
import type { Tx } from '../database/database.js';
import { auditLogs, companies, roles, userRoles, users } from '../database/schema/index.js';

export interface ProvisionedCompany {
  companyId: string;
  adminUserId: string;
}

/**
 * Creates a company ready to sign in to: the company, its starting roles, and its first admin.
 *
 * Runs in the caller's transaction, which must bypass row-level security (`SystemDb`): the company
 * doesn't exist yet, so no tenant can be set. `passwordHash` is hashed by the caller, which holds
 * the hasher. Used by the platform screen and by the seed script.
 */
export async function provisionCompany(
  tx: Tx,
  input: CreateCompanyInput,
  passwordHash: string,
  actorUserId: string | null,
): Promise<ProvisionedCompany> {
  const [company] = await tx
    .insert(companies)
    .values({ name: input.name, slug: input.slug, modules: input.modules, defaultLocale: input.defaultLocale })
    .returning({ id: companies.id });
  const companyId = company!.id;

  const created = await tx
    .insert(roles)
    .values(
      DEFAULT_ROLES.map((role) => ({
        companyId,
        key: role.key,
        name: role.name,
        permissions: role.permissions === 'all' ? [...ALL_PERMISSIONS] : ([...role.permissions] as Permission[]),
        isSystem: true,
      })),
    )
    .returning({ id: roles.id, key: roles.key });
  const adminRoleId = created.find((role) => role.key === 'company_admin')!.id;

  const [admin] = await tx
    .insert(users)
    .values({ companyId, name: input.admin.name, email: input.admin.email, passwordHash })
    .returning({ id: users.id });
  const adminUserId = admin!.id;

  await tx.insert(userRoles).values({ userId: adminUserId, roleId: adminRoleId, companyId });

  await tx.insert(auditLogs).values({
    companyId,
    actorUserId,
    action: 'company.created',
    entityType: 'company',
    entityId: companyId,
    changes: { name: input.name, slug: input.slug, modules: input.modules, adminEmail: input.admin.email },
  });

  return { companyId, adminUserId };
}
