import { Module } from '@nestjs/common';
import { LeaveController } from './leave.controller.js';
import { LeavePolicy } from './leave.policy.js';
import { LeaveService } from './leave.service.js';

/** The leave module: types, public holidays, balances, requests and approvals. */
@Module({ controllers: [LeaveController], providers: [LeaveService, LeavePolicy] })
export class LeaveModule {}
