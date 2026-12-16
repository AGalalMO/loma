import { Module } from '@nestjs/common';
import { RecruitmentController } from './recruitment.controller.js';
import { RecruitmentPolicy } from './recruitment.policy.js';
import { RecruitmentService } from './recruitment.service.js';

/** Recruitment: job openings, candidates, pipelines, interviews with scorecards, and hiring into employees. */
@Module({ controllers: [RecruitmentController], providers: [RecruitmentService, RecruitmentPolicy] })
export class RecruitmentModule {}
