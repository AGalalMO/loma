import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasPermission } from '../common/policies.js';

/** Leave is a paid module: every ability needs the company to have it. */
@Policy()
export class LeavePolicy {
  /** Request one's own leave, and decide on one's team's requests as their manager. */
  use(user: AuthUser | null) {
    return !!user?.company?.modules.includes('leave');
  }

  manageSettings(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'leave.settings.manage');
  }
}

export const canSeeAllLeave = (user: AuthUser) =>
  hasPermission(user, 'leave.requests.view') || hasPermission(user, 'leave.requests.approve');
