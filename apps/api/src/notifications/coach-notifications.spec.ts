import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DeliveriesService } from './deliveries.service';
import { GreetingsService } from './greetings.service';
import { NotificationSettingsService } from './settings.service';
import { TemplatesService } from './templates.service';

const g = (id: string, over: object = {}) => ({ id, text: `Saludo ${id}`, active: true, sortOrder: 1, createdAt: new Date('2026-12-01T00:00:00Z'), ...over });

describe('GreetingsService (HU-37)', () => {
  function setup() {
    const tx: any = {
      greeting: {
        findUnique: jest.fn(), count: jest.fn().mockResolvedValue(1), update: jest.fn().mockImplementation(async ({ where, data }: any) => g(where.id, data)), delete: jest.fn(),
        create: jest.fn().mockImplementation(async ({ data }: any) => g('new', data)), aggregate: jest.fn().mockResolvedValue({ _max: { sortOrder: 8 } }),
      },
    };
    const prisma: any = {
      greeting: { findMany: jest.fn().mockResolvedValue([]) },
      notificationPreference: { update: jest.fn() },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const audit: any = { record: jest.fn() };
    return { service: new GreetingsService(prisma, audit), prisma, tx, audit };
  }

  it('crear: sortOrder siguiente al máximo y auditoría', async () => {
    const { service, tx, audit } = setup();
    const dto = await service.create('c1', { text: '¡Hola, reinas!', active: true });
    expect(tx.greeting.create.mock.calls[0][0].data).toEqual({ text: '¡Hola, reinas!', active: true, sortOrder: 9 });
    expect(dto.id).toBe('new');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'GREETING_CREATED' }), tx);
  });

  it('no se puede borrar el último saludo activo (400), pero sí uno inactivo o si hay otro activo', async () => {
    const { service, tx, audit } = setup();
    tx.greeting.findUnique.mockResolvedValue(g('a'));
    tx.greeting.count.mockResolvedValue(0);
    await expect(service.remove('c1', 'a')).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.greeting.delete).not.toHaveBeenCalled();
    tx.greeting.count.mockResolvedValue(2);
    expect(await service.remove('c1', 'a')).toEqual({ deleted: true });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'GREETING_DELETED', resourceId: 'a' }), tx);
    tx.greeting.findUnique.mockResolvedValue(g('b', { active: false }));
    tx.greeting.count.mockResolvedValue(0);
    expect(await service.remove('c1', 'b')).toEqual({ deleted: true });
  });

  it('tampoco se puede desactivar el último activo; borrar uno inexistente → 404', async () => {
    const { service, tx } = setup();
    tx.greeting.findUnique.mockResolvedValue(g('a'));
    tx.greeting.count.mockResolvedValue(0);
    await expect(service.update('c1', 'a', { active: false })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update('c1', 'a', { text: 'Nuevo texto' })).resolves.toMatchObject({ text: 'Nuevo texto' });
    tx.greeting.findUnique.mockResolvedValue(null);
    await expect(service.remove('c1', 'x')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('nextFor rota entre los activos y guarda la posición; con el mismo índice no escribe', async () => {
    const { service, prisma } = setup();
    prisma.greeting.findMany.mockResolvedValue([{ id: '1', text: 'A' }, { id: '2', text: 'B' }, { id: '3', text: 'C' }]);
    expect(await service.nextFor('u1', null)).toBe('A');
    expect(await service.nextFor('u1', 0)).toBe('B');
    expect(await service.nextFor('u1', 2)).toBe('A');
    expect(prisma.notificationPreference.update.mock.calls.map((c: any) => c[0].data.lastGreetingIndex)).toEqual([0, 1, 0]);
    expect(prisma.greeting.findMany.mock.calls[0][0].where).toEqual({ active: true });
    prisma.greeting.findMany.mockResolvedValue([]);
    expect(await service.nextFor('u1', 5)).toBe('');
  });
});

describe('TemplatesService (HU-37)', () => {
  function setup() {
    const tx: any = {
      notificationTemplate: { upsert: jest.fn().mockImplementation(async ({ create }: any) => ({ ...create, updatedAt: new Date('2026-12-09T10:00:00Z') })), deleteMany: jest.fn() },
    };
    const prisma: any = {
      notificationTemplate: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
      greeting: { findFirst: jest.fn().mockResolvedValue({ text: '¡Mis mujeres hermosas!' }) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const audit: any = { record: jest.fn() };
    return { service: new TemplatesService(prisma, audit), prisma, tx, audit };
  }

  it('sin fila usa los textos por defecto del código; con fila, los de la Coach', async () => {
    const { service, prisma } = setup();
    expect(await service.resolve('WORKOUT_REMINDER' as any)).toMatchObject({ title: 'Hoy toca entrenar ☀️', active: true });
    prisma.notificationTemplate.findUnique.mockResolvedValue({ title: 'Mío', body: 'Texto', active: false });
    expect(await service.resolve('WORKOUT_REMINDER' as any)).toEqual({ title: 'Mío', body: 'Texto', active: false });
    expect(await service.resolve('MEAL_REMINDER' as any)).toBeNull();
  });

  it('list devuelve todos los tipos externos con valores por defecto, variables y si están personalizados', async () => {
    const { service, prisma } = setup();
    prisma.notificationTemplate.findMany.mockResolvedValue([{ type: 'ANNOUNCEMENT', title: 'X', body: 'Y', active: false, updatedAt: new Date('2026-12-09T10:00:00Z') }]);
    const list = await service.list();
    expect(list).toHaveLength(13);
    const ann = list.find((t) => t.type === 'ANNOUNCEMENT')!;
    expect(ann).toMatchObject({ title: 'X', active: false, customized: true, defaultTitle: '{titulo}', variables: expect.arrayContaining(['{saludo}', '{titulo}', '{mensaje}']), updatedAt: '2026-12-09T10:00:00.000Z' });
    const wa = list.find((t) => t.type === 'WORKOUT_ASSIGNED')!;
    expect(wa).toMatchObject({ customized: false, active: true, label: 'Entrenamientos asignados', updatedAt: null });
  });

  it('update hace upsert con quién editó y deja auditoría; tipo sin plantilla → 404', async () => {
    const { service, tx, audit } = setup();
    const dto = await service.update('c1', 'WORKOUT_ASSIGNED' as any, { title: 'Hola', body: 'Cuerpo', active: true });
    expect(tx.notificationTemplate.upsert.mock.calls[0][0].create).toMatchObject({ type: 'WORKOUT_ASSIGNED', updatedById: 'c1' });
    expect(dto).toMatchObject({ title: 'Hola', customized: true });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'NOTIFICATION_TEMPLATE_UPDATED', resourceId: 'WORKOUT_ASSIGNED' }), tx);
    await expect(service.update('c1', 'MEAL_REMINDER' as any, { title: 'a', body: 'b', active: true })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reset borra la fila y devuelve los valores por defecto', async () => {
    const { service, tx, audit } = setup();
    const dto = await service.reset('c1', 'WORKOUT_ASSIGNED' as any);
    expect(tx.notificationTemplate.deleteMany).toHaveBeenCalledWith({ where: { type: 'WORKOUT_ASSIGNED' } });
    expect(dto).toMatchObject({ customized: false, title: dto.defaultTitle });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'NOTIFICATION_TEMPLATE_RESET' }), tx);
  });

  it('preview renderiza con datos de ejemplo y el primer saludo activo', async () => {
    const { service } = setup();
    const p = await service.preview('WORKOUT_ASSIGNED' as any);
    expect(p.body).toBe('¡Mis mujeres hermosas! Ana, tienes «Fuerza tren inferior» para el lunes, 8 de diciembre. ¡Vamos con toda, reina bella! 👑');
    expect((await service.preview('DAILY_CHALLENGE_REMINDER' as any)).body).toContain('Hoy es el día 5 de «Plancha abdominal 30 días»');
    await expect(service.preview('MEAL_REMINDER' as any)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('NotificationSettingsService / DeliveriesService (HU-37)', () => {
  it('get devuelve los valores por defecto si falta la fila; update hace upsert y audita', async () => {
    const tx: any = { notificationSetting: { upsert: jest.fn().mockImplementation(async ({ update }: any) => ({ id: 1, workoutReminderEnabled: true, dailyChallengeReminderEnabled: true, quietHoursStart: '21:00', quietHoursEnd: '07:00', ...update })) } };
    const prisma: any = { notificationSetting: { findUnique: jest.fn().mockResolvedValue(null) }, $transaction: jest.fn(async (fn: any) => fn(tx)) };
    const audit: any = { record: jest.fn() };
    const service = new NotificationSettingsService(prisma, audit);
    expect(await service.get()).toEqual({ workoutReminderEnabled: true, dailyChallengeReminderEnabled: true, quietHoursStart: '21:00', quietHoursEnd: '07:00' });
    expect(await service.update('c1', { quietHoursStart: '22:00' })).toMatchObject({ quietHoursStart: '22:00', quietHoursEnd: '07:00' });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'NOTIFICATION_SETTINGS_UPDATED', metadata: { quietHoursStart: '22:00' } }), tx);
  });

  it('bitácora: filtros, paginación y sin datos sensibles', async () => {
    const prisma: any = {
      notificationDelivery: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          { id: 'd1', createdAt: new Date('2026-12-09T10:00:00Z'), sentAt: null, nextAttemptAt: new Date('2026-12-09T10:05:00Z'), user: { id: 'u1', firstName: 'Ana', lastName: 'R' }, channel: 'PUSH', type: 'ANNOUNCEMENT', status: 'FAILED', attempts: 5, lastError: 'El servicio de push respondió 500' },
        ]),
      },
      $transaction: jest.fn(async (ops: any[]) => Promise.all(ops)),
    };
    const res = await new DeliveriesService(prisma).list({ page: 2, limit: 10, status: 'FAILED', channel: 'PUSH', type: 'ANNOUNCEMENT' } as any);
    expect(prisma.notificationDelivery.findMany.mock.calls[0][0]).toMatchObject({ where: { status: 'FAILED', channel: 'PUSH', type: 'ANNOUNCEMENT' }, skip: 10, take: 10 });
    expect(res.data[0]).toEqual({
      id: 'd1', createdAt: '2026-12-09T10:00:00.000Z', sentAt: null, nextAttemptAt: '2026-12-09T10:05:00.000Z',
      user: { id: 'u1', firstName: 'Ana', lastName: 'R' }, channel: 'PUSH', type: 'ANNOUNCEMENT', status: 'FAILED', attempts: 5, lastError: 'El servicio de push respondió 500',
    });
    expect(res.meta).toMatchObject({ page: 2, limit: 10, total: 1 });
  });
});
