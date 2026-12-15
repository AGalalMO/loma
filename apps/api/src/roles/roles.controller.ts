import {
  idParam,
  updateRoleSchema,
  upsertRoleSchema,
  type UpdateRoleInput,
  type UpsertRoleInput,
} from '@hrms/shared';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { CorePolicy } from '../common/policies.js';
import { RolesService } from './roles.service.js';

@Controller('roles')
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get()
  @Can(CorePolicy, 'viewRoles')
  list() {
    return this.service.list();
  }

  @Post()
  @Can(CorePolicy, 'manageRoles')
  create(@Body({ schema: upsertRoleSchema }) body: UpsertRoleInput) {
    return this.service.create(body);
  }

  @Patch(':id')
  @Can(CorePolicy, 'manageRoles')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateRoleSchema }) body: UpdateRoleInput) {
    return this.service.update(id, body);
  }

  @Delete(':id')
  @Can(CorePolicy, 'manageRoles')
  @HttpCode(204)
  remove(@Param('id', { schema: idParam }) id: string) {
    return this.service.remove(id);
  }
}
