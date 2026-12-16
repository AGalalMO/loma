import {
  attendanceDayQuerySchema,
  attendanceMonthQuerySchema,
  attendanceSummaryQuerySchema,
  clockSchema,
  correctAttendanceSchema,
  idParam,
  shiftSchema,
  updateShiftSchema,
  type AttendanceDayQuery,
  type AttendanceSummaryQuery,
  type ClockInput,
  type CorrectAttendanceInput,
  type ShiftInput,
  type UpdateShiftInput,
} from '@hrms/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { AttendancePolicy } from './attendance.policy.js';
import { AttendanceService } from './attendance.service.js';

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly service: AttendanceService) {}

  @Get('me')
  @Can(AttendancePolicy, 'use')
  me(
    @CurrentUser() user: AuthUser,
    @Query({ schema: attendanceMonthQuerySchema.partial() }) query: { month?: string },
  ) {
    return this.service.me(user, query.month);
  }

  @Post('clock-in')
  @Can(AttendancePolicy, 'use')
  clockIn(@CurrentUser() user: AuthUser, @Body({ schema: clockSchema }) body: ClockInput) {
    return this.service.clockIn(user, body.note);
  }

  @Post('clock-out')
  @Can(AttendancePolicy, 'use')
  @HttpCode(200)
  clockOut(@CurrentUser() user: AuthUser, @Body({ schema: clockSchema }) body: ClockInput) {
    return this.service.clockOut(user, body.note);
  }

  @Get('day')
  @Can(AttendancePolicy, 'use')
  day(@CurrentUser() user: AuthUser, @Query({ schema: attendanceDayQuerySchema }) query: AttendanceDayQuery) {
    return this.service.day(user, query);
  }

  @Get('summary')
  @Can(AttendancePolicy, 'use')
  summary(
    @CurrentUser() user: AuthUser,
    @Query({ schema: attendanceSummaryQuerySchema }) query: AttendanceSummaryQuery,
  ) {
    return this.service.summary(user, query);
  }

  @Put('records')
  @Can(AttendancePolicy, 'manageRecords')
  correct(@CurrentUser() user: AuthUser, @Body({ schema: correctAttendanceSchema }) body: CorrectAttendanceInput) {
    return this.service.correct(user, body);
  }

  @Get('shifts')
  @Can(AttendancePolicy, 'use')
  listShifts() {
    return this.service.listShifts();
  }

  @Post('shifts')
  @Can(AttendancePolicy, 'manageSettings')
  createShift(@Body({ schema: shiftSchema }) body: ShiftInput) {
    return this.service.createShift(body);
  }

  @Patch('shifts/:id')
  @Can(AttendancePolicy, 'manageSettings')
  updateShift(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateShiftSchema }) body: UpdateShiftInput) {
    return this.service.updateShift(id, body);
  }

  @Delete('shifts/:id')
  @Can(AttendancePolicy, 'manageSettings')
  @HttpCode(204)
  removeShift(@Param('id', { schema: idParam }) id: string) {
    return this.service.removeShift(id);
  }
}
