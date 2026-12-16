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
    'core.employees.view',
    'core.employees.manage',
    'core.org.manage',
    'core.onboarding.manage',
    'core.requests.manage',
  ],
  recruitment: ['recruitment.jobs.manage', 'recruitment.candidates.view', 'recruitment.candidates.manage'],
  academy: [],
  leave: ['leave.settings.manage', 'leave.requests.view', 'leave.requests.approve'],
  attendance: ['attendance.settings.manage', 'attendance.records.view', 'attendance.records.manage'],
  timesheet: ['timesheet.settings.manage', 'timesheet.reports.view'],
  performance: ['performance.cycles.manage', 'performance.reviews.view'],
  payroll: ['payroll.settings.manage', 'payroll.salaries.manage', 'payroll.runs.manage'],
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
  {
    key: 'hr_manager',
    name: 'HR Manager',
    permissions: [
      'core.users.view',
      'core.audit.view',
      'core.employees.view',
      'core.employees.manage',
      'core.org.manage',
      'core.onboarding.manage',
      'core.requests.manage',
      'leave.settings.manage',
      'leave.requests.view',
      'leave.requests.approve',
      'attendance.settings.manage',
      'attendance.records.view',
      'attendance.records.manage',
      'timesheet.settings.manage',
      'timesheet.reports.view',
      'recruitment.jobs.manage',
      'recruitment.candidates.view',
      'recruitment.candidates.manage',
      'payroll.settings.manage',
      'payroll.salaries.manage',
      'payroll.runs.manage',
      'performance.cycles.manage',
      'performance.reviews.view',
    ],
  },
  { key: 'employee', name: 'Employee', permissions: [] },
] as const satisfies readonly {
  key: string;
  name: string;
  permissions: 'all' | readonly Permission[];
}[];
