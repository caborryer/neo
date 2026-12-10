import type { Prisma } from '@prisma/client';
import type { GroupDetailDto, GroupMemberDto, GroupSummaryDto, UserStatus } from '@neo/shared-types';

/** Integrantes ordenados por nombre y apellido (HU-34). */
export const groupDetailInclude = {
  _count: { select: { members: true } },
  members: {
    orderBy: [{ user: { firstName: 'asc' } }, { user: { lastName: 'asc' } }, { userId: 'asc' }],
    select: { user: { select: { id: true, firstName: true, lastName: true, email: true, status: true, nutritionEnabled: true } } },
  },
} satisfies Prisma.UserGroupInclude;

export const groupSummaryInclude = { _count: { select: { members: true } } } satisfies Prisma.UserGroupInclude;

export type GroupSummaryRow = Prisma.UserGroupGetPayload<{ include: typeof groupSummaryInclude }>;
export type GroupDetailRow = Prisma.UserGroupGetPayload<{ include: typeof groupDetailInclude }>;

export function toGroupSummaryDto(g: GroupSummaryRow): GroupSummaryDto {
  return {
    id: g.id,
    name: g.name,
    objective: g.objective,
    description: g.description,
    memberCount: g._count.members,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  };
}

export function toGroupDetailDto(g: GroupDetailRow): GroupDetailDto {
  const members: GroupMemberDto[] = g.members.map(({ user }) => ({
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    status: user.status as UserStatus,
    nutritionEnabled: user.nutritionEnabled,
  }));
  return { ...toGroupSummaryDto(g), members };
}
