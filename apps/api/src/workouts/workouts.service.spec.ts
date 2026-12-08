import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WorkoutsService } from './workouts.service';

const row = (over: object = {}) => ({
  id: 'w1', title: 'Full Body', description: null, durationMinutes: 55, difficulty: 'INTERMEDIATE', category: 'FULL_BODY',
  videoProvider: 'YOUTUBE', videoId: 'dQw4w9WgXcQ', videoVisibility: 'UNLISTED', thumbnailAssetId: null,
  equipment: ['Mat'], tips: null, isPublished: false, publishAt: null, createdById: 'c1', createdAt: new Date(), updatedAt: new Date(), ...over,
});

function setup() {
  const tx: any = { workout: { create: jest.fn().mockImplementation(async ({ data }: any) => row(data)), findUnique: jest.fn(), update: jest.fn().mockImplementation(async ({ data }: any) => row(data)) } };
  const prisma: any = {
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    user: { findUnique: jest.fn().mockResolvedValue({ timezone: 'America/Bogota' }) },
    workout: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
  };
  const audit: any = { record: jest.fn() };
  return { service: new WorkoutsService(prisma, audit), prisma, tx, audit };
}
const coach: any = { id: 'c1', role: 'COACH' };
const member: any = { id: 'u1', role: 'USER' };

