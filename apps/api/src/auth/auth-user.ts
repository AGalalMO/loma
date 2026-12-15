import type { Me } from '@hrms/shared';

/**
 * The signed-in user as every request sees it: loaded fresh from the database on each request,
 * so a deactivated user, a suspended company or a changed role takes effect at once.
 */
export interface AuthUser extends Me {
  /** Null for a platform admin. */
  companyId: string | null;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
