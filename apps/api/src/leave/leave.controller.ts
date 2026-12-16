import {
  holidayQuerySchema,
  holidaySchema,
  idParam,
  leaveDecisionSchema,
  leaveQuerySchema,
  leaveRequestSchema,
  leaveTypeSchema,
  updateLeaveTypeSchema,
  type HolidayInput,
  type LeaveDecisionInput,
  type LeaveQuery,
  type LeaveRequestInput,
  type LeaveTypeInput,
  type UpdateLeaveTypeInput,
} from '@hrms/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { MAX_UPLOAD_BYTES, type UploadedFileData } from '../common/file-storage.js';
import { LeavePolicy } from './leave.policy.js';
import { LeaveService } from './leave.service.js';

@Controller('leave')
export class LeaveController {
  constructor(private readonly service: LeaveService) {}

  @Get('types')
  @Can(LeavePolicy, 'use')
  listTypes() {
    return this.service.listTypes();
  }

  @Post('types')
  @Can(LeavePolicy, 'manageSettings')
  createType(@Body({ schema: leaveTypeSchema }) body: LeaveTypeInput) {
    return this.service.createType(body);
  }

  @Patch('types/:id')
  @Can(LeavePolicy, 'manageSettings')
  updateType(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateLeaveTypeSchema }) body: UpdateLeaveTypeInput,
  ) {
    return this.service.updateType(id, body);
  }

  @Get('holidays')
  @Can(LeavePolicy, 'use')
  listHolidays(@Query({ schema: holidayQuerySchema }) query: { year: number }) {
    return this.service.listHolidays(query.year);
  }

  @Post('holidays')
  @Can(LeavePolicy, 'manageSettings')
  createHoliday(@Body({ schema: holidaySchema }) body: HolidayInput) {
    return this.service.createHoliday(body);
  }

  @Delete('holidays/:id')
  @Can(LeavePolicy, 'manageSettings')
  @HttpCode(204)
  removeHoliday(@Param('id', { schema: idParam }) id: string) {
    return this.service.removeHoliday(id);
  }

  @Get('me')
  @Can(LeavePolicy, 'use')
  me(@CurrentUser() user: AuthUser) {
    return this.service.me(user);
  }

  @Get('requests')
  @Can(LeavePolicy, 'use')
  list(@CurrentUser() user: AuthUser, @Query({ schema: leaveQuerySchema }) query: LeaveQuery) {
    return this.service.list(user, query);
  }

  @Post('requests')
  @Can(LeavePolicy, 'use')
  request(@CurrentUser() user: AuthUser, @Body({ schema: leaveRequestSchema }) body: LeaveRequestInput) {
    return this.service.request(user, body);
  }

  @Post('requests/:id/cancel')
  @Can(LeavePolicy, 'use')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.cancel(user, id);
  }

  @Post('requests/:id/decision')
  @Can(LeavePolicy, 'use')
  @HttpCode(200)
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: leaveDecisionSchema }) body: LeaveDecisionInput,
  ) {
    return this.service.decide(user, id, body);
  }

  @Post('requests/:id/attachments')
  @Can(LeavePolicy, 'use')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  addAttachment(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.service.addAttachment(user, id, file);
  }

  @Get('requests/:id/attachments/:attachmentId')
  @Can(LeavePolicy, 'use')
  async getAttachment(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Param('attachmentId', { schema: idParam }) attachmentId: string,
  ) {
    const file = await this.service.getAttachment(user, id, attachmentId);
    return new StreamableFile(file.data, {
      type: file.contentType,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.data.length,
    });
  }

  @Delete('requests/:id/attachments/:attachmentId')
  @Can(LeavePolicy, 'use')
  @HttpCode(204)
  removeAttachment(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Param('attachmentId', { schema: idParam }) attachmentId: string,
  ) {
    return this.service.removeAttachment(user, id, attachmentId);
  }
}
