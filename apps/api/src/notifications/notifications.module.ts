import { Global, Module } from '@nestjs/common';
import { AnnouncementsController, CoachAnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { CoachNotificationsController } from './coach-notifications.controller';
import { DeliveriesService } from './deliveries.service';
import { DeliveryWorker } from './delivery.worker';
import { GreetingsService } from './greetings.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PreferencesController } from './preferences.controller';
import { PreferencesService } from './preferences.service';
import { PushService } from './push.service';
import { RemindersService } from './reminders.service';
import { NotificationSettingsService } from './settings.service';
import { TemplatesService } from './templates.service';

/** Global: los módulos de dominio la inyectan para avisar sin importar el módulo en cada uno. */
@Global()
@Module({
  // PreferencesController antes que NotificationsController no hace falta: sus rutas no chocan con `:id/read`.
  controllers: [NotificationsController, PreferencesController, CoachNotificationsController, CoachAnnouncementsController, AnnouncementsController],
  providers: [
    NotificationsService,
    PushService,
    PreferencesService,
    TemplatesService,
    GreetingsService,
    NotificationSettingsService,
    DeliveriesService,
    AnnouncementsService,
    DeliveryWorker,
    RemindersService,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
