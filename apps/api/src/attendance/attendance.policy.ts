import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasPermission } from '../common/policies.js';

/** Attendance is a paid module: every ability needs the company to have it. */
@Policy()
export class AttendancePolicy {
  /** Clock in and out, see one's own days, and one's team's as their manager. */
  use(user: AuthUser | null) {
    return !!user?.company?.modules.includes('attendance');
  }

  manageSettings(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'attendance.settings.manage');
  }

  manageRecords(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'attendance.records.manage');
  }
}

export const canSeeAllAttendance = (user: AuthUser) =>
  hasPermission(user, 'attendance.records.view') || hasPermission(user, 'attendance.records.manage');
