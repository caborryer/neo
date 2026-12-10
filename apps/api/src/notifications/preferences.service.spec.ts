import { BadRequestException } from '@nestjs/common';
import { PreferencesService } from './preferences.service';

const user: any = { id: 'u1', role: 'USER', nutritionEnabled: true };
const userNoNutrition: any = { id: 'u1', role: 'USER', nutritionEnabled: false };
const coach: any = { id: 'c1', role: 'COACH' };
const row = (over: object = {}) => ({ userId: 'u1', pushEnabled: false, emailEnabled: false, consentAt: null, disabledTypes: [], reminderTime: '07:00', ...over });
const ep = (n: number) => `https://push.example.com/${n}`;

function setup(vapid = true) {
  const tx: any = {
    pushSubscription: { upsert: jest.fn(), findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn() },
  };
  const prisma: any = {
    notificationPreference: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockImplementation(async ({ create, update }: any) => row({ ...create, ...update })) },
    pushSubscription: { count: jest.fn().mockResolvedValue(0), deleteMany: jest.fn() },
    notificationDelivery: { createMany: jest.fn() },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const push: any = { getPublicKey: () => (vapid ? 'PUBKEY' : null), isEnabled: () => vapid };
  return { service: new PreferencesService(prisma, push), prisma, tx };
}

describe('PreferencesService.get / clave pública (HU-37)', () => {
  it('sin fila todo está apagado, con la hora por defecto y los tipos de su rol', async () => {
    const { service } = setup();
    const dto = await service.get(user);
    expect(dto).toMatchObject({ pushEnabled: false, emailEnabled: false, disabledTypes: [], reminderTime: '07:00', consentAt: null, hasPushSubscription: false });
    const labels = dto.availableTypes.map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(['Entrenamientos asignados', 'Cambios de entrenamiento', 'Nuevos retos', 'Recordatorio de entrenamiento', 'Recordatorio del reto diario', 'Comunicados', 'Mensajes de tu Coach']));
    expect(dto.availableTypes.map((t) => t.group)).toEqual(expect.arrayContaining(['Logros y metas', 'Plan de alimentación']));
    expect((await service.get(coach)).availableTypes.map((t) => t.type)).toEqual(['NEW_MESSAGE', 'FEEDBACK_RECEIVED', 'MEAL_LOG_PENDING_REVIEW']);
  });

  it('HU-38: sin Nutrición activada se ocultan los avisos de Plan de alimentación', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findUnique.mockResolvedValue(row({ disabledTypes: ['MEAL_LOG_REVIEWED', 'WORKOUT_ASSIGNED'] }));
    const dto = await service.get(userNoNutrition);
    const types = dto.availableTypes.map((t) => t.type);
    expect(types).not.toContain('NUTRITION_PLAN_ASSIGNED');
    expect(types).not.toContain('MEAL_LOG_REVIEWED');
    expect(types).toContain('WORKOUT_ASSIGNED');
    expect(dto.availableTypes.map((t) => t.group)).not.toContain('Plan de alimentación');
    expect(dto.disabledTypes).toEqual(['WORKOUT_ASSIGNED']);
    expect((await service.get(coach)).availableTypes).toHaveLength(3);
  });

  it('HU-38: al guardar sin Nutrición se conservan las preferencias de nutrición ya almacenadas', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findUnique.mockResolvedValue(row({ disabledTypes: ['MEAL_LOG_REVIEWED'] }));
    await service.update(userNoNutrition, { disabledTypes: ['WORKOUT_ASSIGNED', 'NUTRITION_PLAN_ASSIGNED'] as any });
    expect(prisma.notificationPreference.upsert.mock.calls[0][0].update.disabledTypes).toEqual(['WORKOUT_ASSIGNED', 'MEAL_LOG_REVIEWED']);
  });

  it('public-key: con y sin VAPID', () => {
    expect(setup().service.getPublicKey()).toEqual({ publicKey: 'PUBKEY', enabled: true });
    expect(setup(false).service.getPublicKey()).toEqual({ publicKey: null, enabled: false });
  });
});

