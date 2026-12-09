import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { createAnnouncementSchema, listAnnouncementsQuerySchema, type CreateAnnouncementInput, type ListAnnouncementsQuery } from '@neo/validation';
import { CurrentUser, Roles } from '../common/decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { AnnouncementsService } from './announcements.service';

/** Comunicados (HU-37). La Coach los crea y consulta; la destinataria lee el suyo completo. */
@Roles(UserRole.COACH)
@Controller('coach/announcements')
export class CoachAnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Post()
  create(@CurrentUser() coach: AuthenticatedUser, @Body(new ZodValidationPipe(createAnnouncementSchema)) body: CreateAnnouncementInput) {
    return this.announcements.create(coach, body);
  }

  @Get()
  list(@Query(new ZodValidationPipe(listAnnouncementsQuerySchema)) query: ListAnnouncementsQuery) {
    return this.announcements.list(query);
  }
}

@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.getForRecipient(user, id);
  }
}
