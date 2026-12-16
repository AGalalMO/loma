import { Module } from '@nestjs/common';
import { PerformanceController } from './performance.controller.js';
import { PerformancePolicy } from './performance.policy.js';
import { PerformanceService } from './performance.service.js';

/** The performance module: review cycles, self and manager reviews, goals. */
@Module({ controllers: [PerformanceController], providers: [PerformanceService, PerformancePolicy] })
export class PerformanceModule {}
