import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GroupsService } from './groups.service';

const NOW = new Date('2026-12-07T10:00:00Z');
const member = (id: string, firstName: string) => ({ user: { id, firstName, lastName: 'Ruiz', email: `${id}@neo.test`, status: 'ACTIVE', nutritionEnabled: id === 'u1' } });
const row = (over: object = {}) => ({
  id: 'g1', name: 'Mañanas', objective: 'Correr 5K', description: null, createdById: 'c1', createdAt: NOW, updatedAt: NOW,
  _count: { members: 2 }, members: [member('u1', 'Ana'), member('u2', 'Bea')], ...over,
});

function setup() {
  const tx: any = {
    user: { count: jest.fn().mockResolvedValue(0) },
    userGroup: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(row()),
      create: jest.fn().mockImplementation(async () => row()),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
    },
    userGroupMember: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const prisma: any = {
    $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
    userGroup: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn() },
  };
  const audit: any = { record: jest.fn() };
  return { service: new GroupsService(prisma, audit), prisma, tx, audit };
}
const input = (over: object = {}) => ({ name: 'Mañanas', objective: 'Correr 5K', description: null, userIds: [], ...over }) as any;
const q = (over: object = {}) => ({ page: 1, limit: 10, sortOrder: 'desc', ...over }) as any;

