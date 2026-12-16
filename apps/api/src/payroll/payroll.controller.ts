import {
  employeeSalarySchema,
  idParam,
  payComponentSchema,
  payrollAdjustmentSchema,
  payrollRunActionSchema,
  payrollRunSchema,
  payrollSettingsSchema,
  updatePayComponentSchema,
  type EmployeeSalaryInput,
  type PayComponentInput,
  type PayrollAdjustmentInput,
  type PayrollRunAction,
  type PayrollRunInput,
  type PayrollSettingsInput,
  type UpdatePayComponentInput,
} from '@hrms/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { PayrollPolicy } from './payroll.policy.js';
import { PayrollService } from './payroll.service.js';

@Controller('payroll')
export class PayrollController {
  constructor(private readonly service: PayrollService) {}

  @Get('settings')
  @Can(PayrollPolicy, 'viewComponents')
  settings() {
    return this.service.getSettings();
  }

  @Put('settings')
  @Can(PayrollPolicy, 'manageSettings')
  saveSettings(@Body({ schema: payrollSettingsSchema }) body: PayrollSettingsInput) {
    return this.service.saveSettings(body);
  }

  @Get('components')
  @Can(PayrollPolicy, 'viewComponents')
  components() {
    return this.service.listComponents();
  }

  @Post('components')
  @Can(PayrollPolicy, 'manageSettings')
  createComponent(@Body({ schema: payComponentSchema }) body: PayComponentInput) {
    return this.service.createComponent(body);
  }

  @Patch('components/:id')
  @Can(PayrollPolicy, 'manageSettings')
  updateComponent(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updatePayComponentSchema }) body: UpdatePayComponentInput,
  ) {
    return this.service.updateComponent(id, body);
  }

  @Get('salaries')
  @Can(PayrollPolicy, 'manageSalaries')
  salaries() {
    return this.service.listSalaries();
  }

  @Put('salaries/:employeeId')
  @Can(PayrollPolicy, 'manageSalaries')
  @HttpCode(204)
  saveSalary(
    @Param('employeeId', { schema: idParam }) employeeId: string,
    @Body({ schema: employeeSalarySchema }) body: EmployeeSalaryInput,
  ) {
    return this.service.saveSalary(employeeId, body);
  }

  @Get('runs')
  @Can(PayrollPolicy, 'manageRuns')
  runs() {
    return this.service.listRuns();
  }

  @Post('runs')
  @Can(PayrollPolicy, 'manageRuns')
  createRun(@Body({ schema: payrollRunSchema }) body: PayrollRunInput) {
    return this.service.createRun(body.month);
  }

  @Get('runs/:id')
  @Can(PayrollPolicy, 'manageRuns')
  run(@Param('id', { schema: idParam }) id: string) {
    return this.service.getRun(id);
  }

  @Post('runs/:id/actions')
  @Can(PayrollPolicy, 'manageRuns')
  act(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: payrollRunActionSchema }) body: PayrollRunAction,
  ) {
    return this.service.act(user, id, body);
  }

  @Delete('runs/:id')
  @Can(PayrollPolicy, 'manageRuns')
  @HttpCode(204)
  removeRun(@Param('id', { schema: idParam }) id: string) {
    return this.service.removeRun(id);
  }

  @Post('runs/:id/adjustments')
  @Can(PayrollPolicy, 'manageRuns')
  addAdjustment(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: payrollAdjustmentSchema }) body: PayrollAdjustmentInput,
  ) {
    return this.service.addAdjustment(id, body);
  }

  @Delete('runs/:id/adjustments/:adjustmentId')
  @Can(PayrollPolicy, 'manageRuns')
  removeAdjustment(
    @Param('id', { schema: idParam }) id: string,
    @Param('adjustmentId', { schema: idParam }) adjustmentId: string,
  ) {
    return this.service.removeAdjustment(id, adjustmentId);
  }

  @Get('payslips/mine')
  @Can(PayrollPolicy, 'use')
  myPayslips(@CurrentUser() user: AuthUser) {
    return this.service.myPayslips(user);
  }

  @Get('payslips/:id')
  @Can(PayrollPolicy, 'use')
  payslip(@CurrentUser() user: AuthUser, @Param('id', { schema: idParam }) id: string) {
    return this.service.getPayslip(user, id);
  }
}
