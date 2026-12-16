import {
  employeeEntriesQuerySchema,
  idParam,
  projectSchema,
  saveDaySchema,
  timesheetNamedSchema,
  timesheetRangeSchema,
  timesheetReportQuerySchema,
  updateProjectSchema,
  updateTimesheetNamedSchema,
  type EmployeeEntriesQuery,
  type ProjectInput,
  type SaveDayInput,
  type TimesheetNamedInput,
  type TimesheetRange,
  type TimesheetReportQuery,
  type UpdateProjectInput,
  type UpdateTimesheetNamedInput,
} from '@hrms/shared';
import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { TimesheetPolicy } from './timesheet.policy.js';
import { TimesheetService } from './timesheet.service.js';

@Controller('timesheet')
export class TimesheetController {
  constructor(private readonly service: TimesheetService) {}

  @Get('me')
  @Can(TimesheetPolicy, 'use')
  me(@CurrentUser() user: AuthUser, @Query({ schema: timesheetRangeSchema }) query: TimesheetRange) {
    return this.service.me(user, query.from, query.to);
  }

  @Put('me/day')
  @Can(TimesheetPolicy, 'use')
  saveDay(@CurrentUser() user: AuthUser, @Body({ schema: saveDaySchema }) body: SaveDayInput) {
    return this.service.saveDay(user, body);
  }

  @Get('entries')
  @Can(TimesheetPolicy, 'use')
  entries(@CurrentUser() user: AuthUser, @Query({ schema: employeeEntriesQuerySchema }) query: EmployeeEntriesQuery) {
    return this.service.employeeEntries(user, query);
  }

  @Get('report')
  @Can(TimesheetPolicy, 'use')
  report(@CurrentUser() user: AuthUser, @Query({ schema: timesheetReportQuerySchema }) query: TimesheetReportQuery) {
    return this.service.report(user, query);
  }

  // Projects

  @Get('projects')
  @Can(TimesheetPolicy, 'use')
  listProjects() {
    return this.service.listProjects();
  }

  @Post('projects')
  @Can(TimesheetPolicy, 'manageSettings')
  createProject(@Body({ schema: projectSchema }) body: ProjectInput) {
    return this.service.createProject(body);
  }

  @Patch('projects/:id')
  @Can(TimesheetPolicy, 'manageSettings')
  updateProject(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateProjectSchema }) body: UpdateProjectInput) {
    return this.service.updateProject(id, body);
  }

  // Project types and activities

  @Get('project-types')
  @Can(TimesheetPolicy, 'use')
  listTypes() {
    return this.service.listNamed('project_type');
  }

  @Post('project-types')
  @Can(TimesheetPolicy, 'manageSettings')
  createType(@Body({ schema: timesheetNamedSchema }) body: TimesheetNamedInput) {
    return this.service.createNamed('project_type', body);
  }

  @Patch('project-types/:id')
  @Can(TimesheetPolicy, 'manageSettings')
  updateType(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateTimesheetNamedSchema }) body: UpdateTimesheetNamedInput,
  ) {
    return this.service.updateNamed('project_type', id, body);
  }

  @Get('activities')
  @Can(TimesheetPolicy, 'use')
  listActivities() {
    return this.service.listNamed('activity');
  }

  @Post('activities')
  @Can(TimesheetPolicy, 'manageSettings')
  createActivity(@Body({ schema: timesheetNamedSchema }) body: TimesheetNamedInput) {
    return this.service.createNamed('activity', body);
  }

  @Patch('activities/:id')
  @Can(TimesheetPolicy, 'manageSettings')
  updateActivity(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateTimesheetNamedSchema }) body: UpdateTimesheetNamedInput,
  ) {
    return this.service.updateNamed('activity', id, body);
  }
}
