import { Module } from '@nestjs/common';
import { PayrollController } from './payroll.controller.js';
import { PayrollPolicy } from './payroll.policy.js';
import { PayrollService } from './payroll.service.js';

/** Payroll: settings, pay components, salaries, monthly runs with payslips. */
@Module({ controllers: [PayrollController], providers: [PayrollService, PayrollPolicy] })
export class PayrollModule {}
