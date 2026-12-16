import { ALL_PERMISSIONS, effectiveModules, effectivePermissions } from '@hrms/shared';
import { Injectable } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import { SystemDb, type Tx } from '../database/database.js';
import { companies, employees, roles, userRoles, users } from '../database/schema/index.js';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from './auth-user.js';

/** Builds the request's user from the database: account, company, modules and permissions. */
@Injectable()
export class AuthUserLoader {
  constructor(private readonly systemDb: SystemDb) {}

  /** The user, or null when they can't use the product now: gone, deactivated, or their company suspended. */
  load(userId: string): Promise<AuthUser | null> {
    return this.systemDb.run((tx) => loadAuthUser(tx, userId));
  }
}

export async function loadAuthUser(tx: Tx, userId: string): Promise<AuthUser | null> {
  const [row] = await tx
    .select({ user: users, company: companies })
    .from(users)
    .leftJoin(companies, eq(companies.id, users.companyId))
    .where(eq(users.id, userId));

  if (!row || !row.user.isActive) return null;
  const { user, company } = row;

  if (user.isPlatformAdmin) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      locale: user.locale ?? 'en',
      isPlatformAdmin: true,
      company: null,
      companyId: null,
      permissions: [],
      hasEmployee: false,
      isManager: false,
    };
  }

  if (!company || company.status !== 'active') return null;

  const granted = await tx
    .select({ key: roles.key, isSystem: roles.isSystem, permissions: roles.permissions })
    .from(userRoles)
    .innerJoin(roles, and(eq(roles.id, userRoles.roleId), eq(roles.companyId, company.id)))
    .where(eq(userRoles.userId, user.id));

  // The user's employee file, and whether anyone still employed reports to it.
  const report = alias(employees, 'report');
  const [file] = await tx
    .select({ id: employees.id, reportId: report.id })
    .from(employees)
    .leftJoin(
      report,
      and(eq(report.managerId, employees.id), eq(report.companyId, company.id), ne(report.status, 'terminated')),
    )
    .where(and(eq(employees.userId, user.id), eq(employees.companyId, company.id)))
    .limit(1);

  const modules = effectiveModules(company.modules);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    locale: user.locale ?? company.defaultLocale,
    isPlatformAdmin: false,
    company: { id: company.id, slug: company.slug, name: company.name, modules },
    companyId: company.id,
    permissions: effectivePermissions(
      // The company admin role always holds every permission, including ones added in later
      // releases, which its stored list predates.
      granted.flatMap((role) =>
        role.isSystem && role.key === 'company_admin' ? [...ALL_PERMISSIONS] : role.permissions,
      ),
      modules,
    ),
    hasEmployee: !!file,
    isManager: !!file?.reportId,
  };
}
