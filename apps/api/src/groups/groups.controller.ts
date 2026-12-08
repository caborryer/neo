import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  createGroupSchema,
  listGroupsQuerySchema,
  setGroupMembersSchema,
  updateGroupSchema,
  type CreateGroupInput,
  type ListGroupsQuery,
  type SetGroupMembersInput,
  type UpdateGroupInput,
} from '@neo/validation';
import { CurrentUser, Roles } from '../common/decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { GroupsService } from './groups.service';

/** Grupos de usuarias (HU-34). Solo la Coach: las usuarias no ven los grupos. */
@Roles(UserRole.COACH)
@Controller('coach/groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Post()
  create(@CurrentUser() coach: AuthenticatedUser, @Body(new ZodValidationPipe(createGroupSchema)) body: CreateGroupInput) {
    return this.groups.create(coach.id, body);
  }

  @Get()
  list(@Query(new ZodValidationPipe(listGroupsQuerySchema)) query: ListGroupsQuery) {
    return this.groups.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.groups.get(id);
  }

  @Patch(':id')
  update(
    @CurrentUser() coach: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateGroupSchema)) body: UpdateGroupInput,
  ) {
    return this.groups.update(coach.id, id, body);
  }

  @Put(':id/members')
  setMembers(
    @CurrentUser() coach: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(setGroupMembersSchema)) body: SetGroupMembersInput,
  ) {
    return this.groups.setMembers(coach.id, id, body);
  }

  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentUser() coach: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.groups.remove(coach.id, id);
  }
}
