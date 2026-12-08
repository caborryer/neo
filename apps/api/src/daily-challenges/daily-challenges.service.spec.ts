import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { currentDayOf, percentOf } from './daily-challenges.mapper';
import { DailyChallengesService } from './daily-challenges.service';
import { DAILY_CHALLENGE_TEMPLATES, PLANK_30_TEMPLATE } from './templates';

const d = (v: string) => new Date(`${v}T00:00:00Z`);
const challenge = (over: object = {}) => ({
  id: 'ch1', name: 'Plancha 30', description: null, coverAssetId: null, published: true, createdById: 'c1', createdAt: new Date(), updatedAt: new Date(), ...over,
});
const enrollment = (over: object = {}) => ({
  id: 'e1', challengeId: 'ch1', userId: 'u1', startedOn: d('2026-12-01'), status: 'IN_PROGRESS', completedAt: null, abandonedAt: null, createdAt: new Date(),
  challenge: { name: 'Plancha 30', _count: { days: 3 } }, ...over,
});
const dayInput = (n: number, over: object = {}) => ({ dayNumber: n, name: `Día ${n}`, description: 'd', instructions: 'i', durationSeconds: 30, durationNote: null, imageAssetId: null, ...over });
const makeDays = (n: number) => Array.from({ length: n }, (_, i) => dayInput(i + 1));

const coach: any = { id: 'c1', role: 'COACH', timezone: 'America/Bogota' };
const user: any = { id: 'u1', role: 'USER', timezone: 'America/Bogota' };
// 2026-12-01 12:00 en Bogotá (UTC-5): día 1 del reto iniciado el 2026-12-01.
const DAY1 = new Date('2026-12-01T17:00:00Z');
const DAY2 = new Date('2026-12-02T17:00:00Z');
const DAY3 = new Date('2026-12-03T17:00:00Z');

function setup(opts: { completions?: number; status?: string; days?: number } = {}) {
  const state = { status: opts.status ?? 'IN_PROGRESS', completions: new Set<number>(Array.from({ length: opts.completions ?? 0 }, (_, i) => i + 1)) };
  const tx: any = {
    $queryRaw: jest.fn().mockImplementation(async () => [{ status: state.status }]),
    mediaAsset: { count: jest.fn().mockResolvedValue(0) },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 'u1' }, { id: 'u2' }]) },
    dailyChallenge: {
      create: jest.fn().mockImplementation(async ({ data }: any) => challenge({ id: 'new', ...data })),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn().mockImplementation(async ({ data }: any) => challenge(data)),
      delete: jest.fn(),
    },
    dailyChallengeDay: { createMany: jest.fn(), deleteMany: jest.fn() },
    dailyChallengeEnrollment: {
      findFirst: jest.fn().mockImplementation(async ({ where }: any) => (where.status === state.status ? enrollment({ status: state.status, challenge: { name: 'Plancha 30', _count: { days: opts.days ?? 3 } } }) : null)),
      create: jest.fn().mockImplementation(async ({ data }: any) => enrollment(data)),
      updateMany: jest.fn().mockImplementation(async ({ where, data }: any) => {
        if (where.status && where.status !== state.status) return { count: 0 };
        state.status = data.status;
        return { count: 1 };
      }),
      findUniqueOrThrow: jest.fn().mockImplementation(async () => enrollment({ status: state.status, completions: [...state.completions].map((dayNumber) => ({ dayNumber })) })),
    },
    dailyChallengeCompletion: {
      createMany: jest.fn().mockImplementation(async ({ data }: any) => { for (const r of data) state.completions.add(r.dayNumber); }),
      count: jest.fn().mockImplementation(async () => state.completions.size),
      deleteMany: jest.fn().mockImplementation(async ({ where }: any) => { state.completions.delete(where.dayNumber); }),
      findUnique: jest.fn().mockImplementation(async ({ where }: any) => (state.completions.has(where.enrollmentId_dayNumber.dayNumber) ? { dayNumber: where.enrollmentId_dayNumber.dayNumber } : null)),
    },
  };
  const prisma: any = {
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    dailyChallenge: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn(), findFirst: jest.fn() },
    dailyChallengeEnrollment: { groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
  };
  const audit: any = { record: jest.fn() };
  const notifications: any = { notify: jest.fn() };
  return { service: new DailyChallengesService(prisma, audit, notifications), prisma, tx, audit, notifications, state };
}

