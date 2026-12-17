import {
  applicationSchema,
  candidateQuerySchema,
  candidateSchema,
  hireSchema,
  idParam,
  interviewSchema,
  jobQuerySchema,
  jobSchema,
  mergeCandidateSchema,
  MESSAGE_CHANNELS,
  MESSAGE_KEYS,
  messageTemplateSchema,
  scorecardSchema,
  sendOfferSchema,
  updateApplicationSchema,
  updateCandidateSchema,
  updateInterviewSchema,
  updateJobSchema,
  type ApplicationInput,
  type CandidateInput,
  type CandidateQuery,
  type HireInput,
  type InterviewInput,
  type JobInput,
  type JobQuery,
  type MergeCandidateInput,
  type MessageChannel,
  type MessageKey,
  type MessageTemplateInput,
  type RecruitmentSetupDto,
  type ScorecardInput,
  type SendOfferInput,
  type UpdateApplicationInput,
  type UpdateCandidateInput,
  type UpdateInterviewInput,
  type UpdateJobInput,
} from '@hrms/shared';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { MAX_UPLOAD_BYTES, type UploadedFileData } from '../common/file-storage.js';
import { RecruitmentMessages } from './messages.js';
import { RecruitmentPolicy } from './recruitment.policy.js';
import { RecruitmentService } from './recruitment.service.js';

@Controller('recruitment')
export class RecruitmentController {
  constructor(
    private readonly service: RecruitmentService,
    private readonly messages: RecruitmentMessages,
  ) {}

  // Settings: careers page links, candidate message templates

  @Get('setup')
  @Can(RecruitmentPolicy, 'manageJobs')
  async setup(@CurrentUser() user: AuthUser): Promise<RecruitmentSetupDto> {
    return { slug: user.company!.slug, emailReady: await this.messages.emailReady(user.company!.id), smsReady: this.messages.smsReady };
  }

  @Get('templates')
  @Can(RecruitmentPolicy, 'manageJobs')
  templates() {
    return this.messages.listTemplates();
  }

  @Put('templates/:key/:channel')
  @Can(RecruitmentPolicy, 'manageJobs')
  saveTemplate(
    @Param('key', { schema: z.enum(MESSAGE_KEYS) }) key: MessageKey,
    @Param('channel', { schema: z.enum(MESSAGE_CHANNELS) }) channel: MessageChannel,
    @Body({ schema: messageTemplateSchema }) body: MessageTemplateInput,
  ) {
    return this.messages.saveTemplate(key, channel, body);
  }

  // Jobs

  /** Everyone with access sees all jobs; a hiring manager only theirs. */
  @Get('jobs')
  @Can(RecruitmentPolicy, 'use')
  listJobs(@CurrentUser() user: AuthUser, @Query({ schema: jobQuerySchema }) query: JobQuery) {
    return this.service.listJobs(user, query);
  }

  @Post('jobs')
  @Can(RecruitmentPolicy, 'manageJobs')
  createJob(@Body({ schema: jobSchema }) body: JobInput) {
    return this.service.createJob(body);
  }

  @Patch('jobs/:id')
  @Can(RecruitmentPolicy, 'manageJobs')
  updateJob(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateJobSchema }) body: UpdateJobInput) {
    return this.service.updateJob(id, body);
  }

  @Get('jobs/:id/applications')
  @Can(RecruitmentPolicy, 'use')
  pipeline(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.pipeline(user, id);
  }

  // Candidates

  @Get('candidates')
  @Can(RecruitmentPolicy, 'viewCandidates')
  listCandidates(@Query({ schema: candidateQuerySchema }) query: CandidateQuery) {
    return this.service.listCandidates(query);
  }

  @Post('candidates')
  @Can(RecruitmentPolicy, 'manageCandidates')
  createCandidate(@Body({ schema: candidateSchema }) body: CandidateInput) {
    return this.service.createCandidate(body);
  }

  @Patch('candidates/:id')
  @Can(RecruitmentPolicy, 'manageCandidates')
  updateCandidate(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateCandidateSchema }) body: UpdateCandidateInput,
  ) {
    return this.service.updateCandidate(id, body);
  }

  /** Folds this (duplicate) candidate into `intoId`; this one is deleted. */
  @Post('candidates/:id/merge')
  @Can(RecruitmentPolicy, 'manageCandidates')
  mergeCandidate(@Param('id', { schema: idParam }) id: string, @Body({ schema: mergeCandidateSchema }) body: MergeCandidateInput) {
    return this.service.mergeCandidate(id, body);
  }

  @Put('candidates/:id/cv')
  @Can(RecruitmentPolicy, 'manageCandidates')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  uploadCv(@Param('id', { schema: idParam }) id: string, @UploadedFile() file: UploadedFileData | undefined) {
    return this.service.uploadCv(id, file);
  }

  /** HR, the hiring manager of one of their jobs, or someone on one of their interview panels. */
  @Get('candidates/:id/cv')
  @Can(RecruitmentPolicy, 'use')
  async getCv(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    const file = await this.service.getCv(user, id);
    return new StreamableFile(file.data, {
      type: file.contentType,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      length: file.data.length,
    });
  }

  // Applications

  @Post('applications')
  @Can(RecruitmentPolicy, 'manageCandidates')
  apply(@Body({ schema: applicationSchema }) body: ApplicationInput) {
    return this.service.apply(body);
  }

  @Get('applications/:id')
  @Can(RecruitmentPolicy, 'use')
  getApplication(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.getApplication(user, id);
  }

  @Patch('applications/:id')
  @Can(RecruitmentPolicy, 'manageCandidates')
  updateApplication(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateApplicationSchema }) body: UpdateApplicationInput,
  ) {
    return this.service.updateApplication(user, id, body);
  }

  /** Emails/texts the candidate their offer with a link to accept or decline. */
  @Post('applications/:id/offer')
  @Can(RecruitmentPolicy, 'manageCandidates')
  sendOffer(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string, @Body({ schema: sendOfferSchema }) body: SendOfferInput) {
    return this.service.sendOffer(user, id, body);
  }

  /** Creates the employee file from the candidate and marks the application hired. */
  @Post('applications/:id/hire')
  @Can(RecruitmentPolicy, 'manageCandidates')
  hire(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string, @Body({ schema: hireSchema }) body: HireInput) {
    return this.service.hire(user, id, body);
  }

  // Interviews

  @Get('interviews/mine')
  @Can(RecruitmentPolicy, 'use')
  myInterviews(@CurrentUser() user: AuthUser) {
    return this.service.myInterviews(user);
  }

  @Post('interviews')
  @Can(RecruitmentPolicy, 'manageCandidates')
  scheduleInterview(@Body({ schema: interviewSchema }) body: InterviewInput) {
    return this.service.scheduleInterview(body);
  }

  @Patch('interviews/:id')
  @Can(RecruitmentPolicy, 'manageCandidates')
  updateInterview(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateInterviewSchema }) body: UpdateInterviewInput,
  ) {
    return this.service.updateInterview(id, body);
  }

  /** A panelist's own scorecard; it can be revised until the interview is cancelled. */
  @Put('interviews/:id/scorecard')
  @Can(RecruitmentPolicy, 'use')
  submitScorecard(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: scorecardSchema }) body: ScorecardInput,
  ) {
    return this.service.submitScorecard(user, id, body);
  }
}
