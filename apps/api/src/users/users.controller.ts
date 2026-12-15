import {
  createUserSchema,
  idParam,
  listQuerySchema,
  setUserPasswordSchema,
  updateUserSchema,
  type CreateUserInput,
  type ListQuery,
  type SetUserPasswordInput,
  type UpdateUserInput,
} from '@hrms/shared';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { CorePolicy } from '../common/policies.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  @Can(CorePolicy, 'viewUsers')
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.service.list(query);
  }

  @Get(':id')
  @Can(CorePolicy, 'viewUsers')
  get(@Param('id', { schema: idParam }) id: string) {
    return this.service.get(id);
  }

  @Post()
  @Can(CorePolicy, 'manageUsers')
  create(@Body({ schema: createUserSchema }) body: CreateUserInput) {
    return this.service.create(body);
  }

  @Patch(':id')
  @Can(CorePolicy, 'manageUsers')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, body, user.id);
  }

  @Post(':id/password')
  @Can(CorePolicy, 'manageUsers')
  @HttpCode(204)
  setPassword(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: setUserPasswordSchema }) body: SetUserPasswordInput,
  ) {
    return this.service.setPassword(id, body.password);
  }
}
