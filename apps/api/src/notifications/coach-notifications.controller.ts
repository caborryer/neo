import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { NotificationType, UserRole } from '@prisma/client';
import {
  createGreetingSchema,
  listNotificationDeliveriesQuerySchema,
  notificationTemplateTypeParamSchema,
  updateGreetingSchema,
  updateNotificationSettingsSchema,
  updateNotificationTemplateSchema,
  type CreateGreetingInput,
  type ListNotificationDeliveriesQuery,
  type UpdateGreetingInput,
  type UpdateNotificationSettingsInput,
  type UpdateNotificationTemplateInput,
} from '@neo/validation';
import { CurrentUser, Roles } from '../common/decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { DeliveriesService } from './deliveries.service';
import { GreetingsService } from './greetings.service';
import { NotificationSettingsService } from './settings.service';
import { TemplatesService } from './templates.service';

const typeParam = new ZodValidationPipe<NotificationType>(notificationTemplateTypeParamSchema as never);

/** Administración de avisos (HU-37): plantillas, saludos, ajustes y bitácora de envíos. Solo la Coach. */
@Roles(UserRole.COACH)
@Controller('coach')
export class CoachNotificationsController {
  constructor(
    private readonly templates: TemplatesService,
    private readonly greetings: GreetingsService,
    private readonly settings: NotificationSettingsService,
    private readonly deliveries: DeliveriesService,
  ) {}

  @Get('notification-templates')
  listTemplates() {
    return this.templates.list();
  }

  @Get('notification-templates/:type/preview')
  preview(@Param('type', typeParam) type: NotificationType) {
    return this.templates.preview(type);
  }

  @Put('notification-templates/:type')
  updateTemplate(
    @CurrentUser() coach: AuthenticatedUser,
    @Param('type', typeParam) type: NotificationType,
    @Body(new ZodValidationPipe(updateNotificationTemplateSchema)) body: UpdateNotificationTemplateInput,
  ) {
    return this.templates.update(coach.id, type, body);
  }

  @HttpCode(200)
  @Post('notification-templates/:type/reset')
  resetTemplate(@CurrentUser() coach: AuthenticatedUser, @Param('type', typeParam) type: NotificationType) {
    return this.templates.reset(coach.id, type);
  }

  @Get('greetings')
  listGreetings() {
    return this.greetings.list();
  }

  @Post('greetings')
  createGreeting(@CurrentUser() coach: AuthenticatedUser, @Body(new ZodValidationPipe(createGreetingSchema)) body: CreateGreetingInput) {
    return this.greetings.create(coach.id, body);
  }

  @Patch('greetings/:id')
  updateGreeting(
    @CurrentUser() coach: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateGreetingSchema)) body: UpdateGreetingInput,
  ) {
    return this.greetings.update(coach.id, id, body);
  }

  @Delete('greetings/:id')
  removeGreeting(@CurrentUser() coach: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.greetings.remove(coach.id, id);
  }

  @Get('notification-settings')
  getSettings() {
    return this.settings.get();
  }

  @Put('notification-settings')
  updateSettings(@CurrentUser() coach: AuthenticatedUser, @Body(new ZodValidationPipe(updateNotificationSettingsSchema)) body: UpdateNotificationSettingsInput) {
    return this.settings.update(coach.id, body);
  }

  @Get('notification-deliveries')
  listDeliveries(@Query(new ZodValidationPipe(listNotificationDeliveriesQuerySchema)) query: ListNotificationDeliveriesQuery) {
    return this.deliveries.list(query);
  }
}
