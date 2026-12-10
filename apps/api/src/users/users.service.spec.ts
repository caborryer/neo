import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UsersService } from './users.service';

function setup() {
  const tx: any = {
    user: { create: jest.fn().mockResolvedValue({ id: 'u1', email: 'ana@mail.com', firstName: 'Ana' }), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
    userGroup: { findMany: jest.fn().mockResolvedValue([]) },
    userAccessEvent: { create: jest.fn() },
  };
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
  };
  const audit: any = { record: jest.fn() };
  const tokens: any = { issue: jest.fn().mockResolvedValue('inv-token') };
  const mail: any = { sendInvitation: jest.fn().mockResolvedValue(true) };
  return { service: new UsersService(prisma, audit, tokens, mail), prisma, tx, audit, tokens, mail };
}
const input = { firstName: 'Ana', lastName: 'Ruiz', email: 'ana@mail.com', timezone: 'America/Bogota' } as any;

describe('UsersService.create (HU-05)', () => {
  it('crea en estado PENDING vinculada a la Coach, con evento, auditoría e invitación', async () => {
    const { service, tx, audit, tokens, mail } = setup();
    const res = await service.create('coach1', input);
    const data = tx.user.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'PENDING', role: 'USER', coachId: 'coach1' });
    expect(data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(tx.userAccessEvent.create).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'USER_CREATED' }), tx);
    expect(tokens.issue).toHaveBeenCalledWith('u1', 'INVITATION', tx);
    expect(mail.sendInvitation).toHaveBeenCalledWith('ana@mail.com', 'Ana', 'inv-token');
    expect(res.invitationSent).toBe(true);
  });

  it('HU-38: Nutrición queda apagada por defecto y se activa si la Coach lo pide', async () => {
    const { service, tx } = setup();
    await service.create('coach1', input);
    expect(tx.user.create.mock.calls[0][0].data.nutritionEnabled).toBe(false);
    await service.create('coach1', { ...input, nutritionEnabled: true });
    expect(tx.user.create.mock.calls[1][0].data.nutritionEnabled).toBe(true);
  });

  it('correo duplicado → 409 sin crear nada', async () => {
    const { service, prisma, tx } = setup();
    prisma.user.findUnique.mockResolvedValue({ id: 'otra' });
    await expect(service.create('coach1', input)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('carrera de unicidad (P2002) → 409', async () => {
    const { service, prisma } = setup();
    prisma.$transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    await expect(service.create('coach1', input)).rejects.toBeInstanceOf(ConflictException);
  });

  it('si el correo falla, la usuaria igual queda creada (invitationSent=false)', async () => {
    const { service, mail } = setup();
    mail.sendInvitation.mockResolvedValue(false);
    const res = await service.create('coach1', input);
    expect(res.invitationSent).toBe(false);
    expect(res.user.id).toBe('u1');
  });
});

describe('UsersService.list', () => {
  it('filtra solo usuarias, busca sin distinguir mayúsculas y pagina', async () => {
    const { service, prisma } = setup();
    prisma.user.count.mockResolvedValue(25);
    const res = await service.list({ page: 2, limit: 10, search: 'ana', status: 'ACTIVE' as any, sortOrder: 'asc' });
    const args = prisma.user.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ role: 'USER', status: 'ACTIVE' });
    expect(args.where.OR).toHaveLength(3);
    expect(args.skip).toBe(10);
    expect(res.meta).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
  });

  it('HU-38: filtra por Nutrición activada o no', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, limit: 10, nutrition: 'enabled', sortOrder: 'desc' });
    expect(prisma.user.findMany.mock.calls[0][0].where).toMatchObject({ role: 'USER', nutritionEnabled: true });
    await service.list({ page: 1, limit: 10, nutrition: 'disabled', sortOrder: 'desc' });
    expect(prisma.user.findMany.mock.calls[1][0].where).toMatchObject({ nutritionEnabled: false });
    await service.list({ page: 1, limit: 10, sortOrder: 'desc' });
    expect(prisma.user.findMany.mock.calls[2][0].where).not.toHaveProperty('nutritionEnabled');
  });

  it('ordena solo por columnas permitidas', async () => {
    const { service, prisma } = setup();
    await service.list({ page: 1, limit: 10, sortBy: 'passwordHash', sortOrder: 'desc' });
    expect(prisma.user.findMany.mock.calls[0][0].orderBy[0]).toEqual({ createdAt: 'desc' });
    await service.list({ page: 1, limit: 10, sortBy: 'email', sortOrder: 'asc' });
    expect(prisma.user.findMany.mock.calls[1][0].orderBy[0]).toEqual({ email: 'asc' });
  });
});

