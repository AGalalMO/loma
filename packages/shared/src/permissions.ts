import type { ModuleKey } from './modules.js';

/**
 * Every permission in the product, grouped by the module that owns it.
 * Keys are `<module>.<resource>.<action>`. Roles store these keys; a user's
 * permissions are the union of their roles' keys, limited to the company's modules.
 *
 * Add a module's permissions here when its screens are built.
 */
export const PERMISSIONS = {
  core: [
    'core.company.manage',
    'core.users.view',
    'core.users.manage',
    'core.roles.manage',
    'core.audit.view',
  ],
  recruitment: [],
  academy: [],
  leave: [],
  attendance: [],
  timesheet: [],
  performance: [],
  payroll: [],
  assets: [],
} as const satisfies Record<ModuleKey, readonly string[]>;

export type Permission = (typeof PERMISSIONS)[ModuleKey][number];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS).flat();

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}

export function moduleOfPermission(permission: Permission): ModuleKey {
  return permission.split('.')[0] as ModuleKey;
}

/**
 * The permissions that are in force for a user: granted by a role, and owned by a module the company has.
 * Keys a role still stores for a module the company dropped stay in the role, but grant nothing.
 */
export function effectivePermissions(granted: Iterable<string>, modules: readonly ModuleKey[]): Permission[] {
  const result = new Set<Permission>();
  for (const key of granted) {
    if (isPermission(key) && modules.includes(moduleOfPermission(key))) {
      result.add(key);
    }
  }
  return [...result].sort();
}

/** Roles created for every new company. Company admins can edit or add roles afterwards. */
export const DEFAULT_ROLES = [
  { key: 'company_admin', name: 'Company Admin', permissions: 'all' },
  { key: 'hr_manager', name: 'HR Manager', permissions: ['core.users.view', 'core.audit.view'] },
  { key: 'employee', name: 'Employee', permissions: [] },
] as const satisfies readonly {
  key: string;
  name: string;
  permissions: 'all' | readonly Permission[];
}[];
