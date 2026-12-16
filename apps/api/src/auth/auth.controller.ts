import {
  changePasswordSchema,
  signInSchema,
  updatePreferencesSchema,
  type ChangePasswordInput,
  type Me,
  type SignInInput,
  type UpdatePreferencesInput,
} from '@hrms/shared';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentSession, CurrentUser, Public, SessionService, SignInService } from '@nestjs/authentication';
import type { SessionRecord } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { eq } from 'drizzle-orm';
import { AuditService } from '../common/audit.service.js';
import { SelfPolicy } from '../common/policies.js';
import { RateLimit, minutes } from '../common/rate-limit.js';
import { SystemDb } from '../database/database.js';
import { users } from '../database/schema/index.js';
import type { AuthUser } from './auth-user.js';
import { AuthUserLoader } from './auth-user.loader.js';
import { CredentialsService } from './credentials.service.js';

/** The user as the web app sees it: `companyId` is server-side only (the client has `company`). */
function toMe(user: AuthUser): Me {
  const { id, name, email, locale, isPlatformAdmin, company, permissions, hasEmployee, isManager } = user;
  return { id, name, email, locale, isPlatformAdmin, company, permissions, hasEmployee, isManager };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly signInService: SignInService,
    private readonly loader: AuthUserLoader,
    private readonly systemDb: SystemDb,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Post('sign-in')
  @HttpCode(200)
  @RateLimit({
    default: { limit: 30, ttlMs: minutes(15) },
    account: { limit: 5, ttlMs: minutes(15) },
  })
  async signIn(@Body({ schema: signInSchema }) body: SignInInput): Promise<Me> {
    const userId = await this.credentials.verify(body.workspace, body.email, body.password);
    const user = userId && (await this.loader.load(userId));
    if (!user) {
      throw new UnauthorizedException('Invalid workspace, email or password');
    }

    await this.signInService.signIn(user.id, { method: 'password' });
    await this.systemDb.run(async (tx) => {
      await tx.update(users).set({ lastSignInAt: new Date() }).where(eq(users.id, user.id));
      await this.audit.record(tx, {
        action: 'auth.signed_in',
        entityType: 'user',
        entityId: user.id,
        companyId: user.companyId,
        actorUserId: user.id,
      });
    });
    return toMe(user);
  }

  // Public, so a browser whose session already ended can still clear its cookie.
  @Public()
  @Post('sign-out')
  @HttpCode(204)
  async signOut(): Promise<void> {
    await this.signInService.signOut();
  }
}

@Controller('me')
export class MeController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly sessions: SessionService,
    private readonly systemDb: SystemDb,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Can(SelfPolicy, 'use')
  me(@CurrentUser() user: AuthUser): Me {
    return toMe(user);
  }

  @Patch('preferences')
  @Can(SelfPolicy, 'use')
  @HttpCode(204)
  async updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body({ schema: updatePreferencesSchema }) body: UpdatePreferencesInput,
  ): Promise<void> {
    await this.systemDb.run((tx) => tx.update(users).set({ locale: body.locale }).where(eq(users.id, user.id)));
  }

  @Post('password')
  @Can(SelfPolicy, 'use')
  @HttpCode(204)
  @RateLimit({ default: { limit: 10, ttlMs: minutes(15) } })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
  ): Promise<void> {
    if (!(await this.credentials.check(user.id, body.currentPassword))) {
      throw new BadRequestException({ message: 'Current password is wrong', errorCode: 'wrong_password' });
    }
    await this.credentials.setPassword(user.id, body.newPassword);
    // Whoever knew the old password is signed out everywhere else; this browser stays signed in.
    await this.sessions.revokeAll(user.id, { except: session.id });
    await this.systemDb.run((tx) =>
      this.audit.record(tx, { action: 'auth.password_changed', entityType: 'user', entityId: user.id }),
    );
  }
}
