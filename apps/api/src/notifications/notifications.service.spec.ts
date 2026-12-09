import { NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

const row = (over: object = {}) => ({ id: 'n1', userId: 'u1', type: 'WORKOUT_ASSIGNED', title: 't', message: 'm', data: { assignmentId: 'a1' }, readAt: null, createdAt: new Date('2026-11-18T10:00:00Z'), ...over });

const pref = (over: object = {}) => ({ userId: 'a', pushEnabled: false, emailEnabled: false, disabledTypes: [], ...over });

function setup() {
  const prisma: any = {
    notification: {
      createManyAndReturn: jest.fn().mockImplementation(async ({ data }: any) => data.map((d: any, i: number) => ({ id: `n${i + 1}`, userId: d.userId, type: d.type }))),
      count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn(),
    },
    notificationPreference: { findMany: jest.fn().mockResolvedValue([]) },
    notificationTemplate: { findMany: jest.fn().mockResolvedValue([]) },
    pushSubscription: { findMany: jest.fn().mockResolvedValue([]) },
    notificationDelivery: { createMany: jest.fn() },
    reminderLog: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    user: { findUnique: jest.fn() },
    workoutAssignment: { count: jest.fn() },
    $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
  };
  return { service: new NotificationsService(prisma), prisma };
}

const entry = (over: object = {}) => ({ userId: 'a', type: 'WORKOUT_ASSIGNED' as any, title: 't', message: 'm', ...over });

describe('NotificationsService (HU-25)', () => {
  it('notify crea varias en una sola consulta y no hace nada con una lista vacía', async () => {
    const { service, prisma } = setup();
    await service.notify([]);
    expect(prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
    await service.notify([entry(), entry({ userId: 'b' })]);
    expect(prisma.notification.createManyAndReturn.mock.calls[0][0].data).toHaveLength(2);
  });

  it('usa el cliente de la transacción cuando se lo pasan (notificación y envíos en la misma)', async () => {
    const { service, prisma } = setup();
    const tx: any = {
      notification: { createManyAndReturn: jest.fn().mockResolvedValue([{ id: 'n1', userId: 'a', type: 'WORKOUT_ASSIGNED' }]) },
      notificationPreference: { findMany: jest.fn().mockResolvedValue([pref({ pushEnabled: true })]) },
      notificationTemplate: { findMany: jest.fn().mockResolvedValue([]) },
      pushSubscription: { findMany: jest.fn().mockResolvedValue([]) },
      notificationDelivery: { createMany: jest.fn() },
    };
    await service.notify(entry(), tx);
    expect(tx.notification.createManyAndReturn).toHaveBeenCalled();
    expect(tx.notificationDelivery.createMany).toHaveBeenCalled();
    expect(prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
    expect(prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });

  it('notifyCoachOf avisa a la Coach de la usuaria y reemplaza {name}', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({ coachId: 'c1', firstName: 'Ana', lastName: 'Ruiz' });
    await service.notifyCoachOf('u1', { type: 'MEAL_LOG_PENDING_REVIEW' as any, title: 'Revisar', message: '{name} envió algo.' });
    expect(prisma.notification.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({ userId: 'c1', message: 'Ana Ruiz envió algo.' });
  });

  it('notifyCoachOf no hace nada si la usuaria no tiene Coach', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({ coachId: null, firstName: 'A', lastName: 'B' });
    await service.notifyCoachOf('u1', { type: 'FEEDBACK_RECEIVED' as any, title: 't', message: 'm' });
    expect(prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('list filtra siempre por la usuaria autenticada y admite solo no leídas', async () => {
    const { service, prisma } = setup();
    prisma.notification.findMany.mockResolvedValue([row()]);
    prisma.notification.count.mockResolvedValue(1);
    const res = await service.list({ id: 'u1' } as any, { page: 1, limit: 20, unread: 'true' });
    expect(prisma.notification.findMany.mock.calls[0][0].where).toEqual({ userId: 'u1', readAt: null });
    expect(res.data[0]).toMatchObject({ id: 'n1', readAt: null, createdAt: '2026-11-18T10:00:00.000Z' });
    expect(res.meta).toMatchObject({ total: 1, totalPages: 1 });
  });

  it('markRead de una ajena → 404 y no modifica nada', async () => {
    const { service, prisma } = setup();
    prisma.notification.findFirst.mockResolvedValue(null);
    await expect(service.markRead({ id: 'u1' } as any, 'n9')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.notification.findFirst.mock.calls[0][0].where).toEqual({ id: 'n9', userId: 'u1' });
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('markRead marca la propia y es idempotente', async () => {
    const { service, prisma } = setup();
    prisma.notification.findFirst.mockResolvedValueOnce(row());
    prisma.notification.update.mockResolvedValue(row({ readAt: new Date('2026-11-18T11:00:00Z') }));
    expect((await service.markRead({ id: 'u1' } as any, 'n1')).readAt).not.toBeNull();
    prisma.notification.findFirst.mockResolvedValueOnce(row({ readAt: new Date() }));
    await service.markRead({ id: 'u1' } as any, 'n1');
    expect(prisma.notification.update).toHaveBeenCalledTimes(1);
  });

  it('markAllRead solo toca las no leídas de la usuaria; unreadCount cuenta las suyas', async () => {
    const { service, prisma } = setup();
    prisma.notification.updateMany.mockResolvedValue({ count: 4 });
    expect(await service.markAllRead('u1')).toEqual({ updated: 4 });
    expect(prisma.notification.updateMany.mock.calls[0][0].where).toEqual({ userId: 'u1', readAt: null });
    prisma.notification.count.mockResolvedValue(3);
    expect(await service.unreadCount('u1')).toEqual({ count: 3 });
  });
});

describe('NotificationsService · envíos externos (HU-37)', () => {
  const deliveries = (prisma: any): any[] => prisma.notificationDelivery.createMany.mock.calls.flatMap((c: any) => c[0].data);

  it('sin preferencias activadas no encola nada (solo notificación interna)', async () => {
    const { service, prisma } = setup();
    await service.notify(entry());
    expect(prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });

  it('push activado → un envío PUSH con dedupeKey notificación:canal y skipDuplicates', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ pushEnabled: true })]);
    prisma.pushSubscription.findMany.mockResolvedValue([{ userId: 'a' }]);
    await service.notify(entry());
    expect(deliveries(prisma)).toEqual([{ notificationId: 'n1', userId: 'a', type: 'WORKOUT_ASSIGNED', channel: 'PUSH', dedupeKey: 'n1:PUSH' }]);
    expect(prisma.notificationDelivery.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
  });

  it('lee las preferencias de todas las destinatarias en una sola consulta', async () => {
    const { service, prisma } = setup();
    await service.notify([entry({ userId: 'a' }), entry({ userId: 'b' }), entry({ userId: 'a' })]);
    expect(prisma.notificationPreference.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.notificationPreference.findMany.mock.calls[0][0].where.userId.in).toEqual(['a', 'b']);
  });

  it('respaldo por correo: solo si activó correo y (no tiene push o no tiene suscripciones)', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([
      pref({ userId: 'a', pushEnabled: true, emailEnabled: true }), // con suscripción → solo push
      pref({ userId: 'b', pushEnabled: true, emailEnabled: true }), // sin suscripción → push + correo
      pref({ userId: 'c', emailEnabled: true }), // solo correo
      pref({ userId: 'd', pushEnabled: true }), // push sin suscripción y sin correo → solo push
    ]);
    prisma.pushSubscription.findMany.mockResolvedValue([{ userId: 'a' }]);
    prisma.notification.createManyAndReturn.mockResolvedValue(['a', 'b', 'c', 'd'].map((u, i) => ({ id: `n${i}`, userId: u, type: 'WORKOUT_ASSIGNED' })));
    await service.notify(['a', 'b', 'c', 'd'].map((userId) => entry({ userId })));
    expect(deliveries(prisma).map((d) => `${d.userId}:${d.channel}`)).toEqual(['a:PUSH', 'b:PUSH', 'b:EMAIL', 'c:EMAIL', 'd:PUSH']);
  });

  it('respeta los tipos desactivados por la usuaria', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ pushEnabled: true, disabledTypes: ['WORKOUT_ASSIGNED'] })]);
    await service.notify(entry());
    expect(prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });

  it('respeta la plantilla desactivada por la Coach', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ pushEnabled: true })]);
    prisma.notificationTemplate.findMany.mockResolvedValue([{ type: 'WORKOUT_ASSIGNED' }]);
    await service.notify(entry());
    expect(prisma.notificationTemplate.findMany.mock.calls[0][0].where).toMatchObject({ active: false });
    expect(prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });

  it('los tipos sin plantilla (MEAL_REMINDER) nunca salen por canales externos', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ pushEnabled: true })]);
    await service.notify(entry({ type: 'MEAL_REMINDER' }));
    expect(prisma.notificationPreference.findMany).not.toHaveBeenCalled();
    expect(prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });

  it('la Coach también puede recibirlos para sí misma (notifyCoachOf pasa por notify)', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue({ coachId: 'a', firstName: 'Ana', lastName: 'R' });
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ emailEnabled: true })]);
    await service.notifyCoachOf('u1', { type: 'FEEDBACK_RECEIVED' as any, title: 't', message: 'm' });
    expect(deliveries(prisma)).toMatchObject([{ userId: 'a', channel: 'EMAIL', type: 'FEEDBACK_RECEIVED' }]);
  });
});

