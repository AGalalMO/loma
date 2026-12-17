import { Module } from '@nestjs/common';
import { CoreModule } from '../core.module.js';
import { CareersController, CareersService } from './careers.js';
import { RecruitmentMessages } from './messages.js';
import { RecruitmentController } from './recruitment.controller.js';
import { RecruitmentPolicy } from './recruitment.policy.js';
import { RecruitmentService } from './recruitment.service.js';

/**
 * Recruitment: job openings, candidates, pipelines, interviews with scorecards, offers and hiring into
 * employees; the public careers page, job feed and offer links; candidate emails and SMS.
 */
@Module({
  imports: [CoreModule],
  controllers: [RecruitmentController, CareersController],
  providers: [RecruitmentService, RecruitmentPolicy, RecruitmentMessages, CareersService],
})
export class RecruitmentModule {}
