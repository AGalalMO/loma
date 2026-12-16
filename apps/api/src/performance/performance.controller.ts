import {
  goalQuerySchema,
  goalSchema,
  idParam,
  reviewCycleActionSchema,
  reviewCycleSchema,
  reviewPartSchema,
  reviewQuerySchema,
  updateGoalSchema,
  updateReviewCycleSchema,
  type GoalInput,
  type GoalQuery,
  type ReviewCycleActionInput,
  type ReviewCycleInput,
  type ReviewPartInput,
  type ReviewQuery,
  type UpdateGoalInput,
  type UpdateReviewCycleInput,
} from '@hrms/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { PerformancePolicy } from './performance.policy.js';
import { PerformanceService } from './performance.service.js';

@Controller('performance')
export class PerformanceController {
  constructor(private readonly service: PerformanceService) {}

  @Get('me')
  @Can(PerformancePolicy, 'use')
  me(@CurrentUser() user: AuthUser) {
    return this.service.me(user);
  }

  // Cycles

  @Get('cycles')
  @Can(PerformancePolicy, 'viewCycles')
  listCycles() {
    return this.service.listCycles();
  }

  @Post('cycles')
  @Can(PerformancePolicy, 'manageCycles')
  createCycle(@Body({ schema: reviewCycleSchema }) body: ReviewCycleInput) {
    return this.service.createCycle(body);
  }

  @Patch('cycles/:id')
  @Can(PerformancePolicy, 'manageCycles')
  updateCycle(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateReviewCycleSchema }) body: UpdateReviewCycleInput,
  ) {
    return this.service.updateCycle(id, body);
  }

  @Post('cycles/:id/actions')
  @Can(PerformancePolicy, 'manageCycles')
  cycleAction(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: reviewCycleActionSchema }) body: ReviewCycleActionInput,
  ) {
    return this.service.cycleAction(id, body);
  }

  @Delete('cycles/:id')
  @Can(PerformancePolicy, 'manageCycles')
  @HttpCode(204)
  removeCycle(@Param('id', { schema: idParam }) id: string) {
    return this.service.removeCycle(id);
  }

  // Reviews

  @Get('reviews')
  @Can(PerformancePolicy, 'use')
  listReviews(@CurrentUser() user: AuthUser, @Query({ schema: reviewQuerySchema }) query: ReviewQuery) {
    return this.service.listReviews(user, query);
  }

  @Get('reviews/:id')
  @Can(PerformancePolicy, 'use')
  getReview(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.getReview(user, id);
  }

  @Put('reviews/:id/self')
  @Can(PerformancePolicy, 'use')
  saveSelf(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: reviewPartSchema }) body: ReviewPartInput,
  ) {
    return this.service.saveSelf(user, id, body);
  }

  @Put('reviews/:id/manager')
  @Can(PerformancePolicy, 'use')
  saveManager(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: reviewPartSchema }) body: ReviewPartInput,
  ) {
    return this.service.saveManager(user, id, body);
  }

  // Goals

  @Get('goals')
  @Can(PerformancePolicy, 'use')
  listGoals(@CurrentUser() user: AuthUser, @Query({ schema: goalQuerySchema }) query: GoalQuery) {
    return this.service.listGoals(user, query);
  }

  @Post('goals')
  @Can(PerformancePolicy, 'use')
  createGoal(@CurrentUser() user: AuthUser, @Body({ schema: goalSchema }) body: GoalInput) {
    return this.service.createGoal(user, body);
  }

  @Patch('goals/:id')
  @Can(PerformancePolicy, 'use')
  updateGoal(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateGoalSchema }) body: UpdateGoalInput,
  ) {
    return this.service.updateGoal(user, id, body);
  }

  @Delete('goals/:id')
  @Can(PerformancePolicy, 'use')
  @HttpCode(204)
  removeGoal(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.removeGoal(user, id);
  }
}
