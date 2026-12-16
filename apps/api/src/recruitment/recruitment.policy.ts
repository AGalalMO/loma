import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasPermission } from '../common/policies.js';

/** Recruitment is a paid module: every ability needs the company to have it. */
@Policy()
export class RecruitmentPolicy {
  /** Interviewers and hiring managers: their interviews, scorecards and jobs. */
  use(user: AuthUser | null) {
    return !!user?.company?.modules.includes('recruitment');
  }

  viewCandidates(user: AuthUser | null) {
    return this.use(user) && canSeeAllRecruitment(user!);
  }

  manageJobs(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'recruitment.jobs.manage');
  }

  manageCandidates(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'recruitment.candidates.manage');
  }
}

export const canSeeAllRecruitment = (user: AuthUser) =>
  hasPermission(user, 'recruitment.candidates.view') ||
  hasPermission(user, 'recruitment.candidates.manage') ||
  hasPermission(user, 'recruitment.jobs.manage');