describe('PreferencesService.update (consentimiento)', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-09T15:00:00Z')));
  afterEach(() => jest.useRealTimers());

  it('al activar el primer canal registra consentAt', async () => {
    const { service, prisma } = setup();
    const dto = await service.update(user, { pushEnabled: true });
    expect(prisma.notificationPreference.upsert.mock.calls[0][0].create).toMatchObject({ pushEnabled: true, emailEnabled: false, consentAt: new Date('2026-12-09T15:00:00Z') });
    expect(dto.consentAt).toBe('2026-12-09T15:00:00.000Z');
  });

  it('activar otro canal después conserva la fecha original del consentimiento', async () => {
    const { service, prisma } = setup();
    const old = new Date('2026-11-01T10:00:00Z');
    prisma.notificationPreference.findUnique.mockResolvedValue(row({ pushEnabled: true, consentAt: old }));
    await service.update(user, { emailEnabled: true });
    expect(prisma.notificationPreference.upsert.mock.calls[0][0].update).toMatchObject({ pushEnabled: true, emailEnabled: true, consentAt: old });
  });

  it('al apagar ambos canales borra el consentimiento', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findUnique.mockResolvedValue(row({ pushEnabled: true, emailEnabled: true, consentAt: new Date() }));
    await service.update(user, { pushEnabled: false, emailEnabled: false });
    expect(prisma.notificationPreference.upsert.mock.calls[0][0].update).toMatchObject({ pushEnabled: false, emailEnabled: false, consentAt: null });
  });

  it('un cambio solo de hora o de tipos no toca los canales ni el consentimiento', async () => {
    const { service, prisma } = setup();
    const old = new Date('2026-11-01T10:00:00Z');
    prisma.notificationPreference.findUnique.mockResolvedValue(row({ emailEnabled: true, consentAt: old }));
    await service.update(user, { reminderTime: '06:30', disabledTypes: ['ANNOUNCEMENT'] as any });
    expect(prisma.notificationPreference.upsert.mock.calls[0][0].update).toEqual({ pushEnabled: false, emailEnabled: true, consentAt: old, disabledTypes: ['ANNOUNCEMENT'], reminderTime: '06:30' });
  });

  it('ignora tipos que no corresponden a su rol (la usuaria no apaga tipos de la Coach)', async () => {
    const { service, prisma } = setup();
    await service.update(user, { disabledTypes: ['FEEDBACK_RECEIVED', 'WORKOUT_ASSIGNED'] as any });
    expect(prisma.notificationPreference.upsert.mock.calls[0][0].create.disabledTypes).toEqual(['WORKOUT_ASSIGNED']);
  });
});

describe('PreferencesService · suscripciones push', () => {
  const input = (n = 1) => ({ endpoint: ep(n), keys: { p256dh: 'p', auth: 'a' }, userAgent: 'Chrome' });

  it('hace upsert por endpoint y lo reasigna a la usuaria actual si era de otra', async () => {
    const { service, tx } = setup();
    expect(await service.subscribe(user, input())).toEqual({ subscribed: true });
    const arg = tx.pushSubscription.upsert.mock.calls[0][0];
    expect(arg.where).toEqual({ endpoint: ep(1) });
    expect(arg.create).toMatchObject({ userId: 'u1', endpoint: ep(1) });
    expect(arg.update).toMatchObject({ userId: 'u1', p256dh: 'p', auth: 'a' });
  });

  it('máximo 10 por usuaria: borra las más antiguas', async () => {
    const { service, tx } = setup();
    tx.pushSubscription.findMany.mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ id: `s${i}` })));
    await service.subscribe(user, input());
    expect(tx.pushSubscription.findMany.mock.calls[0][0].orderBy[0]).toEqual({ createdAt: 'desc' });
    expect(tx.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['s10', 's11'] } } });
  });

  it('con 10 o menos no borra nada', async () => {
    const { service, tx } = setup();
    tx.pushSubscription.findMany.mockResolvedValue(Array.from({ length: 10 }, (_, i) => ({ id: `s${i}` })));
    await service.subscribe(user, input());
    expect(tx.pushSubscription.deleteMany).not.toHaveBeenCalled();
  });

  it('solo puede borrar las propias (el filtro incluye userId)', async () => {
    const { service, prisma } = setup();
    prisma.pushSubscription.deleteMany.mockResolvedValue({ count: 0 });
    expect(await service.unsubscribe(user, { endpoint: ep(1) })).toEqual({ removed: false });
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { endpoint: ep(1), userId: 'u1' } });
    prisma.pushSubscription.deleteMany.mockResolvedValue({ count: 1 });
    expect(await service.unsubscribe(user, { endpoint: ep(1) })).toEqual({ removed: true });
  });
});

describe('PreferencesService.test', () => {
  const NOW = new Date('2026-12-09T15:00:20Z');

  it('encola una prueba por canal activo con clave por minuto', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findUnique.mockResolvedValue(row({ pushEnabled: true, emailEnabled: true }));
    expect(await service.test(user, NOW)).toEqual({ queued: ['PUSH', 'EMAIL'] });
    const { data, skipDuplicates } = prisma.notificationDelivery.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data.map((d: any) => d.dedupeKey)).toEqual(['test:u1:2026-12-09T15:00:PUSH', 'test:u1:2026-12-09T15:00:EMAIL']);
    expect(data[0]).toMatchObject({ userId: 'u1', type: 'ANNOUNCEMENT', channel: 'PUSH' });
    expect(data[0].notificationId).toBeUndefined();
  });

  it('sin canales activos → 400', async () => {
    const { service, prisma } = setup();
    await expect(service.test(user, NOW)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });
});