describe('NotificationsService · notifyOnce y meta semanal (HU-37)', () => {
  it('notifyOnce solo crea la notificación la primera vez que se usa la clave', async () => {
    const { service, prisma } = setup();
    expect(await service.notifyOnce('k1', entry())).toBe(true);
    expect(prisma.reminderLog.createMany).toHaveBeenCalledWith({ data: [{ key: 'k1' }], skipDuplicates: true });
    expect(prisma.notification.createManyAndReturn).toHaveBeenCalledTimes(1);
    prisma.reminderLog.createMany.mockResolvedValue({ count: 0 });
    expect(await service.notifyOnce('k1', entry())).toBe(false);
    expect(prisma.notification.createManyAndReturn).toHaveBeenCalledTimes(1);
  });

  describe('notifyWeeklyGoalIfReached', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-09T15:00:00Z')); // miércoles en Bogotá
    });
    afterEach(() => jest.useRealTimers());
    const u = { id: 'u1', timezone: 'America/Bogota' };

    it('al cruzar la meta (completadas == meta) avisa una vez, con clave por semana (lunes)', async () => {
      const { service, prisma } = setup();
      prisma.user.findUnique.mockResolvedValue({ weeklyGoal: 3 });
      prisma.workoutAssignment.count.mockResolvedValue(3);
      expect(await service.notifyWeeklyGoalIfReached(u)).toBe(true);
      expect(prisma.reminderLog.createMany.mock.calls[0][0].data[0].key).toBe('goal:u1:2026-12-07');
      expect(prisma.notification.createManyAndReturn.mock.calls[0][0].data[0]).toMatchObject({ userId: 'u1', type: 'WEEKLY_GOAL_REACHED', data: { weekStart: '2026-12-07' } });
      const where = prisma.workoutAssignment.count.mock.calls[0][0].where;
      expect(where).toMatchObject({ userId: 'u1', status: 'COMPLETED' });
      expect(where.scheduledDate.gte.toISOString()).toBe('2026-12-07T00:00:00.000Z');
      expect(where.scheduledDate.lte.toISOString()).toBe('2026-12-09T00:00:00.000Z');
    });

    it('no avisa si todavía no llega a la meta ni si ya la había superado (solo el cruce exacto)', async () => {
      const { service, prisma } = setup();
      prisma.user.findUnique.mockResolvedValue({ weeklyGoal: 3 });
      for (const done of [1, 2, 4]) {
        prisma.workoutAssignment.count.mockResolvedValue(done);
        expect(await service.notifyWeeklyGoalIfReached(u)).toBe(false);
      }
      expect(prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
    });

    it('si ya avisó esa semana (clave repetida) no vuelve a avisar', async () => {
      const { service, prisma } = setup();
      prisma.user.findUnique.mockResolvedValue({ weeklyGoal: 3 });
      prisma.workoutAssignment.count.mockResolvedValue(3);
      prisma.reminderLog.createMany.mockResolvedValue({ count: 0 });
      expect(await service.notifyWeeklyGoalIfReached(u)).toBe(false);
      expect(prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
    });
  });
});
