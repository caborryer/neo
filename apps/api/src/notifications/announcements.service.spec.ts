import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AnnouncementsService } from './announcements.service';

const coach: any = { id: 'c1', role: 'COACH' };
const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${String(i).padStart(4, '0')}` }));
const G1 = '11111111-1111-4111-8111-111111111111';

function setup() {
  const tx: any = {
    userGroup: { count: jest.fn().mockResolvedValue(1) },
    user: { findMany: jest.fn().mockResolvedValue(ids(3)) },
    announcement: { create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'an1', ...data })) },
  };
  const prisma: any = {
    ...tx,
    notification: { findFirst: jest.fn() },
    announcement: { ...tx.announcement, count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn() },
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  const audit: any = { record: jest.fn() };
  const notifications: any = { notify: jest.fn() };
  return { service: new AnnouncementsService(prisma, audit, notifications), prisma, tx, audit, notifications };
}
const input = (over: object = {}) => ({ title: 'Cambio de horario', body: 'Mañana a las 6.', audience: 'ALL', groupIds: [], ...over }) as any;

describe('AnnouncementsService.create (HU-37)', () => {
  it('ALL: notifica a todas las usuarias ACTIVAS (rol USER) en una sola llamada y dentro de la transacción', async () => {
    const { service, tx, notifications, audit } = setup();
    expect(await service.create(coach, input())).toEqual({ id: 'an1', recipientCount: 3 });
    expect(tx.user.findMany.mock.calls[0][0].where).toEqual({ role: 'USER', status: 'ACTIVE' });
    expect(tx.announcement.create.mock.calls[0][0].data).toMatchObject({ title: 'Cambio de horario', audience: 'ALL', groupIds: [], recipientCount: 3, createdById: 'c1' });
    const [entries, db] = notifications.notify.mock.calls[0];
    expect(db).toBe(tx);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({ type: 'ANNOUNCEMENT', title: 'Cambio de horario', message: 'Mañana a las 6.', data: { announcementId: 'an1' } });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ actorId: 'c1', action: 'ANNOUNCEMENT_SENT', resourceId: 'an1', metadata: expect.objectContaining({ recipientCount: 3 }) }), tx);
  });

  it('GROUPS: solo integrantes de esos grupos (ACTIVAS, sin repetir) y valida que los grupos existan', async () => {
    const { service, tx } = setup();
    tx.user.findMany.mockResolvedValue([{ id: 'u1' }, { id: 'u1' }, { id: 'u2' }]);
    const res = await service.create(coach, input({ audience: 'GROUPS', groupIds: [G1] }));
    expect(res.recipientCount).toBe(2);
    expect(tx.user.findMany.mock.calls[0][0].where).toEqual({ role: 'USER', status: 'ACTIVE', groupMemberships: { some: { groupId: { in: [G1] } } } });
    tx.userGroup.count.mockResolvedValue(0);
    await expect(service.create(coach, input({ audience: 'GROUPS', groupIds: [G1] }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('máximo 500 destinatarias: con 501 rechaza y no crea nada', async () => {
    const { service, tx, notifications } = setup();
    tx.user.findMany.mockResolvedValue(ids(500));
    expect((await service.create(coach, input())).recipientCount).toBe(500);
    tx.user.findMany.mockResolvedValue(ids(501));
    await expect(service.create(coach, input())).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.user.findMany.mock.calls[0][0].take).toBe(501);
    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });

  it('sin destinatarias activas → 400', async () => {
    const { service, tx, notifications } = setup();
    tx.user.findMany.mockResolvedValue([]);
    await expect(service.create(coach, input())).rejects.toBeInstanceOf(BadRequestException);
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});

describe('AnnouncementsService.list / getForRecipient', () => {
  it('lista paginada con el conteo de envíos por canal y estado', async () => {
    const { service, prisma } = setup();
    prisma.announcement.count.mockResolvedValue(1);
    prisma.announcement.findMany.mockResolvedValue([{ id: 'an1', title: 'T', body: 'B', audience: 'ALL', groupIds: [], recipientCount: 10, createdAt: new Date('2026-12-08T10:00:00Z') }]);
    prisma.$queryRaw.mockResolvedValue([
      { announcementId: 'an1', channel: 'PUSH', status: 'SENT', total: 7 },
      { announcementId: 'an1', channel: 'PUSH', status: 'FAILED', total: 1 },
      { announcementId: 'an1', channel: 'EMAIL', status: 'PENDING', total: 2 },
    ]);
    const res = await service.list({ page: 1, limit: 20 });
    expect(res.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(res.data[0]).toMatchObject({
      id: 'an1', recipientCount: 10, createdAt: '2026-12-08T10:00:00.000Z',
      deliveries: { PUSH: { sent: 7, failed: 1, pending: 0, skipped: 0 }, EMAIL: { sent: 0, failed: 0, pending: 2, skipped: 0 } },
    });
  });

  it('sin comunicados no consulta estadísticas', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, limit: 20 });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('una destinataria lee el suyo completo', async () => {
    const { service, prisma } = setup();
    prisma.notification.findFirst.mockResolvedValue({ id: 'n1' });
    prisma.announcement.findUnique.mockResolvedValue({ id: 'an1', title: 'T', body: 'Cuerpo completo', createdAt: new Date('2026-12-08T10:00:00Z') });
    expect(await service.getForRecipient({ id: 'u1' } as any, 'an1')).toEqual({ id: 'an1', title: 'T', body: 'Cuerpo completo', createdAt: '2026-12-08T10:00:00.000Z' });
    expect(prisma.notification.findFirst.mock.calls[0][0].where).toEqual({ userId: 'u1', type: 'ANNOUNCEMENT', data: { path: ['announcementId'], equals: 'an1' } });
  });

  it('quien no fue destinataria recibe 404 sin tocar el comunicado', async () => {
    const { service, prisma } = setup();
    prisma.notification.findFirst.mockResolvedValue(null);
    await expect(service.getForRecipient({ id: 'u9' } as any, 'an1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.announcement.findUnique).not.toHaveBeenCalled();
  });
});