const detailRow = (over: object = {}) => ({ ...challenge(), days: makeDays(3).map((x) => ({ ...x, id: `d${x.dayNumber}` })), enrollments: [], ...over });

describe('currentDayOf (día actual del programa)', () => {
  it('el día de inicio es el día 1 y cada día calendario habilita uno más', () => {
    expect(currentDayOf(d('2026-12-01'), 30, 'America/Bogota', DAY1)).toBe(1);
    expect(currentDayOf(d('2026-12-01'), 30, 'America/Bogota', DAY2)).toBe(2);
    expect(currentDayOf(d('2026-12-01'), 30, 'America/Bogota', DAY3)).toBe(3);
  });
  it('nunca pasa de N', () => {
    expect(currentDayOf(d('2026-12-01'), 30, 'America/Bogota', new Date('2027-03-01T12:00:00Z'))).toBe(30);
  });
  it('usa la fecha local de la usuaria: en Bogotá el día cambia a las 05:00 UTC, no a las 00:00 UTC', () => {
    // 23:30 del 1 de diciembre en Bogotá (04:30 UTC del 2): sigue siendo el día 1.
    expect(currentDayOf(d('2026-12-01'), 30, 'America/Bogota', new Date('2026-12-02T04:30:00Z'))).toBe(1);
    // 00:00 del 2 de diciembre en Bogotá (05:00 UTC): ya es el día 2.
    expect(currentDayOf(d('2026-12-01'), 30, 'America/Bogota', new Date('2026-12-02T05:00:00Z'))).toBe(2);
    // En Madrid (UTC+1) ese mismo instante UTC de las 04:30 ya es el 2 de diciembre.
    expect(currentDayOf(d('2026-12-01'), 30, 'Europe/Madrid', new Date('2026-12-02T04:30:00Z'))).toBe(2);
  });
  it('un inicio en el futuro (cambio de zona) no baja del día 1', () => {
    expect(currentDayOf(d('2026-12-10'), 30, 'America/Bogota', DAY1)).toBe(1);
  });
  it('porcentaje redondeado', () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(2, 3)).toBe(67);
    expect(percentOf(30, 30)).toBe(100);
    expect(percentOf(0, 0)).toBe(0);
  });
});

