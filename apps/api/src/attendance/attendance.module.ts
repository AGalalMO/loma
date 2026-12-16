import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller.js';
import { AttendancePolicy } from './attendance.policy.js';
import { AttendanceService } from './attendance.service.js';

/** The attendance module: shifts, clocking in and out, daily sheets and monthly summaries. */
@Module({ controllers: [AttendanceController], providers: [AttendanceService, AttendancePolicy] })
export class AttendanceModule {}
