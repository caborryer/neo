import { Injectable } from '@nestjs/common';
import type { NotificationSettingsDto } from '@neo/shared-types';
import type { UpdateNotificationSettingsInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../database/prisma.service';

export const DEFAULT_SETTINGS: NotificationSettingsDto = {
  workoutReminderEnabled: true,
  dailyChallengeReminderEnabled: true,
  quietHoursStart: '21:00',
  quietHoursEnd: '07:00',
};

/** Ajustes globales de avisos (una sola fila, id = 1). Si faltara la fila se usan los valores por defecto. */
@Injectable()
export class NotificationSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<NotificationSettingsDto> {
    const row = await this.prisma.notificationSetting.findUnique({ where: { id: 1 } });
    if (!row) return { ...DEFAULT_SETTINGS };
    return {
      workoutReminderEnabled: row.workoutReminderEnabled,
      dailyChallengeReminderEnabled: row.dailyChallengeReminderEnabled,
      quietHoursStart: row.quietHoursStart,
      quietHoursEnd: row.quietHoursEnd,
    };
  }

  async update(actorId: string, input: UpdateNotificationSettingsInput): Promise<NotificationSettingsDto> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.notificationSetting.upsert({ where: { id: 1 }, create: { id: 1, ...input }, update: input });
      await this.audit.record({ actorId, action: 'NOTIFICATION_SETTINGS_UPDATED', resource: 'NotificationSetting', resourceId: '1', metadata: input }, tx);
      return {
        workoutReminderEnabled: row.workoutReminderEnabled,
        dailyChallengeReminderEnabled: row.dailyChallengeReminderEnabled,
        quietHoursStart: row.quietHoursStart,
        quietHoursEnd: row.quietHoursEnd,
      };
    });
  }
}