describe('plantilla «Plancha abdominal 30 días»', () => {
  it('tiene 30 días consecutivos con textos y duraciones válidas', () => {
    expect(DAILY_CHALLENGE_TEMPLATES).toContain(PLANK_30_TEMPLATE);
    expect(PLANK_30_TEMPLATE.name).toBe('Plancha abdominal 30 días');
    expect(PLANK_30_TEMPLATE.days.map((x) => x.dayNumber)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    for (const day of PLANK_30_TEMPLATE.days) {
      expect(day.name.length).toBeGreaterThan(0);
      expect(day.description.length).toBeGreaterThan(10);
      expect(day.instructions.split('\n').length).toBeGreaterThanOrEqual(2);
      expect(day.instructions.split('\n').length).toBeLessThanOrEqual(4);
      expect(day.durationSeconds).toBeGreaterThanOrEqual(5);
    }
    expect(PLANK_30_TEMPLATE.days[0]).toMatchObject({ name: 'Plancha tradicional', durationSeconds: 15 });
    expect(PLANK_30_TEMPLATE.days[27]).toMatchObject({ name: 'Plancha lateral derecha e izquierda', durationSeconds: 30, durationNote: 'cada lado' });
    expect(PLANK_30_TEMPLATE.days[29]).toMatchObject({ name: 'Reto final: plancha tradicional', durationSeconds: 60 });
  });
});

describe('DailyChallengesService · Coach', () => {
  it('crea el reto sin publicar, con sus días, y no avisa a nadie', async () => {
    const { service, tx, audit, notifications } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue(detailRow({ id: 'new' }));
    await service.create(coach, { name: 'Plancha 30', description: null, coverAssetId: null, published: false, days: makeDays(3) } as any);
    expect(tx.dailyChallenge.create.mock.calls[0][0].data).toMatchObject({ published: false, createdById: 'c1' });
    expect(tx.dailyChallengeDay.createMany.mock.calls[0][0].data).toHaveLength(3);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_CREATED' }), tx);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('crearlo publicado avisa a las usuarias activas con dailyChallengeId', async () => {
    const { service, tx, notifications } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue(detailRow({ id: 'new' }));
    await service.create(coach, { name: 'Plancha 30', published: true, days: makeDays(3) } as any);
    expect(tx.user.findMany.mock.calls[0][0].where).toEqual({ role: 'USER', status: 'ACTIVE' });
    const sent = notifications.notify.mock.calls.at(-1)[0];
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ userId: 'u1', type: 'CHALLENGE_PUBLISHED', data: { dailyChallengeId: 'new' } });
  });

  it('las imágenes deben ser de la Coach: portada y días (400 si alguna no lo es)', async () => {
    const { service, tx } = setup();
    tx.mediaAsset.count.mockResolvedValue(1); // se piden 2 ids distintos, solo 1 es suya
    const input = { name: 'Plancha 30', published: false, coverAssetId: 'img1', days: [dayInput(1, { imageAssetId: 'img2' }), dayInput(2, { imageAssetId: 'img1' })] };
    await expect(service.create(coach, input as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.mediaAsset.count.mock.calls[0][0].where).toEqual({ id: { in: ['img1', 'img2'] }, ownerId: 'c1' });
    expect(tx.dailyChallenge.create).not.toHaveBeenCalled();
  });

  it('un PATCH parcial no cambia published ni toca los días', async () => {
    const { service, tx, audit } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue({ ...detailRow(), _count: { days: 3, enrollments: 0 } });
    await service.update(coach, 'ch1', { name: 'Otro' } as any);
    expect(tx.dailyChallenge.update.mock.calls[0][0].data).toEqual({ name: 'Otro' });
    expect(tx.dailyChallengeDay.deleteMany).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_UPDATED' }), tx);
  });

  it('publicar audita y avisa una sola vez; guardar de nuevo ya publicado no avisa', async () => {
    const { service, tx, audit, notifications } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue({ ...detailRow({ published: false }), _count: { days: 3, enrollments: 0 } });
    await service.update(coach, 'ch1', { published: true } as any);
    expect(audit.record).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_PUBLISHED' }), tx);
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    tx.dailyChallenge.findUnique.mockResolvedValue({ ...detailRow({ published: true }), _count: { days: 3, enrollments: 0 } });
    await service.update(coach, 'ch1', { published: true } as any);
    expect(audit.record).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_UPDATED' }), tx);
    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });

  it('despublicar audita DAILY_CHALLENGE_UNPUBLISHED sin avisar', async () => {
    const { service, tx, audit, notifications } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue({ ...detailRow({ published: true }), _count: { days: 3, enrollments: 2 } });
    await service.update(coach, 'ch1', { published: false } as any);
    expect(audit.record).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_UNPUBLISHED' }), tx);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('reemplaza todos los días al editar', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue({ ...detailRow(), _count: { days: 3, enrollments: 0 } });
    await service.update(coach, 'ch1', { days: makeDays(5) } as any);
    expect(tx.dailyChallengeDay.deleteMany).toHaveBeenCalledWith({ where: { challengeId: 'ch1' } });
    expect(tx.dailyChallengeDay.createMany.mock.calls[0][0].data).toHaveLength(5);
  });

  it('con participaciones no se puede cambiar la cantidad de días (400), pero sí textos y duraciones', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue({ ...detailRow(), _count: { days: 3, enrollments: 1 } });
    await expect(service.update(coach, 'ch1', { days: makeDays(4) } as any)).rejects.toThrow('Ya hay usuarias en este reto: no puedes cambiar la cantidad de días');
    await expect(service.update(coach, 'ch1', { days: makeDays(2) } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.dailyChallengeDay.deleteMany).not.toHaveBeenCalled();
    await expect(service.update(coach, 'ch1', { days: makeDays(3).map((x) => ({ ...x, name: 'Nuevo', durationSeconds: 45 })) } as any)).resolves.toBeDefined();
    expect(tx.dailyChallengeDay.createMany.mock.calls[0][0].data[0]).toMatchObject({ name: 'Nuevo', durationSeconds: 45 });
  });

  it('editar uno inexistente da 404', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue(null);
    await expect(service.update(coach, 'nope', { name: 'x' } as any)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('no se borra un reto con participaciones (409); sin participaciones sí, con auditoría', async () => {
    const { service, tx, audit } = setup();
    tx.dailyChallenge.findUnique.mockResolvedValue({ id: 'ch1', name: 'Plancha 30', _count: { enrollments: 1 } });
    await expect(service.remove(coach, 'ch1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.dailyChallenge.delete).not.toHaveBeenCalled();
    tx.dailyChallenge.findUnique.mockResolvedValue({ id: 'ch1', name: 'Plancha 30', _count: { enrollments: 0 } });
    await service.remove(coach, 'ch1');
    expect(tx.dailyChallenge.delete).toHaveBeenCalledWith({ where: { id: 'ch1' } });
    expect(audit.record).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_DELETED' }), tx);
  });

  it('el listado trae días y conteos de participaciones (en curso / completaron)', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.count.mockResolvedValue(1);
    prisma.dailyChallenge.findMany.mockResolvedValue([{ ...challenge(), _count: { days: 30 } }]);
    prisma.dailyChallengeEnrollment.groupBy.mockResolvedValue([
      { challengeId: 'ch1', status: 'IN_PROGRESS', _count: { _all: 2 } },
      { challengeId: 'ch1', status: 'COMPLETED', _count: { _all: 1 } },
      { challengeId: 'ch1', status: 'ABANDONED', _count: { _all: 4 } },
    ]);
    const res = await service.listForCoach({ page: 1, limit: 20, search: 'plan', published: 'true' } as any);
    expect(prisma.dailyChallenge.count.mock.calls[0][0].where).toEqual({ published: true, name: { contains: 'plan', mode: 'insensitive' } });
    expect(res.data[0]).toMatchObject({ dayCount: 30, activeCount: 2, completedCount: 1, enrollmentCount: 7, published: true });
    expect(res.meta).toMatchObject({ total: 1, totalPages: 1 });
  });

  it('el detalle de la Coach muestra a las participantes con su progreso y día actual', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.findUnique.mockResolvedValue(
      detailRow({
        enrollments: [
          { id: 'e1', status: 'IN_PROGRESS', startedOn: d('2026-12-01'), completedAt: null, abandonedAt: null, user: { id: 'u1', firstName: 'Ana', lastName: 'Ruiz', timezone: 'America/Bogota' }, _count: { completions: 1 } },
          { id: 'e2', status: 'COMPLETED', startedOn: d('2026-11-01'), completedAt: new Date('2026-11-05T12:00:00Z'), abandonedAt: null, user: { id: 'u2', firstName: 'Eva', lastName: 'Paz', timezone: 'America/Bogota' }, _count: { completions: 3 } },
        ],
      }),
    );
    const res = await service.getForCoach(coach, 'ch1');
    expect(res.dayCount).toBe(3);
    expect(res.activeCount).toBe(1);
    expect(res.completedCount).toBe(1);
    expect(res.participants).toHaveLength(2);
    expect(res.participants[1]).toMatchObject({ user: { firstName: 'Eva' }, status: 'COMPLETED', completedDays: 3, currentDay: 3, startedOn: '2026-11-01' });
  });

  it('las plantillas se sirven desde el código', () => {
    expect(setup().service.templates()[0]?.days).toHaveLength(30);
  });
});

describe('DailyChallengesService · Usuaria: ver y empezar', () => {
  it('un reto sin publicar y sin participación en curso o terminada es 404', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.findFirst.mockResolvedValue(null);
    await expect(service.getForUser(user, 'ch1')).rejects.toBeInstanceOf(NotFoundException);
    const where = prisma.dailyChallenge.findFirst.mock.calls[0][0].where;
    expect(where.OR).toEqual([{ published: true }, { enrollments: { some: { userId: 'u1', status: { in: ['IN_PROGRESS', 'COMPLETED'] } } } }]);
  });

  it('el detalle trae los N días y la participación en curso con su día actual y porcentaje', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.findFirst.mockResolvedValue(
      detailRow({ enrollments: [{ id: 'e1', status: 'IN_PROGRESS', startedOn: d('2026-12-01'), completedAt: null, completions: [{ dayNumber: 1 }] }] }),
    );
    const res = await service.getForUser(user, 'ch1', DAY2);
    expect(res.days).toHaveLength(3);
    expect(res.dayCount).toBe(3);
    expect(res.my).toMatchObject({ status: 'IN_PROGRESS', currentDay: 2, completedDays: 1, percent: 33, completedDayNumbers: [1], startedOn: '2026-12-01' });
  });

  it('sin participación el detalle trae my = null', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.findFirst.mockResolvedValue(detailRow());
    expect((await service.getForUser(user, 'ch1')).my).toBeNull();
  });

  it('con una participación terminada y ninguna en curso, el detalle muestra la terminada', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.findFirst.mockResolvedValue(
      detailRow({ enrollments: [{ id: 'e1', status: 'COMPLETED', startedOn: d('2026-11-01'), completedAt: new Date('2026-11-03T15:00:00Z'), completions: [{ dayNumber: 1 }, { dayNumber: 2 }, { dayNumber: 3 }] }] }),
    );
    const res = await service.getForUser(user, 'ch1', DAY3);
    expect(res.my).toMatchObject({ status: 'COMPLETED', percent: 100, currentDay: 3, completedAt: '2026-11-03T15:00:00.000Z' });
  });

  it('unirse: crea una participación nueva con startedOn = fecha local de la usuaria', async () => {
    const { service, tx, audit } = setup();
    tx.dailyChallenge.findFirst.mockImplementation(async ({ where }: any) => (where.published ? { id: 'ch1' } : detailRow()));
    tx.dailyChallengeEnrollment.findFirst.mockResolvedValue(null);
    // 02:00 UTC del 2 de diciembre = 21:00 del 1 de diciembre en Bogotá.
    await service.join(user, 'ch1', new Date('2026-12-02T02:00:00Z'));
    expect(tx.dailyChallengeEnrollment.create.mock.calls[0][0].data).toEqual({ challengeId: 'ch1', userId: 'u1', startedOn: d('2026-12-01') });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_JOINED' }), tx);
  });

  it('unirse a un reto sin publicar da 404, aunque ya lo haya hecho antes', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findFirst.mockResolvedValue(null);
    await expect(service.join(user, 'ch1')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.dailyChallenge.findFirst.mock.calls[0][0].where).toEqual({ id: 'ch1', published: true });
    expect(tx.dailyChallengeEnrollment.create).not.toHaveBeenCalled();
  });

  it('unirse dos veces: 409 «Ya estás haciendo este reto»', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findFirst.mockResolvedValue({ id: 'ch1' });
    tx.dailyChallengeEnrollment.findFirst.mockResolvedValue({ id: 'e1' });
    await expect(service.join(user, 'ch1')).rejects.toThrow('Ya estás haciendo este reto');
    expect(tx.dailyChallengeEnrollment.create).not.toHaveBeenCalled();
  });

  it('dos solicitudes simultáneas: el índice único parcial (P2002) también da 409', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findFirst.mockResolvedValue({ id: 'ch1' });
    tx.dailyChallengeEnrollment.findFirst.mockResolvedValue(null);
    tx.dailyChallengeEnrollment.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }));
    await expect(service.join(user, 'ch1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('volver a empezar tras completar o abandonar crea una participación NUEVA (el historial se conserva)', async () => {
    const { service, tx } = setup();
    tx.dailyChallenge.findFirst.mockImplementation(async ({ where }: any) => (where.published ? { id: 'ch1' } : detailRow()));
    // Solo existen participaciones COMPLETED/ABANDONED: ninguna IN_PROGRESS.
    tx.dailyChallengeEnrollment.findFirst.mockImplementation(async ({ where }: any) => (where.status === 'IN_PROGRESS' ? null : { id: 'old', status: 'COMPLETED' }));
    await service.join(user, 'ch1', DAY2);
    expect(tx.dailyChallengeEnrollment.create).toHaveBeenCalledTimes(1);
    expect(tx.dailyChallengeEnrollment.updateMany).not.toHaveBeenCalled();
  });

  it('abandonar pasa IN_PROGRESS a ABANDONED con fecha y audita; sin participación en curso da 404', async () => {
    const { service, tx, audit } = setup();
    const res = await service.abandon(user, 'ch1', DAY2);
    expect(tx.dailyChallengeEnrollment.updateMany.mock.calls[0][0]).toEqual({ where: { id: 'e1', status: 'IN_PROGRESS' }, data: { status: 'ABANDONED', abandonedAt: DAY2 } });
    expect(res).toEqual({ id: 'e1', status: 'ABANDONED' });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_ABANDONED' }), tx);
    tx.dailyChallengeEnrollment.findFirst.mockResolvedValue(null);
    await expect(service.abandon(user, 'ch1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el listado muestra el resumen de la participación en curso', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallenge.count.mockResolvedValue(1);
    prisma.dailyChallenge.findMany.mockResolvedValue([
      { ...challenge(), _count: { days: 30 }, enrollments: [{ id: 'e1', status: 'IN_PROGRESS', startedOn: d('2026-12-01'), completedAt: null, _count: { completions: 3 } }] },
      { ...challenge({ id: 'ch2' }), _count: { days: 10 }, enrollments: [] },
    ]);
    const res = await service.listForUser(user, { page: 1, limit: 20 } as any, DAY3);
    expect(res.data[0]).toMatchObject({ dayCount: 30, my: { status: 'IN_PROGRESS', currentDay: 3, completedDays: 3, percent: 10 } });
    expect(res.data[1]?.my).toBeNull();
    expect(prisma.dailyChallenge.count.mock.calls[0][0].where.OR).toEqual([{ published: true }, { enrollments: { some: { userId: 'u1', status: 'IN_PROGRESS' } } }]);
  });

  it('el historial lista solo las completadas de la usuaria, de la más reciente a la más antigua', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallengeEnrollment.findMany.mockResolvedValue([
      { id: 'e1', challengeId: 'ch1', startedOn: d('2026-11-01'), completedAt: new Date('2026-11-30T12:00:00Z'), createdAt: new Date(), challenge: { name: 'Plancha 30', _count: { days: 30 } } },
    ]);
    const res = await service.history(user);
    const arg = prisma.dailyChallengeEnrollment.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ userId: 'u1', status: 'COMPLETED' });
    expect(arg.orderBy[0]).toEqual({ completedAt: 'desc' });
    expect(res.data[0]).toEqual({ enrollmentId: 'e1', challengeId: 'ch1', name: 'Plancha 30', startedOn: '2026-11-01', completedAt: '2026-11-30T12:00:00.000Z', dayCount: 30 });
  });
});

