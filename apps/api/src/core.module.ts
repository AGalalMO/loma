import { Module } from '@nestjs/common';
import { AuditLogsController, AuditLogsService } from './audit-logs/audit-logs.controller.js';
import { CompanyController, CompanyService } from './company/company.controller.js';
import { EmployeesController } from './employees/employees.controller.js';
import { EmployeesService } from './employees/employees.service.js';
import { DocumentsController, DocumentsService } from './employees/documents.js';
import { OnboardingController, OnboardingService } from './onboarding/onboarding.js';
import { RequestsController, RequestsService } from './requests/requests.js';
import { HealthController } from './health/health.controller.js';
import {
  DepartmentsController,
  JobTitlesController,
  OrganizationService,
} from './organization/organization.js';
import { PlatformController, PlatformService } from './platform/platform.controller.js';
import { RolesController } from './roles/roles.controller.js';
import { RolesService } from './roles/roles.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

/** Step 0: what every company has whatever it buys — users, roles, settings, audit — plus the platform back office. */
import { CompanyEmailController, CompanyMailer } from './company/email.js';
@Module({
  exports: [CompanyMailer],
  controllers: [
    UsersController,
    RolesController,
    CompanyController,
    CompanyEmailController,
    AuditLogsController,
    PlatformController,
    HealthController,
    EmployeesController,
    DepartmentsController,
    JobTitlesController,
    DocumentsController,
    OnboardingController,
    RequestsController,
  ],
  providers: [UsersService, RolesService, CompanyService, CompanyMailer, AuditLogsService, PlatformService, EmployeesService, OrganizationService, DocumentsService, OnboardingService, RequestsService],
})
export class CoreModule {}
