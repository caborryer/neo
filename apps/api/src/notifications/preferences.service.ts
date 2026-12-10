import { BadRequestException, Injectable } from '@nestjs/common';
import { NotificationChannel, NotificationType } from '@prisma/client';
import type { NotificationPreferencesDto, NotificationTestResultDto, PushPublicKeyDto, PushSubscriptionResultDto, PushUnsubscribeResultDto } from '@neo/shared-types';
import { MAX_PUSH_SUBSCRIPTIONS_PER_USER, type RemovePushSubscriptionInput, type SavePushSubscriptionInput, type UpdateNotificationPreferencesInput } from '@neo/validation';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { PrismaService } from '../database/prisma.service';
import { NUTRITION_NOTIFICATION_TYPES, optionsFor } from './catalog';
import { PushService } from './push.service';

const DEFAULT_REMINDER_TIME = '07:00';

/** Preferencias, consentimiento y suscripciones push de la usuaria autenticada (también la Coach, para sí misma). */
@Injectable()
export class PreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  getPublicKey(): PushPublicKeyDto {
    return { publicKey: this.push.getPublicKey(), enabled: this.push.isEnabled() };
  }

  /**
   * Alta o reasignación de un endpoint. Si el endpoint ya existe para otra usuaria (mismo navegador, otra sesión)
   * pasa a la actual. Máximo 10 por usuaria: se borran las más antiguas.
   */
  async subscribe(user: AuthenticatedUser, input: SavePushSubscriptionInput): Promise<PushSubscriptionResultDto> {
    await this.prisma.$transaction(async (tx) => {
      await tx.pushSubscription.upsert({
        where: { endpoint: input.endpoint },
        create: { userId: user.id, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent ?? null },
        update: { userId: user.id, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent ?? null },
      });
      const all = await tx.pushSubscription.findMany({ where: { userId: user.id }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], select: { id: true } });
      const extra = all.slice(MAX_PUSH_SUBSCRIPTIONS_PER_USER).map((s) => s.id);
      if (extra.length > 0) await tx.pushSubscription.deleteMany({ where: { id: { in: extra } } });
    });
    return { subscribed: true };
  }

  /** Solo se puede borrar una suscripción propia (el filtro por userId impide tocar las ajenas). */
  async unsubscribe(user: AuthenticatedUser, input: RemovePushSubscriptionInput): Promise<PushUnsubscribeResultDto> {
    const res = await this.prisma.pushSubscription.deleteMany({ where: { endpoint: input.endpoint, userId: user.id } });
    return { removed: res.count > 0 };
  }

  async get(user: AuthenticatedUser): Promise<NotificationPreferencesDto> {
    const [pref, subs] = await Promise.all([
      this.prisma.notificationPreference.findUnique({ where: { userId: user.id } }),
      this.prisma.pushSubscription.count({ where: { userId: user.id } }),
    ]);
    return this.toDto(user, pref, subs > 0);
  }

  /**
   * Actualización parcial. El consentimiento (`consentAt`) se registra al activar el primer canal externo
   * y se borra cuando quedan ambos apagados. Los tipos que no corresponden al rol se ignoran.
   */
  async update(user: AuthenticatedUser, input: UpdateNotificationPreferencesInput): Promise<NotificationPreferencesDto> {
    const current = await this.prisma.notificationPreference.findUnique({ where: { userId: user.id } });
    const pushEnabled = input.pushEnabled ?? current?.pushEnabled ?? false;
    const emailEnabled = input.emailEnabled ?? current?.emailEnabled ?? false;
    const anyChannel = pushEnabled || emailEnabled;
    const consentAt = anyChannel ? (current?.consentAt ?? new Date()) : null;
    const allowed = new Set<NotificationType>(optionsFor(user.role, user.nutritionEnabled).map((o) => o.type));
    let disabledTypes = input.disabledTypes ? (input.disabledTypes as NotificationType[]).filter((t) => allowed.has(t)) : undefined;
    if (disabledTypes && user.role === 'USER' && !user.nutritionEnabled) {
      // HU-38: sin Nutrición esas opciones están ocultas; lo que ya tenía guardado se conserva tal cual.
      const kept = (current?.disabledTypes ?? []).filter((t) => NUTRITION_NOTIFICATION_TYPES.includes(t));
      disabledTypes = [...disabledTypes, ...kept];
    }

    const saved = await this.prisma.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, pushEnabled, emailEnabled, consentAt, disabledTypes: disabledTypes ?? [], reminderTime: input.reminderTime ?? DEFAULT_REMINDER_TIME },
      update: { pushEnabled, emailEnabled, consentAt, ...(disabledTypes ? { disabledTypes } : {}), ...(input.reminderTime ? { reminderTime: input.reminderTime } : {}) },
    });
    const subs = await this.prisma.pushSubscription.count({ where: { userId: user.id } });
    return this.toDto(user, saved, subs > 0);
  }

  /**
   * Prueba: encola un aviso de ejemplo directo a la cola (sin crear notificación interna) por cada canal activo.
   * Una prueba por minuto y canal (dedupeKey); el worker la entrega ignorando el horario silencioso.
   */
  async test(user: AuthenticatedUser, now: Date = new Date()): Promise<NotificationTestResultDto> {
    const pref = await this.prisma.notificationPreference.findUnique({ where: { userId: user.id } });
    const channels: NotificationChannel[] = [];
    if (pref?.pushEnabled) channels.push(NotificationChannel.PUSH);
    if (pref?.emailEnabled) channels.push(NotificationChannel.EMAIL);
    if (channels.length === 0) throw new BadRequestException('Activa al menos un canal (push o correo) para enviar una prueba');
    const minute = now.toISOString().slice(0, 16);
    await this.prisma.notificationDelivery.createMany({
      data: channels.map((channel) => ({ userId: user.id, channel, type: NotificationType.ANNOUNCEMENT, dedupeKey: `test:${user.id}:${minute}:${channel}`, nextAttemptAt: now })),
      skipDuplicates: true,
    });
    return { queued: channels as NotificationTestResultDto["queued"] };
  }

  private toDto(user: AuthenticatedUser, pref: { pushEnabled: boolean; emailEnabled: boolean; disabledTypes: NotificationType[]; reminderTime: string; consentAt: Date | null } | null, hasPush: boolean): NotificationPreferencesDto {
    const options = optionsFor(user.role, user.nutritionEnabled);
    const visible = new Set<NotificationType>(options.map((o) => o.type));
    return {
      pushEnabled: pref?.pushEnabled ?? false,
      emailEnabled: pref?.emailEnabled ?? false,
      disabledTypes: (pref?.disabledTypes ?? []).filter((t) => visible.has(t)) as NotificationPreferencesDto['disabledTypes'],
      reminderTime: pref?.reminderTime ?? DEFAULT_REMINDER_TIME,
      consentAt: pref?.consentAt ? pref.consentAt.toISOString() : null,
      hasPushSubscription: hasPush,
      availableTypes: options as NotificationPreferencesDto['availableTypes'],
    };
  }
}
