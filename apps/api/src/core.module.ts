import { Module } from '@nestjs/common';
import { AuditLogsController, AuditLogsService } from './audit-logs/audit-logs.controller.js';
import { CompanyController, CompanyService } from './company/company.controller.js';
import { HealthController } from './health/health.controller.js';
import { PlatformController, PlatformService } from './platform/platform.controller.js';
import { RolesController } from './roles/roles.controller.js';
import { RolesService } from './roles/roles.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

/** Step 0: what every company has whatever it buys — users, roles, settings, audit — plus the platform back office. */
@Module({
  controllers: [
    UsersController,
    RolesController,
    CompanyController,
    AuditLogsController,
    PlatformController,
    HealthController,
  ],
  providers: [UsersService, RolesService, CompanyService, AuditLogsService, PlatformService],
})
export class CoreModule {}