describe('UsersService.updateProfile (HU-24)', () => {
  function profileSetup(asset: any) {
    const tx: any = { user: { update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'u1', ...data })) } };
    const prisma: any = { mediaAsset: { findFirst: jest.fn().mockResolvedValue(asset) }, $transaction: jest.fn(async (fn: any) => fn(tx)) };
    const audit: any = { record: jest.fn() };
    return { service: new UsersService(prisma, audit, {} as any, {} as any), prisma, tx, audit };
  }

  it('guarda nombre y zona horaria y audita con los campos cambiados (sin valores)', async () => {
    const { service, tx, audit } = profileSetup(null);
    await service.updateProfile('u1', { firstName: 'Ana María' });
    expect(tx.user.update.mock.calls[0][0]).toMatchObject({ where: { id: 'u1' }, data: { firstName: 'Ana María' } });
    expect(audit.record.mock.calls[0][0]).toMatchObject({ action: 'PROFILE_UPDATED', metadata: { fields: ['firstName'] } });
  });

  it('la foto debe ser una imagen propia: ajena o inexistente → 400 y no se guarda', async () => {
    const { service, prisma, tx } = profileSetup(null);
    await expect(service.updateProfile('u1', { avatarAssetId: '11111111-1111-4111-8111-111111111111' })).rejects.toThrow('foto de perfil');
    expect(prisma.mediaAsset.findFirst.mock.calls[0][0].where).toMatchObject({ ownerId: 'u1' });
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('acepta una imagen propia y permite quitar la foto con null', async () => {
    const ok = profileSetup({ mimeType: 'image/png' });
    await ok.service.updateProfile('u1', { avatarAssetId: '11111111-1111-4111-8111-111111111111' });
    expect(ok.tx.user.update).toHaveBeenCalled();
    const clear = profileSetup(null);
    await clear.service.updateProfile('u1', { avatarAssetId: null });
    expect(clear.prisma.mediaAsset.findFirst).not.toHaveBeenCalled();
    expect(clear.tx.user.update.mock.calls[0][0].data).toEqual({ avatarAssetId: null });
  });
});

describe('UsersService.acceptPrivacy (HU-28)', () => {
  function consentSetup(current: any) {
    const tx: any = { user: { update: jest.fn().mockImplementation(async ({ data }: any) => ({ ...current, ...data })) } };
    const prisma: any = { user: { findUniqueOrThrow: jest.fn().mockResolvedValue(current) }, $transaction: jest.fn(async (fn: any) => fn(tx)) };
    const audit: any = { record: jest.fn() };
    return { service: new UsersService(prisma, audit, {} as any, {} as any), tx, audit };
  }

  it('registra la fecha de aceptación y audita', async () => {
    const { service, tx, audit } = consentSetup({ id: 'u1', privacyConsentAt: null });
    const res = await service.acceptPrivacy('u1');
    expect(tx.user.update.mock.calls[0][0].data.privacyConsentAt).toBeInstanceOf(Date);
    expect(res.privacyConsentAt).toBeInstanceOf(Date);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'PRIVACY_CONSENT_ACCEPTED' }), tx);
  });

  it('es idempotente: conserva la fecha de la primera aceptación', async () => {
    const first = new Date('2026-01-01T00:00:00Z');
    const { service, tx } = consentSetup({ id: 'u1', privacyConsentAt: first });
    expect((await service.acceptPrivacy('u1')).privacyConsentAt).toBe(first);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});

