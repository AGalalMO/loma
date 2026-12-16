import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ThrottlerGuard, ThrottlerModule, minutes } from '@nestjs/throttler';
import { accountEmail } from './auth/account-email.js';
import { AuthModule } from './auth/auth.module.js';
import { CommonModule } from './common/common.module.js';
import { RequestContextMiddleware } from './common/request-context.js';
import { env } from './config/env.js';
import { CoreModule } from './core.module.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { LeaveModule } from './leave/leave.module.js';
import { TimesheetModule } from './timesheet/timesheet.module.js';
import { RecruitmentModule } from './recruitment/recruitment.module.js';
import { PayrollModule } from './payroll/payroll.module.js';
import { PerformanceModule } from './performance/performance.module.js';
import { DatabaseModule } from './database/database.module.js';

@Module({
  imports: [
    DatabaseModule,
    // Authentication must come before authorization: its guard sets the user that policies read.
    AuthenticationModule.forRootAsync({
      useFactory: () => ({
        session: {
          absoluteTtl: '7d',
          idleTtl: '12h',
          cookie: { secure: env().COOKIE_SECURE },
          trustedOrigins: env().WEB_ORIGINS,
          metadata: (req) => ({
            userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300),
            ip: req.ip ?? null,
          }),
        },
      }),
    }),
    AuthorizationModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: [
        // Per client address, for every route.
        { name: 'default', limit: 300, ttl: minutes(1) },
        // Per account named in the body: only sign-in tightens it (see AuthController), so
        // guessing one account's password from many addresses is still capped.
        {
          name: 'account',
          limit: 1000,
          ttl: minutes(15),
          getTracker: (req) => accountEmail(req),
          skipIf: (context) => !accountEmail(context.switchToHttp().getRequest()),
        },
      ],
    }),
    CommonModule,
    AuthModule,
    CoreModule,
    LeaveModule,
    AttendanceModule,
    TimesheetModule,
    RecruitmentModule,
    PayrollModule,
    PerformanceModule,
  ],
  providers: [
    { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
