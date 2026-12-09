import { z } from 'zod';
import { PAGINATION } from '@neo/config';
import { AnnouncementAudience, DeliveryStatus, NotificationChannel, NotificationType } from '@neo/shared-types';

/** HU-37: esquemas de avisos por Web Push y correo (compartidos por web y api). */

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const hhmmSchema = z.string({ error: 'La hora es obligatoria' }).regex(HHMM, 'Usa el formato HH:mm');

const notificationTypeSchema = z.enum(Object.values(NotificationType) as [NotificationType, ...NotificationType[]], { error: 'Tipo de aviso inválido' });

export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

/** El endpoint de Web Push debe ser https (los servicios de push de los navegadores siempre lo son). */
const pushEndpointSchema = z
  .string({ error: 'El endpoint es obligatorio' })
  .trim()
  .max(1000, 'Endpoint demasiado largo')
  .refine((v) => {
    try {
      return new URL(v).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'El endpoint debe ser una URL https');

export const savePushSubscriptionSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: z.string({ error: 'Falta la clave p256dh' }).trim().min(1, 'Falta la clave p256dh').max(200, 'Clave inválida'),
    auth: z.string({ error: 'Falta la clave auth' }).trim().min(1, 'Falta la clave auth').max(100, 'Clave inválida'),
  }),
  userAgent: z.string().trim().max(300, 'Máximo 300 caracteres').optional(),
});
export type SavePushSubscriptionInput = z.output<typeof savePushSubscriptionSchema>;

export const removePushSubscriptionSchema = z.object({ endpoint: pushEndpointSchema });
export type RemovePushSubscriptionInput = z.output<typeof removePushSubscriptionSchema>;

/** Actualización parcial: solo cambian los campos enviados. Al activar un canal se registra el consentimiento. */
export const updateNotificationPreferencesSchema = z
  .object({
    pushEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    disabledTypes: z.array(notificationTypeSchema).max(30, 'Demasiados tipos').transform((v) => [...new Set(v)]),
    reminderTime: hhmmSchema,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios que guardar');
export type UpdateNotificationPreferencesInput = z.output<typeof updateNotificationPreferencesSchema>;

export const NOTIFICATION_TITLE_MAX = 80;
export const NOTIFICATION_BODY_MAX = 500;

export const updateNotificationTemplateSchema = z.object({
  title: z.string({ error: 'El título es obligatorio' }).trim().min(1, 'El título es obligatorio').max(NOTIFICATION_TITLE_MAX, `Máximo ${NOTIFICATION_TITLE_MAX} caracteres`),
  body: z.string({ error: 'El mensaje es obligatorio' }).trim().min(1, 'El mensaje es obligatorio').max(NOTIFICATION_BODY_MAX, `Máximo ${NOTIFICATION_BODY_MAX} caracteres`),
  active: z.boolean({ error: 'Indica si está activa' }),
});
export type UpdateNotificationTemplateInput = z.output<typeof updateNotificationTemplateSchema>;

export const notificationTemplateTypeParamSchema = notificationTypeSchema;

export const GREETING_MAX = 60;

const greetingTextSchema = z.string({ error: 'El saludo es obligatorio' }).trim().min(1, 'El saludo es obligatorio').max(GREETING_MAX, `Máximo ${GREETING_MAX} caracteres`);

export const createGreetingSchema = z.object({
  text: greetingTextSchema,
  active: z.boolean().default(true),
  sortOrder: z.number().int('Debe ser un número entero').min(0).max(10_000).optional(),
});
export type CreateGreetingInput = z.output<typeof createGreetingSchema>;

export const updateGreetingSchema = z
  .object({
    text: greetingTextSchema,
    active: z.boolean(),
    sortOrder: z.number().int('Debe ser un número entero').min(0).max(10_000),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios que guardar');
export type UpdateGreetingInput = z.output<typeof updateGreetingSchema>;

export const updateNotificationSettingsSchema = z
  .object({
    workoutReminderEnabled: z.boolean(),
    dailyChallengeReminderEnabled: z.boolean(),
    quietHoursStart: hhmmSchema,
    quietHoursEnd: hhmmSchema,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios que guardar');
export type UpdateNotificationSettingsInput = z.output<typeof updateNotificationSettingsSchema>;

const listBase = z.object({
  page: z.coerce.number().int().min(1).default(PAGINATION.defaultPage),
  limit: z.coerce.number().int().min(1).max(PAGINATION.maxLimit).default(PAGINATION.defaultLimit),
});

export const listNotificationDeliveriesQuerySchema = listBase.extend({
  status: z.enum(Object.values(DeliveryStatus) as [DeliveryStatus, ...DeliveryStatus[]]).optional(),
  channel: z.enum(Object.values(NotificationChannel) as [NotificationChannel, ...NotificationChannel[]]).optional(),
  type: notificationTypeSchema.optional(),
});
export type ListNotificationDeliveriesQuery = z.output<typeof listNotificationDeliveriesQuerySchema>;

export const listAnnouncementsQuerySchema = listBase;
export type ListAnnouncementsQuery = z.output<typeof listAnnouncementsQuerySchema>;

export const ANNOUNCEMENT_MAX_RECIPIENTS = 500;

export const createAnnouncementSchema = z
  .object({
    title: z.string({ error: 'El título es obligatorio' }).trim().min(1, 'El título es obligatorio').max(80, 'Máximo 80 caracteres'),
    body: z.string({ error: 'El mensaje es obligatorio' }).trim().min(1, 'El mensaje es obligatorio').max(1000, 'Máximo 1000 caracteres'),
    audience: z.enum(Object.values(AnnouncementAudience) as [AnnouncementAudience, ...AnnouncementAudience[]], { error: 'Elige a quién va dirigido' }),
    groupIds: z.array(z.string().uuid('Grupo inválido')).max(50, 'Máximo 50 grupos').default([]),
  })
  .superRefine((v, ctx) => {
    if (v.audience === 'GROUPS' && v.groupIds.length === 0) ctx.addIssue({ code: 'custom', path: ['groupIds'], message: 'Elige al menos un grupo' });
  })
  .transform((v) => ({ ...v, groupIds: v.audience === 'ALL' ? [] : [...new Set(v.groupIds)] }));
export type CreateAnnouncementInput = z.output<typeof createAnnouncementSchema>;
