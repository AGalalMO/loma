import {
  createEmployeeSchema,
  employeeAccountSchema,
  type EmployeeAccountInput,
  employeeQuerySchema,
  idParam,
  updateEmployeeSchema,
  type CreateEmployeeInput,
  type EmployeeQuery,
  type UpdateEmployeeInput,
} from '@hrms/shared';
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { CorePolicy, SelfPolicy } from '../common/policies.js';
import { EmployeesService } from './employees.service.js';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly service: EmployeesService) {}

  @Get()
  @Can(CorePolicy, 'viewEmployees')
  list(@Query({ schema: employeeQuerySchema }) query: EmployeeQuery) {
    return this.service.list(query);
  }

  // Declared before ':id', so these words aren't read as an id.
  @Get('me')
  @Can(SelfPolicy, 'use')
  async mine(@CurrentUser() user: AuthUser) {
    return { employee: await this.service.mine(user.id) };
  }

  @Get('org-chart')
  @Can(CorePolicy, 'viewEmployees')
  orgChart() {
    return this.service.orgChart();
  }

  @Get(':id')
  @Can(CorePolicy, 'viewEmployees')
  get(@Param('id', { schema: idParam }) id: string) {
    return this.service.get(id);
  }

  @Post()
  @Can(CorePolicy, 'manageEmployees')
  create(@CurrentUser() user: AuthUser, @Body({ schema: createEmployeeSchema }) body: CreateEmployeeInput) {
    return this.service.create(body, user);
  }

  @Post(':id/account')
  @Can(CorePolicy, 'manageEmployees')
  createAccount(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: employeeAccountSchema }) body: EmployeeAccountInput,
  ) {
    return this.service.createAccount(id, body, user);
  }

  @Patch(':id')
  @Can(CorePolicy, 'manageEmployees')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateEmployeeSchema }) body: UpdateEmployeeInput) {
    return this.service.update(id, body);
  }
}
