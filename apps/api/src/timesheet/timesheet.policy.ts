import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasPermission } from '../common/policies.js';

/** Timesheet is a paid module: every ability needs the company to have it. */
@Policy()
export class TimesheetPolicy {
  /** Log one's own hours, and see one's team's as their manager. */
  use(user: AuthUser | null) {
    return !!user?.company?.modules.includes('timesheet');
  }

  manageSettings(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'timesheet.settings.manage');
  }
}

export const canSeeAllTimesheets = (user: AuthUser) =>
  hasPermission(user, 'timesheet.reports.view') || hasPermission(user, 'timesheet.settings.manage');
