import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasPermission } from '../common/policies.js';

/** Performance is a paid module: every ability needs the company to have it. */
@Policy()
export class PerformancePolicy {
  /** Fill one's own review, review one's reports, and keep goals. */
  use(user: AuthUser | null) {
    return !!user?.company?.modules.includes('performance');
  }

  viewCycles(user: AuthUser | null) {
    return this.use(user) && !!user && canSeeAllPerformance(user);
  }

  manageCycles(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'performance.cycles.manage');
  }
}

/** HR who see every review and goal. */
export const canSeeAllPerformance = (user: AuthUser) =>
  hasPermission(user, 'performance.cycles.manage') || hasPermission(user, 'performance.reviews.view');

/** HR who may also write any goal, and the manager part of a review that has no reviewer. */
export const canManagePerformance = (user: AuthUser) => hasPermission(user, 'performance.cycles.manage');
