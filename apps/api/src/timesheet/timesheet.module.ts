import { Module } from '@nestjs/common';
import { TimesheetController } from './timesheet.controller.js';
import { TimesheetPolicy } from './timesheet.policy.js';
import { TimesheetService } from './timesheet.service.js';

/** The timesheet module (from the logging portal): projects, allocations, activities, daily hours, reports. */
@Module({ controllers: [TimesheetController], providers: [TimesheetService, TimesheetPolicy] })
export class TimesheetModule {}
