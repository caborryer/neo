import { Body, Controller, Delete, Get, HttpCode, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  removePushSubscriptionSchema,
  savePushSubscriptionSchema,
  updateNotificationPreferencesSchema,
  type RemovePushSubscriptionInput,
  type SavePushSubscriptionInput,
  type UpdateNotificationPreferencesInput,
} from '@neo/validation';
import { CurrentUser } from '../common/decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { PreferencesService } from './preferences.service';

/** Push, preferencias y prueba de avisos. Para ambos roles; cada una gestiona solo lo suyo. */
@Controller('notifications')
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get('push/public-key')
  publicKey() {
    return this.preferences.getPublicKey();
  }

  @Post('push/subscriptions')
  subscribe(@CurrentUser() user: AuthenticatedUser, @Body(new ZodValidationPipe(savePushSubscriptionSchema)) body: SavePushSubscriptionInput) {
    return this.preferences.subscribe(user, body);
  }

  @Delete('push/subscriptions')
  unsubscribe(@CurrentUser() user: AuthenticatedUser, @Body(new ZodValidationPipe(removePushSubscriptionSchema)) body: RemovePushSubscriptionInput) {
    return this.preferences.unsubscribe(user, body);
  }

  @Get('preferences')
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.preferences.get(user);
  }

  @Put('preferences')
  update(@CurrentUser() user: AuthenticatedUser, @Body(new ZodValidationPipe(updateNotificationPreferencesSchema)) body: UpdateNotificationPreferencesInput) {
    return this.preferences.update(user, body);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(200)
  @Post('test')
  test(@CurrentUser() user: AuthenticatedUser) {
    return this.preferences.test(user);
  }
}
