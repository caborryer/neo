import { describe, expect, it } from 'vitest';
import {
  createAnnouncementSchema,
  createGreetingSchema,
  listNotificationDeliveriesQuerySchema,
  removePushSubscriptionSchema,
  savePushSubscriptionSchema,
  updateGreetingSchema,
  updateNotificationPreferencesSchema,
  updateNotificationSettingsSchema,
  updateNotificationTemplateSchema,
} from './index';

const UUID = '11111111-1111-4111-8111-111111111111';
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'BKey', auth: 'authKey' } };

describe('suscripciones push (HU-37)', () => {
  it('acepta un endpoint https con claves', () => {
    expect(savePushSubscriptionSchema.safeParse({ ...sub, userAgent: 'Chrome' }).success).toBe(true);
  });
  it('rechaza endpoints http, no URL o demasiado largos', () => {
    expect(savePushSubscriptionSchema.safeParse({ ...sub, endpoint: 'http://push.example.com/x' }).success).toBe(false);
    expect(savePushSubscriptionSchema.safeParse({ ...sub, endpoint: 'no-es-url' }).success).toBe(false);
    expect(savePushSubscriptionSchema.safeParse({ ...sub, endpoint: `https://a.com/${'x'.repeat(1000)}` }).success).toBe(false);
    expect(removePushSubscriptionSchema.safeParse({ endpoint: 'ftp://x.com' }).success).toBe(false);
  });
  it('exige las claves', () => {
    expect(savePushSubscriptionSchema.safeParse({ endpoint: sub.endpoint, keys: { p256dh: 'a' } }).success).toBe(false);
    expect(savePushSubscriptionSchema.safeParse({ endpoint: sub.endpoint }).success).toBe(false);
  });
});

describe('preferencias de avisos (HU-37)', () => {
  it('acepta cambios parciales y quita tipos repetidos', () => {
    const r = updateNotificationPreferencesSchema.parse({ pushEnabled: true, disabledTypes: ['ANNOUNCEMENT', 'ANNOUNCEMENT'] });
    expect(r).toEqual({ pushEnabled: true, disabledTypes: ['ANNOUNCEMENT'] });
  });
  it('rechaza hora mal formada, tipo desconocido, campos extra y cuerpo vacío', () => {
    expect(updateNotificationPreferencesSchema.safeParse({ reminderTime: '7:00' }).success).toBe(false);
    expect(updateNotificationPreferencesSchema.safeParse({ reminderTime: '24:00' }).success).toBe(false);
    expect(updateNotificationPreferencesSchema.safeParse({ reminderTime: '07:30' }).success).toBe(true);
    expect(updateNotificationPreferencesSchema.safeParse({ disabledTypes: ['OTRO'] }).success).toBe(false);
    expect(updateNotificationPreferencesSchema.safeParse({ consentAt: 'x', pushEnabled: true }).success).toBe(false);
    expect(updateNotificationPreferencesSchema.safeParse({}).success).toBe(false);
  });
});

describe('plantillas, saludos y ajustes (HU-37)', () => {
  it('plantilla: título ≤ 80 y mensaje ≤ 500', () => {
    const ok = { title: 'Hola', body: 'Mensaje', active: true };
    expect(updateNotificationTemplateSchema.safeParse(ok).success).toBe(true);
    expect(updateNotificationTemplateSchema.safeParse({ ...ok, title: 'x'.repeat(81) }).success).toBe(false);
    expect(updateNotificationTemplateSchema.safeParse({ ...ok, body: 'x'.repeat(501) }).success).toBe(false);
    expect(updateNotificationTemplateSchema.safeParse({ ...ok, title: '  ' }).success).toBe(false);
    expect(updateNotificationTemplateSchema.safeParse({ title: 'a', body: 'b' }).success).toBe(false);
  });
  it('saludo: ≤ 60, activo por defecto y patch no vacío', () => {
    expect(createGreetingSchema.parse({ text: ' ¡Hola! ' })).toEqual({ text: '¡Hola!', active: true });
    expect(createGreetingSchema.safeParse({ text: 'x'.repeat(61) }).success).toBe(false);
    expect(updateGreetingSchema.safeParse({}).success).toBe(false);
    expect(updateGreetingSchema.safeParse({ active: false }).success).toBe(true);
  });
  it('ajustes: horas HH:mm y patch no vacío', () => {
    expect(updateNotificationSettingsSchema.safeParse({ quietHoursStart: '22:00', quietHoursEnd: '06:30' }).success).toBe(true);
    expect(updateNotificationSettingsSchema.safeParse({ quietHoursStart: '9pm' }).success).toBe(false);
    expect(updateNotificationSettingsSchema.safeParse({}).success).toBe(false);
  });
  it('bitácora: filtros válidos y paginación por defecto', () => {
    expect(listNotificationDeliveriesQuerySchema.parse({}).page).toBe(1);
    expect(listNotificationDeliveriesQuerySchema.safeParse({ status: 'FAILED', channel: 'PUSH', type: 'ANNOUNCEMENT' }).success).toBe(true);
    expect(listNotificationDeliveriesQuerySchema.safeParse({ status: 'X' }).success).toBe(false);
  });
});

describe('comunicados (HU-37)', () => {
  it('ALL descarta los grupos; GROUPS exige al menos uno y quita repetidos', () => {
    expect(createAnnouncementSchema.parse({ title: 'T', body: 'B', audience: 'ALL', groupIds: [UUID] }).groupIds).toEqual([]);
    expect(createAnnouncementSchema.safeParse({ title: 'T', body: 'B', audience: 'GROUPS' }).success).toBe(false);
    expect(createAnnouncementSchema.parse({ title: 'T', body: 'B', audience: 'GROUPS', groupIds: [UUID, UUID] }).groupIds).toEqual([UUID]);
  });
  it('valida largos y uuids', () => {
    expect(createAnnouncementSchema.safeParse({ title: 'x'.repeat(81), body: 'B', audience: 'ALL' }).success).toBe(false);
    expect(createAnnouncementSchema.safeParse({ title: 'T', body: 'x'.repeat(1001), audience: 'ALL' }).success).toBe(false);
    expect(createAnnouncementSchema.safeParse({ title: 'T', body: 'B', audience: 'GROUPS', groupIds: ['no'] }).success).toBe(false);
    expect(createAnnouncementSchema.safeParse({ title: 'T', body: 'B', audience: 'OTHER' }).success).toBe(false);
  });
});
