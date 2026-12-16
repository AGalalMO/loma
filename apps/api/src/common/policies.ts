import type { Permission } from '@hrms/shared';
import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';

export const hasPermission = (user: AuthUser | null, permission: Permission) =>
  !!user?.permissions.includes(permission);

/**
 * Who may use the core screens. Abilities read the user's permissions, which roles grant and which
 * count only while the company has the module (see `effectivePermissions`).
 * A module adds a policy of its own, next to its code, the same way.
 */
@Policy()
export class CorePolicy {
  manageCompany(user: AuthUser | null) {
    return hasPermission(user, 'core.company.manage');
  }

  viewUsers(user: AuthUser | null) {
    return hasPermission(user, 'core.users.view') || hasPermission(user, 'core.users.manage');
  }

  manageUsers(user: AuthUser | null) {
    return hasPermission(user, 'core.users.manage');
  }

  /** Roles are listed to whoever assigns them to users, too. */
  viewRoles(user: AuthUser | null) {
    return hasPermission(user, 'core.roles.manage') || hasPermission(user, 'core.users.manage');
  }

  manageRoles(user: AuthUser | null) {
    return hasPermission(user, 'core.roles.manage');
  }

  viewAudit(user: AuthUser | null) {
    return hasPermission(user, 'core.audit.view');
  }

  viewEmployees(user: AuthUser | null) {
    return hasPermission(user, 'core.employees.view') || hasPermission(user, 'core.employees.manage');
  }

  manageEmployees(user: AuthUser | null) {
    return hasPermission(user, 'core.employees.manage');
  }

  /** Departments and job titles are listed to whoever views employees, to filter and fill forms. */
  viewOrg(user: AuthUser | null) {
    return this.viewEmployees(user) || hasPermission(user, 'core.org.manage');
  }

  manageOrg(user: AuthUser | null) {
    return hasPermission(user, 'core.org.manage');
  }

  /** Onboarding and offboarding checklists and their templates. */
  manageOnboarding(user: AuthUser | null) {
    return hasPermission(user, 'core.onboarding.manage');
  }

  /** Approving employees' letter, loan and expense requests. */
  manageRequests(user: AuthUser | null) {
    return hasPermission(user, 'core.requests.manage');
  }
}

/** The product owner's back office: creating and suspending companies. */
@Policy()
export class PlatformPolicy {
  manage(user: AuthUser | null) {
    return !!user?.isPlatformAdmin;
  }
}

/** Any signed-in user, of a company or of the platform: their own profile and preferences. */
@Policy()
export class SelfPolicy {
  use(user: AuthUser | null) {
    return !!user;
  }
}
