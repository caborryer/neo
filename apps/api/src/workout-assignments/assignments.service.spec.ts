import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AssignmentsService } from './assignments.service';

const FUTURE = '2099-01-15';
const wRow = { id: 'w1', title: 'Full Body', description: null, durationMinutes: 55, difficulty: 'INTERMEDIATE', category: 'FULL_BODY', videoProvider: 'YOUTUBE', videoId: 'dQw4w9WgXcQ', videoVisibility: 'UNLISTED', equipment: [], tips: [], isPublished: true, publishAt: null, createdAt: new Date(), updatedAt: new Date() };
const aRow = (over: object = {}) => ({ id: 'a1', scheduledDate: new Date(`${FUTURE}T00:00:00Z`), scheduledTime: null, status: 'SCHEDULED', workout: wRow, user: { id: 'u1', firstName: 'Ana', lastName: 'Ruiz' }, sessions: [], ...over });

function setup() {
  const tx: any = {
    workoutAssignment: { create: jest.fn().mockImplementation(async ({ data }: any) => aRow({ id: `a-${data.userId}`, user: { id: data.userId, firstName: 'X', lastName: 'Y' } })), findUnique: jest.fn(), findFirst: jest.fn().mockResolvedValue(null), update: jest.fn().mockImplementation(async ({ data }: any) => aRow({ ...data })) },
  };
  const prisma: any = {
    workout: { findUnique: jest.fn().mockResolvedValue(wRow) },
    user: { findMany: jest.fn(), findUnique: jest.fn().mockResolvedValue({ timezone: 'America/Bogota' }) },
    userGroup: { findMany: jest.fn().mockResolvedValue([]) },
    workoutAssignment: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const audit: any = { record: jest.fn() };
  const notifications: any = { notify: jest.fn(), notifyCoachOf: jest.fn() };
  return { service: new AssignmentsService(prisma, audit, notifications), prisma, tx, audit, notifications };
}
const input = (over: object = {}) => ({ workoutId: 'w1', userIds: ['u1'], scheduledDate: FUTURE, ...over }) as any;
const u = (id: string, over: object = {}) => ({ id, firstName: `N${id}`, lastName: 'Ruiz', status: 'ACTIVE', timezone: 'America/Bogota', ...over });

describe('AssignmentsService.create (HU-10)', () => {
  it('asigna a varias usuarias y deja una auditoría', async () => {
    const { service, prisma, tx, audit } = setup();
    prisma.user.findMany.mockResolvedValue([u('u1'), u('u2')]);
    const res = await service.create('c1', input({ userIds: ['u1', 'u2', 'u2'] }));
    expect(res.created).toHaveLength(2);
    expect(tx.workoutAssignment.create).toHaveBeenCalledTimes(2);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('omitidas incluyen el nombre cuando la usuaria existe (y no cuando no existe)', async () => {
    const { service, prisma } = setup();
    prisma.user.findMany.mockResolvedValue([u('susp', { status: 'SUSPENDED', firstName: 'Sara', lastName: 'Gil' })]);
    const res = await service.create('c1', input({ userIds: ['susp', 'ghost'] }));
    expect(res.skipped).toEqual([
      { userId: 'susp', reason: 'La usuaria no tiene el acceso activo', name: 'Sara Gil' },
      { userId: 'ghost', reason: 'Usuaria no encontrada' },
    ]);
    expect(prisma.user.findMany.mock.calls[0][0].select).toMatchObject({ firstName: true, lastName: true });
  });

  it('no asigna clases en borrador', async () => {
    const { service, prisma } = setup();
    prisma.workout.findUnique.mockResolvedValue({ ...wRow, isPublished: false });
    await expect(service.create('c1', input())).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('publicación programada (HU-35)', () => {
    afterEach(() => jest.useRealTimers());

    it('bloquea mientras está programada, con la fecha en la zona de la Coach', async () => {
      const { service, prisma } = setup();
      jest.useFakeTimers({ now: new Date('2026-12-07T12:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] });
      prisma.workout.findUnique.mockResolvedValue({ ...wRow, isPublished: false, publishAt: new Date('2026-12-12T11:00:00Z') });
      await expect(service.create('c1', input())).rejects.toThrow('Esta clase se publicará el 12/12/2026 06:00; podrás asignarla desde entonces');
    });

    it('permite asignar cuando publishAt ya pasó', async () => {
      const { service, prisma } = setup();
      jest.useFakeTimers({ now: new Date('2026-12-12T11:00:01Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] });
      prisma.workout.findUnique.mockResolvedValue({ ...wRow, isPublished: false, publishAt: new Date('2026-12-12T11:00:00Z') });
      prisma.user.findMany.mockResolvedValue([u('u1')]);
      const res = await service.create('c1', input());
      expect(res.created).toHaveLength(1);
    });
  });

  it('clase inexistente → 404', async () => {
    const { service, prisma } = setup();
    prisma.workout.findUnique.mockResolvedValue(null);
    await expect(service.create('c1', input())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('omite con motivo: inexistentes, sin acceso activo, fecha pasada y duplicadas; crea el resto', async () => {
    const { service, prisma } = setup();
    prisma.user.findMany.mockResolvedValue([u('ok'), u('susp', { status: 'SUSPENDED' }), u('dup')]);
    prisma.workoutAssignment.findMany.mockResolvedValue([{ userId: 'dup' }]);
    const res = await service.create('c1', input({ userIds: ['ok', 'susp', 'dup', 'ghost'] }));
    expect(res.created.map((c) => c.user.id)).toEqual(['ok']);
    expect(Object.fromEntries(res.skipped.map((s) => [s.userId, s.reason]))).toEqual({
      susp: 'La usuaria no tiene el acceso activo',
      dup: 'Ya tiene esta clase en esa fecha',
      ghost: 'Usuaria no encontrada',
    });
  });

  it('fecha pasada (en la zona de la usuaria) se omite', async () => {
    const { service, prisma } = setup();
    prisma.user.findMany.mockResolvedValue([u('u1')]);
    const res = await service.create('c1', input({ scheduledDate: '2020-01-01' }));
    expect(res.created).toEqual([]);
    expect(res.skipped[0]!.reason).toMatch(/ya pasó/);
  });

  it('si ninguna es elegible no abre transacción', async () => {
    const { service, prisma } = setup();
    prisma.user.findMany.mockResolvedValue([]);
    await service.create('c1', input());
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('AssignmentsService.create por grupos (HU-34)', () => {
  const group = (id: string, members: string[]) => ({ id, members: members.map((userId) => ({ userId })) });

  it('une integrantes de los grupos con las usuarias sueltas sin repetir', async () => {
    const { service, prisma, tx } = setup();
    prisma.userGroup.findMany.mockResolvedValue([group('g1', ['u1', 'u2']), group('g2', ['u2', 'u3'])]);
    prisma.user.findMany.mockImplementation(async ({ where }: any) => where.id.in.map((id: string) => u(id)));
    const res = await service.create('c1', input({ userIds: ['u3', 'u4'], groupIds: ['g1', 'g2', 'g1'] }));
    expect(prisma.userGroup.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['g1', 'g2'] } });
    expect(prisma.user.findMany.mock.calls[0][0].where.id.in.sort()).toEqual(['u1', 'u2', 'u3', 'u4']);
    expect(res.created).toHaveLength(4);
    expect(tx.workoutAssignment.create).toHaveBeenCalledTimes(4);
  });

  it('solo grupos: asigna a sus integrantes aplicando las mismas reglas de elegibilidad', async () => {
    const { service, prisma } = setup();
    prisma.userGroup.findMany.mockResolvedValue([group('g1', ['ok', 'susp'])]);
    prisma.user.findMany.mockResolvedValue([u('ok'), u('susp', { status: 'SUSPENDED', firstName: 'Sara', lastName: 'Gil' })]);
    const res = await service.create('c1', input({ userIds: [], groupIds: ['g1'] }));
    expect(res.created.map((c) => c.user.id)).toEqual(['ok']);
    expect(res.skipped).toEqual([{ userId: 'susp', reason: 'La usuaria no tiene el acceso activo', name: 'Sara Gil' }]);
  });

  it('grupo inexistente → 404 sin crear nada', async () => {
    const { service, prisma } = setup();
    prisma.userGroup.findMany.mockResolvedValue([group('g1', ['u1'])]);
    await expect(service.create('c1', input({ groupIds: ['g1', 'fantasma'] }))).rejects.toThrow(new NotFoundException('Grupo no encontrado'));
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('grupos sin integrantes y sin usuarias sueltas → 400', async () => {
    const { service, prisma } = setup();
    prisma.userGroup.findMany.mockResolvedValue([group('g1', [])]);
    await expect(service.create('c1', input({ userIds: [], groupIds: ['g1'] }))).rejects.toThrow(
      new BadRequestException('Los grupos seleccionados no tienen integrantes'),
    );
  });

  it('grupo vacío pero con usuarias sueltas sí asigna a las sueltas', async () => {
    const { service, prisma } = setup();
    prisma.userGroup.findMany.mockResolvedValue([group('g1', [])]);
    prisma.user.findMany.mockResolvedValue([u('u1')]);
    const res = await service.create('c1', input({ userIds: ['u1'], groupIds: ['g1'] }));
    expect(res.created).toHaveLength(1);
  });

  it('más de 100 usuarias en la unión → 400', async () => {
    const { service, prisma } = setup();
    const many = Array.from({ length: 101 }, (_, i) => `m${i}`);
    prisma.userGroup.findMany.mockResolvedValue([group('g1', many.slice(0, 60)), group('g2', many.slice(40))]);
    await expect(service.create('c1', input({ userIds: [], groupIds: ['g1', 'g2'] }))).rejects.toThrow(
      new BadRequestException('Máximo 100 usuarias por asignación'),
    );
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it('la auditoría incluye groupIds solo cuando se asignó por grupo', async () => {
    const { service, prisma, audit } = setup();
    prisma.userGroup.findMany.mockResolvedValue([group('g1', ['u1'])]);
    prisma.user.findMany.mockResolvedValue([u('u1')]);
    await service.create('c1', input({ userIds: [], groupIds: ['g1'] }));
    expect(audit.record.mock.calls[0][0].metadata).toEqual({ userIds: ['u1'], scheduledDate: FUTURE, groupIds: ['g1'] });

    audit.record.mockClear();
    await service.create('c1', input({ userIds: ['u1'] }));
    expect(audit.record.mock.calls[0][0].metadata).toEqual({ userIds: ['u1'], scheduledDate: FUTURE });
    expect(prisma.userGroup.findMany).toHaveBeenCalledTimes(1);
  });
});

describe('AssignmentsService.update (reprogramar/cancelar)', () => {
  const current = (over: object = {}) => ({ id: 'a1', userId: 'u1', workoutId: 'w1', status: 'SCHEDULED', user: { timezone: 'America/Bogota' }, ...over });

  it('cancela una asignación programada', async () => {
    const { service, tx, audit } = setup();
    tx.workoutAssignment.findUnique.mockResolvedValue(current());
    await service.update('c1', 'a1', { status: 'CANCELLED' } as any);
    expect(tx.workoutAssignment.update.mock.calls[0][0].data).toEqual({ status: 'CANCELLED' });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'WORKOUT_ASSIGNMENT_CANCELLED' }), tx);
  });

  it.each(['COMPLETED', 'PARTIAL', 'SKIPPED', 'CANCELLED'])('una asignación %s no se puede modificar → 409', async (status) => {
    const { service, tx } = setup();
    tx.workoutAssignment.findUnique.mockResolvedValue(current({ status }));
    await expect(service.update('c1', 'a1', { scheduledDate: FUTURE } as any)).rejects.toBeInstanceOf(ConflictException);
  });

  it('reprograma fecha y hora; permite quitar la hora con null', async () => {
    const { service, tx } = setup();
    tx.workoutAssignment.findUnique.mockResolvedValue(current());
    await service.update('c1', 'a1', { scheduledDate: FUTURE, scheduledTime: null } as any);
    const data = tx.workoutAssignment.update.mock.calls[0][0].data;
    expect(data.scheduledTime).toBeNull();
    expect(data.scheduledDate).toEqual(new Date(`${FUTURE}T00:00:00.000Z`));
  });

  it('rechaza fecha pasada y choque con otra asignación igual', async () => {
    const { service, tx } = setup();
    tx.workoutAssignment.findUnique.mockResolvedValue(current());
    await expect(service.update('c1', 'a1', { scheduledDate: '2020-01-01' } as any)).rejects.toBeInstanceOf(BadRequestException);
    tx.workoutAssignment.findFirst.mockResolvedValue({ id: 'otra' });
    await expect(service.update('c1', 'a1', { scheduledDate: FUTURE } as any)).rejects.toBeInstanceOf(ConflictException);
  });

  it('asignación inexistente → 404', async () => {
    const { service, tx } = setup();
    tx.workoutAssignment.findUnique.mockResolvedValue(null);
    await expect(service.update('c1', 'x', { status: 'CANCELLED' } as any)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AssignmentsService.list / get (RNF-19)', () => {
  const range = { from: '2099-01-01', to: '2099-01-31' } as any;
  const coach: any = { id: 'c1', role: 'COACH' };
  const member: any = { id: 'u1', role: 'USER' };

  it('la usuaria solo consulta lo suyo aunque envíe otro userId, y sin canceladas', async () => {
    const { service, prisma } = setup();
    prisma.workoutAssignment.findMany.mockResolvedValue([]);
    await service.list(member, { ...range, userId: 'otra' });
    const where = prisma.workoutAssignment.findMany.mock.calls[0][0].where;
    expect(where.userId).toBe('u1');
    expect(where.status).toEqual({ not: 'CANCELLED' });
  });

  it('la usuaria no puede pedir las canceladas filtrando por estado', async () => {
    const { service, prisma } = setup();
    await service.list(member, { ...range, status: 'CANCELLED' });
    expect(prisma.workoutAssignment.findMany.mock.calls[0][0].where.status).toEqual({ not: 'CANCELLED' });
  });

  it('la Coach filtra por usuaria y ve canceladas', async () => {
    const { service, prisma } = setup();
    await service.list(coach, { ...range, userId: 'u7', status: 'CANCELLED' });
    expect(prisma.workoutAssignment.findMany.mock.calls[0][0].where).toMatchObject({ userId: 'u7', status: 'CANCELLED' });
  });

  it('detalle ajeno o cancelado para la usuaria → 404', async () => {
    const { service, prisma } = setup();
    prisma.workoutAssignment.findFirst.mockResolvedValue(null);
    await expect(service.get(member, 'a1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.workoutAssignment.findFirst.mock.calls[0][0].where).toMatchObject({ id: 'a1', userId: 'u1', status: { not: 'CANCELLED' } });
  });

  it('el detalle incluye el video y las fechas como YYYY-MM-DD', async () => {
    const { service, prisma } = setup();
    prisma.workoutAssignment.findFirst.mockResolvedValue(aRow());
    const dto = await service.get(coach, 'a1');
    expect(dto.scheduledDate).toBe(FUTURE);
    expect(dto.workout.videoId).toBe('dQw4w9WgXcQ');
  });
});

describe('AssignmentsService · notificaciones (HU-25)', () => {
  it('asignar avisa a cada usuaria elegible (no a las omitidas), en la misma transacción', async () => {
    const { service, prisma, tx, notifications } = setup();
    prisma.user.findMany.mockResolvedValue([u('u1'), u('u2', { status: 'SUSPENDED' })]);
    await service.create('c1', input({ userIds: ['u1', 'u2'] }));
    const [entries, db] = notifications.notify.mock.calls[0];
    expect(db).toBe(tx);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ userId: 'u1', type: 'WORKOUT_ASSIGNED', data: { assignmentId: 'a-u1' } });
  });

  it('si no hay usuarias elegibles no notifica', async () => {
    const { service, prisma, notifications } = setup();
    prisma.user.findMany.mockResolvedValue([u('u1', { status: 'SUSPENDED' })]);
    await service.create('c1', input());
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('reprogramar avisa a la usuaria; cancelar no', async () => {
    const { service, tx, notifications } = setup();
    tx.workoutAssignment.findUnique.mockResolvedValue({ id: 'a1', userId: 'u1', workoutId: 'w1', status: 'SCHEDULED', user: { timezone: 'America/Bogota' } });
    await service.update('c1', 'a1', { scheduledDate: FUTURE } as any);
    expect(notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', type: 'WORKOUT_RESCHEDULED', data: { assignmentId: 'a1' } }), tx);
    notifications.notify.mockClear();
    await service.update('c1', 'a1', { status: 'CANCELLED' } as any);
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});