describe('DailyChallengesService · marcar días', () => {
  it('marca el día actual y devuelve progreso (idempotente: repetir no duplica)', async () => {
    const { service, tx, state } = setup();
    const first = await service.markDay(user, 'ch1', 1, DAY1);
    expect(first).toMatchObject({ completedDayNumbers: [1], completedDays: 1, percent: 33, currentDay: 1 });
    await service.markDay(user, 'ch1', 1, DAY1);
    expect(state.completions.size).toBe(1);
    expect(tx.dailyChallengeCompletion.createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true });
    expect(tx.$queryRaw).toHaveBeenCalled(); // la fila de la participación se bloquea
  });

  it('un día futuro es 400 «Este día aún no está disponible» y no guarda nada', async () => {
    const { service, tx } = setup();
    await expect(service.markDay(user, 'ch1', 2, DAY1)).rejects.toThrow('Este día aún no está disponible');
    await expect(service.markDay(user, 'ch1', 3, DAY2)).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.dailyChallengeCompletion.createMany).not.toHaveBeenCalled();
  });

  it('límite de zona horaria: a las 23:30 del día 1 en Bogotá el día 2 sigue bloqueado; a las 00:00 se abre', async () => {
    const { service } = setup();
    await expect(service.markDay(user, 'ch1', 2, new Date('2026-12-02T04:30:00Z'))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.markDay(user, 'ch1', 2, new Date('2026-12-02T05:00:00Z'))).resolves.toMatchObject({ completedDayNumbers: [2] });
  });

  it('se puede ponerse al día con días anteriores', async () => {
    const { service } = setup();
    const res = await service.markDay(user, 'ch1', 1, DAY3);
    expect(res.completedDayNumbers).toEqual([1]);
    expect(res.currentDay).toBe(3);
  });

  it('un día fuera de 1..N es 404', async () => {
    const { service } = setup();
    await expect(service.markDay(user, 'ch1', 0, DAY3)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.markDay(user, 'ch1', 4, DAY3)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sin participación propia es 404 (otra usuaria no puede marcar en tu nombre)', async () => {
    const { service, tx } = setup();
    tx.dailyChallengeEnrollment.findFirst.mockResolvedValue(null);
    await expect(service.markDay(user, 'ch1', 1, DAY1)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.dailyChallengeEnrollment.findFirst.mock.calls[0][0].where).toMatchObject({ userId: 'u1', challengeId: 'ch1' });
  });

  it('desmarcar quita el día; es idempotente y respeta el día actual', async () => {
    const { service, tx, state } = setup({ completions: 2 });
    const res = await service.unmarkDay(user, 'ch1', 2, DAY3);
    expect(res.completedDayNumbers).toEqual([1]);
    expect(state.completions.has(2)).toBe(false);
    await expect(service.unmarkDay(user, 'ch1', 2, DAY3)).resolves.toBeDefined();
    await expect(service.unmarkDay(user, 'ch1', 3, DAY2)).rejects.toThrow('Este día aún no está disponible');
    expect(tx.dailyChallengeCompletion.deleteMany).toHaveBeenCalledTimes(2);
  });

  it('no se desmarca en un reto ya completado (409)', async () => {
    const { service } = setup({ completions: 3, status: 'COMPLETED' });
    await expect(service.unmarkDay(user, 'ch1', 1, DAY3)).rejects.toThrow('El reto ya está completado');
  });

  it('al llegar a N días: pasa a COMPLETED, notifica UNA vez y audita', async () => {
    const { service, tx, notifications, audit, state } = setup({ completions: 2 });
    const res = await service.markDay(user, 'ch1', 3, DAY3);
    expect(state.status).toBe('COMPLETED');
    expect(tx.dailyChallengeEnrollment.updateMany.mock.calls[0][0]).toEqual({ where: { id: 'e1', status: 'IN_PROGRESS' }, data: { status: 'COMPLETED', completedAt: DAY3 } });
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify.mock.calls[0][0]).toEqual({
      userId: 'u1',
      type: 'CHALLENGE_COMPLETED',
      title: '¡Completaste el reto!',
      message: 'Terminaste "Plancha 30". ¡Felicitaciones!',
      data: { dailyChallengeId: 'ch1', enrollmentId: 'e1' },
    });
    expect(notifications.notify.mock.calls[0][1]).toBe(tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'DAILY_CHALLENGE_COMPLETED' }), tx);
    expect(res).toMatchObject({ status: 'COMPLETED', percent: 100 });
  });

  it('no completa antes de tiempo: con menos de N marcas el estado no cambia', async () => {
    const { service, notifications, state } = setup({ completions: 0 });
    await service.markDay(user, 'ch1', 1, DAY3);
    expect(state.status).toBe('IN_PROGRESS');
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('repetir la marca del último día tras completar no notifica de nuevo (idempotente)', async () => {
    const { service, notifications } = setup({ completions: 2 });
    await service.markDay(user, 'ch1', 3, DAY3);
    await expect(service.markDay(user, 'ch1', 3, DAY3)).resolves.toMatchObject({ status: 'COMPLETED' });
    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });

  it('marcar un día nuevo en un reto ya completado es 409', async () => {
    const { service, state } = setup({ completions: 2, status: 'COMPLETED' });
    state.completions.delete(2);
    await expect(service.markDay(user, 'ch1', 2, DAY3)).rejects.toBeInstanceOf(ConflictException);
  });

  it('concurrencia: dos solicitudes que alcanzan N a la vez notifican una sola vez', async () => {
    const { service, notifications, state, tx } = setup({ completions: 2 });
    // Sin bloqueo real en el mock: ambas ven el reto en curso y el conteo completo; solo una gana la transición.
    tx.$queryRaw.mockResolvedValue([{ status: 'IN_PROGRESS' }]);
    await Promise.all([service.markDay(user, 'ch1', 3, DAY3), service.markDay(user, 'ch1', 3, DAY3)]);
    expect(state.status).toBe('COMPLETED');
    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });
});
