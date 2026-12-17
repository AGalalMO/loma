import type { Me, ModuleKey, Permission } from '@hrms/shared';
import type { IconName } from '../icons';
import type { MessageKey } from '@/lib/i18n/provider';

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: IconName;
  /** Shown when the user holds any of these. Omitted: everyone in a company. */
  anyOf?: Permission[];
  /** Self-service: only for an account linked to an employee file. */
  self?: true;
  /** A team page: for managers (someone reports to them), or anyone holding `anyOf`. */
  team?: true;
  /** Shown only while the company has this module. */
  module?: ModuleKey;
}

export interface NavSection {
  title?: MessageKey;
  items: NavItem[];
}

/**
 * The menu. A module adds its section here, gated by its permissions, which only count while the
 * company subscribes to the module (the API computes that), so an unsubscribed module never shows.
 */
const COMPANY_NAV: NavSection[] = [
  {
    items: [
      { href: '/', label: 'nav.home', icon: 'home' },
      { href: '/my-file', label: 'nav.myFile', icon: 'user', self: true },
      { href: '/onboarding/my-tasks', label: 'nav.myTasks', icon: 'check', self: true },
      { href: '/requests', label: 'nav.myRequests', icon: 'inbox', self: true },
    ],
  },
  {
    title: 'shell.people',
    items: [
      {
        href: '/employees',
        label: 'nav.employees',
        icon: 'briefcase',
        anyOf: ['core.employees.view', 'core.employees.manage'],
      },
      {
        href: '/organization',
        label: 'nav.organization',
        icon: 'sitemap',
        anyOf: ['core.org.manage'],
      },
      {
        href: '/employees/documents',
        label: 'nav.documents',
        icon: 'paperclip',
        anyOf: ['core.employees.view', 'core.employees.manage'],
      },
      { href: '/requests/inbox', label: 'nav.requestsInbox', icon: 'inbox', anyOf: ['core.requests.manage'] },
      { href: '/onboarding', label: 'nav.onboarding', icon: 'check', anyOf: ['core.onboarding.manage'] },
      {
        href: '/onboarding/templates',
        label: 'nav.checklistTemplates',
        icon: 'layers',
        anyOf: ['core.onboarding.manage'],
      },
    ],
  },
  {
    title: 'shell.leave',
    items: [
      { href: '/leave', label: 'nav.myLeave', icon: 'calendar', module: 'leave', self: true },
      {
        href: '/leave/requests',
        label: 'nav.leaveRequests',
        icon: 'inbox',
        module: 'leave',
        team: true,
        anyOf: ['leave.requests.view', 'leave.requests.approve'],
      },
      {
        href: '/leave/settings',
        label: 'nav.leaveSettings',
        icon: 'settings',
        module: 'leave',
        anyOf: ['leave.settings.manage'],
      },
    ],
  },
  {
    title: 'shell.attendance',
    items: [
      { href: '/attendance', label: 'nav.myAttendance', icon: 'clock', module: 'attendance', self: true },
      {
        href: '/attendance/daily',
        label: 'nav.dailyAttendance',
        icon: 'table',
        module: 'attendance',
        team: true,
        anyOf: ['attendance.records.view', 'attendance.records.manage'],
      },
      {
        href: '/attendance/summary',
        label: 'nav.attendanceSummary',
        icon: 'chart',
        module: 'attendance',
        team: true,
        anyOf: ['attendance.records.view', 'attendance.records.manage'],
      },
      {
        href: '/attendance/shifts',
        label: 'nav.shifts',
        icon: 'settings',
        module: 'attendance',
        anyOf: ['attendance.settings.manage'],
      },
    ],
  },
  {
    title: 'shell.timesheet',
    items: [
      { href: '/timesheet', label: 'nav.myTimesheet', icon: 'timer', module: 'timesheet', self: true },
      {
        href: '/timesheet/report',
        label: 'nav.timesheetReport',
        icon: 'chart',
        module: 'timesheet',
        team: true,
        anyOf: ['timesheet.reports.view'],
      },
      {
        href: '/timesheet/projects',
        label: 'nav.projects',
        icon: 'folder',
        module: 'timesheet',
        anyOf: ['timesheet.settings.manage', 'timesheet.reports.view'],
      },
      {
        href: '/timesheet/settings',
        label: 'nav.timesheetSettings',
        icon: 'settings',
        module: 'timesheet',
        anyOf: ['timesheet.settings.manage'],
      },
    ],
  },
  {
    title: 'shell.recruitment',
    items: [
      {
        href: '/recruitment',
        label: 'nav.jobs',
        icon: 'briefcase',
        module: 'recruitment',
        team: true,
        anyOf: ['recruitment.jobs.manage', 'recruitment.candidates.view', 'recruitment.candidates.manage'],
      },
      {
        href: '/recruitment/candidates',
        label: 'nav.candidates',
        icon: 'users',
        module: 'recruitment',
        anyOf: ['recruitment.candidates.view', 'recruitment.candidates.manage', 'recruitment.jobs.manage'],
      },
      {
        href: '/recruitment/interviews',
        label: 'nav.myInterviews',
        icon: 'calendar',
        module: 'recruitment',
        team: true,
        anyOf: ['recruitment.jobs.manage', 'recruitment.candidates.view', 'recruitment.candidates.manage'],
      },
      {
        href: '/recruitment/settings',
        label: 'nav.recruitmentSettings',
        icon: 'settings',
        module: 'recruitment',
        anyOf: ['recruitment.jobs.manage'],
      },
    ],
  },
  {
    title: 'shell.performance',
    items: [
      { href: '/performance', label: 'nav.myPerformance', icon: 'chart', module: 'performance', self: true },
      {
        href: '/performance/team',
        label: 'nav.teamReviews',
        icon: 'users',
        module: 'performance',
        team: true,
        anyOf: ['performance.cycles.manage', 'performance.reviews.view'],
      },
      {
        href: '/performance/cycles',
        label: 'nav.reviewCycles',
        icon: 'settings',
        module: 'performance',
        anyOf: ['performance.cycles.manage', 'performance.reviews.view'],
      },
    ],
  },
  {
    title: 'shell.payroll',
    items: [
      { href: '/payroll/payslips', label: 'nav.myPayslips', icon: 'receipt', module: 'payroll', self: true },
      { href: '/payroll', label: 'nav.payrollRuns', icon: 'wallet', module: 'payroll', anyOf: ['payroll.runs.manage'] },
      {
        href: '/payroll/salaries',
        label: 'nav.salaries',
        icon: 'table',
        module: 'payroll',
        anyOf: ['payroll.salaries.manage'],
      },
      {
        href: '/payroll/settings',
        label: 'nav.payrollSettings',
        icon: 'settings',
        module: 'payroll',
        anyOf: ['payroll.settings.manage'],
      },
    ],
  },
  {
    title: 'shell.administration',
    items: [
      { href: '/users', label: 'nav.users', icon: 'users', anyOf: ['core.users.view', 'core.users.manage'] },
      {
        href: '/roles',
        label: 'nav.roles',
        icon: 'shield',
        anyOf: ['core.roles.manage', 'core.users.manage'],
      },
      { href: '/settings/company', label: 'nav.company', icon: 'building', anyOf: ['core.company.manage'] },
      { href: '/settings/email', label: 'nav.emailSettings', icon: 'inbox', anyOf: ['core.company.manage'] },
      { href: '/audit', label: 'nav.audit', icon: 'scroll', anyOf: ['core.audit.view'] },
    ],
  },
];

const PLATFORM_NAV: NavSection[] = [
  { items: [{ href: '/', label: 'nav.home', icon: 'home' }] },
  {
    title: 'shell.platform',
    items: [{ href: '/platform/companies', label: 'nav.companies', icon: 'layers' }],
  },
];

export function navFor(me: Me): NavSection[] {
  if (me.isPlatformAdmin) return PLATFORM_NAV;
  return COMPANY_NAV.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) =>
        (!item.module || !!me.company?.modules.includes(item.module)) &&
        (!item.self || me.hasEmployee) &&
        (item.team
          ? me.isManager || !!item.anyOf?.some((p) => me.permissions.includes(p))
          : !item.anyOf || item.anyOf.some((p) => me.permissions.includes(p))),
    ),
  })).filter((section) => section.items.length > 0);
}

/** The item a path belongs to: exact for '/', otherwise the longest matching prefix. */
export function isActive(href: string, pathname: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}