describe('GroupsService (HU-34)', () => {
  describe('create', () => {
    it('crea el grupo con sus integrantes, audita y devuelve el detalle', async () => {
      const { service, tx, audit } = setup();
      tx.user.count.mockResolvedValue(2);
      const dto = await service.create('c1', input({ userIds: ['u1', 'u2', 'u2'] }));
      const data = tx.userGroup.create.mock.calls[0][0].data;
      expect(data).toMatchObject({ name: 'Mañanas', objective: 'Correr 5K', createdById: 'c1' });
      expect(data.members.create).toEqual([{ userId: 'u1' }, { userId: 'u2' }]);
      expect(tx.user.count.mock.calls[0][0].where).toEqual({ id: { in: ['u1', 'u2'] }, role: 'USER' });
      expect(audit.record).toHaveBeenCalledWith(
        { actorId: 'c1', action: 'GROUP_CREATED', resource: 'UserGroup', resourceId: 'g1', metadata: { memberCount: 2 } },
        tx,
      );
      expect(dto.memberCount).toBe(2);
      expect(dto.members.map((m) => m.firstName)).toEqual(['Ana', 'Bea']);
    });

    it('sin userIds no consulta usuarias', async () => {
      const { service, tx } = setup();
      await service.create('c1', input());
      expect(tx.user.count).not.toHaveBeenCalled();
    });

    it('alguna usuaria inexistente o que no es USER → 400', async () => {
      const { service, tx } = setup();
      tx.user.count.mockResolvedValue(1);
      await expect(service.create('c1', input({ userIds: ['u1', 'coach'] }))).rejects.toThrow(new BadRequestException('Alguna usuaria no es válida'));
      expect(tx.userGroup.create).not.toHaveBeenCalled();
    });

    it('nombre repetido sin distinguir mayúsculas → 409', async () => {
      const { service, tx } = setup();
      tx.userGroup.findFirst.mockResolvedValue({ id: 'otro' });
      await expect(service.create('c1', input({ name: 'MAÑANAS' }))).rejects.toThrow(new ConflictException('Ya existe un grupo con ese nombre'));
      expect(tx.userGroup.findFirst.mock.calls[0][0].where).toEqual({ name: { equals: 'MAÑANAS', mode: 'insensitive' } });
    });

    it('carrera de unicidad (P2002) → 409', async () => {
      const { service, prisma } = setup();
      prisma.$transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
      await expect(service.create('c1', input())).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('list / get', () => {
    it('lista ordenada por nombre y id, con búsqueda por nombre u objetivo', async () => {
      const { service, prisma } = setup();
      prisma.userGroup.count.mockResolvedValue(1);
      prisma.userGroup.findMany.mockResolvedValue([row()]);
      const res = await service.list(q({ search: 'corr', page: 2, limit: 5 }));
      const args = prisma.userGroup.findMany.mock.calls[0][0];
      expect(args.orderBy).toEqual([{ name: 'asc' }, { id: 'asc' }]);
      expect(args.skip).toBe(5);
      expect(args.take).toBe(5);
      expect(args.where.OR).toEqual([
        { name: { contains: 'corr', mode: 'insensitive' } },
        { objective: { contains: 'corr', mode: 'insensitive' } },
      ]);
      expect(res.data[0]).toEqual({ id: 'g1', name: 'Mañanas', objective: 'Correr 5K', description: null, memberCount: 2, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });
      expect(res.meta).toEqual({ page: 2, limit: 5, total: 1, totalPages: 1 });
    });

    it('detalle con integrantes; inexistente → 404', async () => {
      const { service, prisma } = setup();
      prisma.userGroup.findUnique.mockResolvedValue(row());
      const dto = await service.get('g1');
      expect(dto.members[0]).toEqual({ id: 'u1', firstName: 'Ana', lastName: 'Ruiz', email: 'u1@neo.test', status: 'ACTIVE', nutritionEnabled: true });
      prisma.userGroup.findUnique.mockResolvedValue(null);
      await expect(service.get('x')).rejects.toThrow(new NotFoundException('Grupo no encontrado'));
    });
  });

  describe('update', () => {
    it('edita los campos enviados y audita solo los nombres de campo', async () => {
      const { service, tx, audit } = setup();
      await service.update('c1', 'g1', { name: 'Tardes', description: null } as any);
      expect(tx.userGroup.update).toHaveBeenCalledWith({ where: { id: 'g1' }, data: { name: 'Tardes', description: null } });
      expect(tx.userGroup.findFirst.mock.calls[0][0].where).toEqual({ name: { equals: 'Tardes', mode: 'insensitive' }, id: { not: 'g1' } });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'GROUP_UPDATED', resourceId: 'g1', metadata: { fields: ['name', 'description'] } }),
        tx,
      );
    });

    it('no comprueba el nombre si no cambia el nombre', async () => {
      const { service, tx } = setup();
      await service.update('c1', 'g1', { objective: 'Nueva meta' } as any);
      expect(tx.userGroup.findFirst).not.toHaveBeenCalled();
    });

    it('nombre de otro grupo → 409; grupo inexistente → 404', async () => {
      const { service, tx } = setup();
      tx.userGroup.findFirst.mockResolvedValue({ id: 'otro' });
      await expect(service.update('c1', 'g1', { name: 'Tardes' } as any)).rejects.toBeInstanceOf(ConflictException);
      tx.userGroup.findUnique.mockResolvedValue(null);
      await expect(service.update('c1', 'x', { name: 'Tardes' } as any)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('setMembers', () => {
    it('reemplaza el conjunto: borra las que sobran, agrega las nuevas y audita', async () => {
      const { service, tx, audit } = setup();
      tx.user.count.mockResolvedValue(2);
      await service.setMembers('c1', 'g1', { userIds: ['u1', 'u3', 'u3'] } as any);
      expect(tx.userGroupMember.deleteMany).toHaveBeenCalledWith({ where: { groupId: 'g1', userId: { notIn: ['u1', 'u3'] } } });
      expect(tx.userGroupMember.createMany).toHaveBeenCalledWith({
        data: [{ groupId: 'g1', userId: 'u1' }, { groupId: 'g1', userId: 'u3' }],
        skipDuplicates: true,
      });
      expect(audit.record).toHaveBeenCalledWith(
        { actorId: 'c1', action: 'GROUP_MEMBERS_UPDATED', resource: 'UserGroup', resourceId: 'g1', metadata: { memberCount: 2 } },
        tx,
      );
    });

    it('lista vacía deja el grupo sin integrantes', async () => {
      const { service, tx } = setup();
      await service.setMembers('c1', 'g1', { userIds: [] } as any);
      expect(tx.userGroupMember.deleteMany).toHaveBeenCalledWith({ where: { groupId: 'g1', userId: { notIn: [] } } });
      expect(tx.user.count).not.toHaveBeenCalled();
    });

    it('usuaria inválida → 400 sin tocar integrantes; grupo inexistente → 404', async () => {
      const { service, tx } = setup();
      tx.user.count.mockResolvedValue(0);
      await expect(service.setMembers('c1', 'g1', { userIds: ['zz'] } as any)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.userGroupMember.deleteMany).not.toHaveBeenCalled();
      tx.userGroup.findUnique.mockResolvedValue(null);
      await expect(service.setMembers('c1', 'x', { userIds: [] } as any)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('borra el grupo, audita con el conteo y no toca asignaciones', async () => {
      const { service, tx, audit } = setup();
      await service.remove('c1', 'g1');
      expect(tx.userGroup.delete).toHaveBeenCalledWith({ where: { id: 'g1' } });
      expect(audit.record).toHaveBeenCalledWith(
        { actorId: 'c1', action: 'GROUP_DELETED', resource: 'UserGroup', resourceId: 'g1', metadata: { memberCount: 2 } },
        tx,
      );
    });

    it('inexistente → 404', async () => {
      const { service, tx } = setup();
      tx.userGroup.findUnique.mockResolvedValue(null);
      await expect(service.remove('c1', 'x')).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.userGroup.delete).not.toHaveBeenCalled();
    });
  });
});