describe('WorkoutsService (HU-09)', () => {
  it('crea la clase guardando el ID de YouTube y deja auditoría', async () => {
    const { service, tx, audit } = setup();
    const dto = await service.create('c1', { title: 'Full Body', durationMinutes: 55, difficulty: 'INTERMEDIATE', category: 'FULL_BODY', video: 'dQw4w9WgXcQ', videoVisibility: 'UNLISTED', equipment: ['Mat'], tips: [], isPublished: false } as any);
    expect(tx.workout.create.mock.calls[0][0].data).toMatchObject({ videoId: 'dQw4w9WgXcQ', createdById: 'c1', isPublished: false });
    expect(dto.videoId).toBe('dQw4w9WgXcQ');
    expect(dto.tips).toEqual([]);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'WORKOUT_CREATED' }), tx);
  });

  it('editar traduce video → videoId y respeta los campos no enviados', async () => {
    const { service, tx } = setup();
    tx.workout.findUnique.mockResolvedValue({ id: 'w1' });
    await service.update('c1', 'w1', { video: 'abcdefghijk', isPublished: true } as any);
    expect(tx.workout.update.mock.calls[0][0].data).toEqual({ videoId: 'abcdefghijk', isPublished: true, publishAt: null });
  });

  it('editar una clase inexistente → 404', async () => {
    const { service, tx } = setup();
    tx.workout.findUnique.mockResolvedValue(null);
    await expect(service.update('c1', 'x', { title: 'a' } as any)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('la usuaria solo lista clases que tiene asignadas (no canceladas)', async () => {
    const { service, prisma } = setup();
    await service.list(member, { page: 1, limit: 10, sortOrder: 'desc' } as any);
    expect(prisma.workout.findMany.mock.calls[0][0].where.assignments).toEqual({ some: { userId: 'u1', status: { not: 'CANCELLED' } } });
  });

  it('la usuaria no puede forzar ver borradores con ?published', async () => {
    const { service, prisma } = setup();
    await service.list(member, { page: 1, limit: 10, sortOrder: 'desc', published: 'false' } as any);
    expect(prisma.workout.findMany.mock.calls[0][0].where.AND).toBeUndefined();
  });

  it('la Coach ve todas y puede filtrar por publicadas y título', async () => {
    const { service, prisma } = setup();
    await service.list(coach, { page: 1, limit: 10, sortOrder: 'desc', published: 'true', search: 'full' } as any);
    const where = prisma.workout.findMany.mock.calls[0][0].where;
    expect(where.assignments).toBeUndefined();
    expect(where.title).toEqual({ contains: 'full', mode: 'insensitive' });
    expect(where.AND).toEqual([{ OR: [{ isPublished: true }, { publishAt: { lte: expect.any(Date) } }] }]);
  });

  it('detalle de una clase ajena a la usuaria → 404 (no se revela)', async () => {
    const { service, prisma } = setup();
    prisma.workout.findFirst.mockResolvedValue(null);
    await expect(service.get(member, 'w9')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.workout.findFirst.mock.calls[0][0].where.assignments).toBeDefined();
  });

  describe('publicación programada (HU-35)', () => {
    const NOW = new Date('2026-12-07T12:00:00.000Z');
    const base = { title: 'Full Body', durationMinutes: 55, difficulty: 'INTERMEDIATE', category: 'FULL_BODY', video: 'dQw4w9WgXcQ', videoVisibility: 'UNLISTED', equipment: [], tips: [] };
    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
    });
    afterEach(() => jest.useRealTimers());

    it('crea programada: guarda publishAt en la zona de la Coach y deja isPublished en false', async () => {
      const { service, tx } = setup();
      const dto = await service.create('c1', { ...base, isPublished: false, publishOn: '2026-12-12', publishTime: '06:00' } as any);
      const data = tx.workout.create.mock.calls[0][0].data;
      expect(data.isPublished).toBe(false);
      expect(data.publishAt).toEqual(new Date('2026-12-12T11:00:00.000Z')); // 06:00 en Bogotá (UTC-5)
      expect(dto).toMatchObject({ isPublished: false, publicationStatus: 'SCHEDULED', publishAt: '2026-12-12T11:00:00.000Z' });
    });

    it('fecha pasada (o ahora) → 400', async () => {
      const { service, tx } = setup();
      await expect(service.create('c1', { ...base, isPublished: false, publishOn: '2026-12-07', publishTime: '07:00' } as any)).rejects.toThrow('La fecha de publicación debe ser futura');
      await expect(service.create('c1', { ...base, isPublished: false, publishOn: '2026-12-07', publishTime: '07:00' } as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.workout.create).not.toHaveBeenCalled();
    });

    it('publicar ahora deja publishAt en null', async () => {
      const { service, tx } = setup();
      await service.create('c1', { ...base, isPublished: true } as any);
      expect(tx.workout.create.mock.calls[0][0].data).toMatchObject({ isPublished: true, publishAt: null });
    });

    it('editar: programar fija publishAt y fuerza isPublished=false; la auditoría lo registra', async () => {
      const { service, tx, audit } = setup();
      tx.workout.findUnique.mockResolvedValue({ id: 'w1' });
      await service.update('c1', 'w1', { publishOn: '2026-12-12', publishTime: '06:00' } as any);
      expect(tx.workout.update.mock.calls[0][0].data).toEqual({ isPublished: false, publishAt: new Date('2026-12-12T11:00:00.000Z') });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'WORKOUT_UPDATED', metadata: expect.objectContaining({ publishAt: '2026-12-12T11:00:00.000Z' }) }),
        tx,
      );
    });

    it('editar: fecha pasada → 400 y no escribe', async () => {
      const { service, tx } = setup();
      tx.workout.findUnique.mockResolvedValue({ id: 'w1' });
      await expect(service.update('c1', 'w1', { publishOn: '2026-12-06', publishTime: '06:00' } as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.workout.update).not.toHaveBeenCalled();
    });

    it('editar: quitar la programación (publishOn null) borra publishAt', async () => {
      const { service, tx } = setup();
      tx.workout.findUnique.mockResolvedValue({ id: 'w1' });
      await service.update('c1', 'w1', { publishOn: null, publishTime: null } as any);
      expect(tx.workout.update.mock.calls[0][0].data).toEqual({ publishAt: null });
    });

    it('editar: despublicar (isPublished=false) borra publishAt; publicar ahora también', async () => {
      const { service, tx } = setup();
      tx.workout.findUnique.mockResolvedValue({ id: 'w1' });
      await service.update('c1', 'w1', { isPublished: false } as any);
      expect(tx.workout.update.mock.calls[0][0].data).toEqual({ isPublished: false, publishAt: null });
      await service.update('c1', 'w1', { isPublished: true } as any);
      expect(tx.workout.update.mock.calls[1][0].data).toEqual({ isPublished: true, publishAt: null });
    });

    it('editar sin tocar la disponibilidad conserva publishAt', async () => {
      const { service, tx } = setup();
      tx.workout.findUnique.mockResolvedValue({ id: 'w1' });
      await service.update('c1', 'w1', { title: 'Nuevo' } as any);
      expect(tx.workout.update.mock.calls[0][0].data).toEqual({ title: 'Nuevo' });
    });

    it('listado por estado y published=false/true', async () => {
      const { service, prisma } = setup();
      const where = async (q: object) => {
        await service.list(coach, { page: 1, limit: 10, sortOrder: 'desc', ...q } as any);
        return prisma.workout.findMany.mock.calls.at(-1)[0].where;
      };
      expect((await where({ status: 'SCHEDULED' })).AND).toEqual([{ isPublished: false, publishAt: { gt: NOW } }]);
      expect((await where({ status: 'DRAFT' })).AND).toEqual([{ isPublished: false, publishAt: null }]);
      expect((await where({ status: 'PUBLISHED' })).AND).toEqual([{ OR: [{ isPublished: true }, { publishAt: { lte: NOW } }] }]);
      expect((await where({ published: 'false' })).AND).toEqual([{ isPublished: false, OR: [{ publishAt: null }, { publishAt: { gt: NOW } }] }]);
      const combined = await where({ published: 'true', search: 'x' });
      expect(combined.title).toBeDefined();
      expect(combined.AND).toHaveLength(1);
    });

    it('el mapper devuelve isPublished efectivo cuando publishAt ya pasó', async () => {
      const { service, prisma } = setup();
      prisma.workout.findMany.mockResolvedValue([row({ publishAt: new Date('2026-12-07T11:00:00Z') }), row({ id: 'w2', publishAt: new Date('2026-12-08T11:00:00Z') }), row({ id: 'w3' })]);
      const res = await service.list(coach, { page: 1, limit: 10, sortOrder: 'desc' } as any);
      expect(res.data.map((w) => [w.isPublished, w.publicationStatus])).toEqual([
        [true, 'PUBLISHED'],
        [false, 'SCHEDULED'],
        [false, 'DRAFT'],
      ]);
    });
  });
});
