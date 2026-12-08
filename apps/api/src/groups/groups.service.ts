import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import type { ApiList, GroupDetailDto, GroupSummaryDto } from '@neo/shared-types';
import type { CreateGroupInput, ListGroupsQuery, SetGroupMembersInput, UpdateGroupInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../database/prisma.service';
import { groupDetailInclude, groupSummaryInclude, toGroupDetailDto, toGroupSummaryDto } from './groups.mapper';

type Db = Prisma.TransactionClient;

const NAME_TAKEN = 'Ya existe un grupo con ese nombre';

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Todas las integrantes deben existir y ser usuarias (rol USER); cualquier estado de acceso es válido. */
  private async assertMembers(db: Db, userIds: string[]) {
    if (userIds.length === 0) return;
    const count = await db.user.count({ where: { id: { in: userIds }, role: UserRole.USER } });
    if (count !== userIds.length) throw new BadRequestException('Alguna usuaria no es válida');
  }

  /** Nombre único sin distinguir mayúsculas; el índice sobre lower(name) cubre la carrera (P2002). */
  private async assertNameFree(db: Db, name: string, exceptId?: string) {
    const clash = await db.userGroup.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new ConflictException(NAME_TAKEN);
  }

  private async detail(db: Db, id: string): Promise<GroupDetailDto> {
    const group = await db.userGroup.findUnique({ where: { id }, include: groupDetailInclude });
    if (!group) throw new NotFoundException('Grupo no encontrado');
    return toGroupDetailDto(group);
  }

  private rethrowDuplicate(err: unknown): never {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException(NAME_TAKEN);
    throw err;
  }

  async create(actorId: string, input: CreateGroupInput): Promise<GroupDetailDto> {
    const userIds = [...new Set(input.userIds ?? [])];
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertMembers(tx, userIds);
        await this.assertNameFree(tx, input.name);
        const group = await tx.userGroup.create({
          data: {
            name: input.name,
            objective: input.objective,
            description: input.description ?? null,
            createdById: actorId,
            members: { create: userIds.map((userId) => ({ userId })) },
          },
          include: groupDetailInclude,
        });
        await this.audit.record(
          { actorId, action: 'GROUP_CREATED', resource: 'UserGroup', resourceId: group.id, metadata: { memberCount: userIds.length } },
          tx,
        );
        return toGroupDetailDto(group);
      });
    } catch (err) {
      return this.rethrowDuplicate(err);
    }
  }

  async list(query: ListGroupsQuery): Promise<ApiList<GroupSummaryDto>> {
    const where: Prisma.UserGroupWhereInput = {};
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { objective: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.userGroup.count({ where }),
      this.prisma.userGroup.findMany({
        where,
        include: groupSummaryInclude,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    return {
      data: rows.map(toGroupSummaryDto),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  }

  async get(id: string): Promise<GroupDetailDto> {
    return this.detail(this.prisma, id);
  }

  async update(actorId: string, id: string, input: UpdateGroupInput): Promise<GroupDetailDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.userGroup.findUnique({ where: { id }, select: { id: true } });
        if (!current) throw new NotFoundException('Grupo no encontrado');
        if (input.name !== undefined) await this.assertNameFree(tx, input.name, id);
        await tx.userGroup.update({ where: { id }, data: input });
        await this.audit.record(
          { actorId, action: 'GROUP_UPDATED', resource: 'UserGroup', resourceId: id, metadata: { fields: Object.keys(input) } },
          tx,
        );
        return this.detail(tx, id);
      });
    } catch (err) {
      return this.rethrowDuplicate(err);
    }
  }

  /** Reemplaza el conjunto de integrantes. Las asignaciones ya hechas no cambian. */
  async setMembers(actorId: string, id: string, input: SetGroupMembersInput): Promise<GroupDetailDto> {
    const userIds = [...new Set(input.userIds)];
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.userGroup.findUnique({ where: { id }, select: { id: true } });
      if (!current) throw new NotFoundException('Grupo no encontrado');
      await this.assertMembers(tx, userIds);
      await tx.userGroupMember.deleteMany({ where: { groupId: id, userId: { notIn: userIds } } });
      await tx.userGroupMember.createMany({ data: userIds.map((userId) => ({ groupId: id, userId })), skipDuplicates: true });
      await this.audit.record(
        { actorId, action: 'GROUP_MEMBERS_UPDATED', resource: 'UserGroup', resourceId: id, metadata: { memberCount: userIds.length } },
        tx,
      );
      return this.detail(tx, id);
    });
  }

  /** Borra el grupo y sus integrantes (cascada). Las asignaciones de entrenamiento no se tocan. */
  async remove(actorId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.userGroup.findUnique({ where: { id }, select: { id: true, _count: { select: { members: true } } } });
      if (!current) throw new NotFoundException('Grupo no encontrado');
      await tx.userGroup.delete({ where: { id } });
      await this.audit.record(
        { actorId, action: 'GROUP_DELETED', resource: 'UserGroup', resourceId: id, metadata: { memberCount: current._count.members } },
        tx,
      );
    });
  }
}