describe('UsersService.setNutritionAccess (HU-38)', () => {
  const U1 = '11111111-1111-4111-8111-111111111111';
  const U2 = '22222222-2222-4222-8222-222222222222';
  const U3 = '33333333-3333-4333-8333-333333333333';
  const G1 = '44444444-4444-4444-8444-444444444444';

  it('por ids: actualiza en una transacción, audita y devuelve los ids', async () => {
    const { service, tx, audit, prisma } = setup();
    tx.user.findMany.mockResolvedValue([{ id: U1 }, { id: U2 }]);
    tx.user.updateMany.mockResolvedValue({ count: 2 });
    const res = await service.setNutritionAccess('c1', { enabled: true, userIds: [U1, U2, U1] });
    expect(res).toEqual({ updated: 2, userIds: [U1, U2] });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.findMany.mock.calls[0][0].where).toEqual({ id: { in: [U1, U2] }, role: 'USER' });
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { id: { in: [U1, U2] }, role: 'USER' }, data: { nutritionEnabled: true } });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ actorId: 'c1', action: 'NUTRITION_ENABLED', resource: 'User', resourceId: null }), tx);
  });

  it('quitar Nutrición solo cambia la bandera (nunca borra datos) y audita NUTRITION_DISABLED con el id', async () => {
    const { service, tx, audit } = setup();
    tx.user.findMany.mockResolvedValue([{ id: U1 }]);
    tx.user.updateMany.mockResolvedValue({ count: 1 });
    await service.setNutritionAccess('c1', { enabled: false, userIds: [U1] });
    expect(tx.user.updateMany.mock.calls[0][0].data).toEqual({ nutritionEnabled: false });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'NUTRITION_DISABLED', resourceId: U1 }), tx);
    expect(Object.keys(tx)).not.toEqual(expect.arrayContaining(['nutritionPlanAssignment', 'mealLog', 'foodSchedule']));
  });

  it('por grupos: expande a las integrantes y las une con los ids sueltos sin repetir', async () => {
    const { service, tx } = setup();
    tx.userGroup.findMany.mockResolvedValue([{ id: G1, members: [{ userId: U2 }, { userId: U3 }] }]);
    tx.user.findMany.mockResolvedValue([{ id: U1 }, { id: U2 }, { id: U3 }]);
    tx.user.updateMany.mockResolvedValue({ count: 3 });
    const res = await service.setNutritionAccess('c1', { enabled: true, userIds: [U1, U2], groupIds: [G1] });
    expect(res.updated).toBe(3);
    expect(tx.user.findMany.mock.calls[0][0].where.id.in.sort()).toEqual([U1, U2, U3]);
  });

  it('solo grupos: funciona sin userIds', async () => {
    const { service, tx } = setup();
    tx.userGroup.findMany.mockResolvedValue([{ id: G1, members: [{ userId: U3 }] }]);
    tx.user.findMany.mockResolvedValue([{ id: U3 }]);
    tx.user.updateMany.mockResolvedValue({ count: 1 });
    await expect(service.setNutritionAccess('c1', { enabled: false, groupIds: [G1] })).resolves.toEqual({ updated: 1, userIds: [U3] });
  });

  it('un id desconocido o que no es usuaria → 404 y no actualiza nada', async () => {
    const { service, tx, audit } = setup();
    tx.user.findMany.mockResolvedValue([{ id: U1 }]); // U2 no existe (o es Coach)
    await expect(service.setNutritionAccess('c1', { enabled: true, userIds: [U1, U2] })).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('un grupo desconocido → 404; grupos sin integrantes → 400', async () => {
    const { service, tx } = setup();
    tx.userGroup.findMany.mockResolvedValue([]);
    await expect(service.setNutritionAccess('c1', { enabled: true, groupIds: [G1] })).rejects.toBeInstanceOf(NotFoundException);
    tx.userGroup.findMany.mockResolvedValue([{ id: G1, members: [] }]);
    await expect(service.setNutritionAccess('c1', { enabled: true, groupIds: [G1] })).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });
});
