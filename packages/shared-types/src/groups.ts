import type { UserStatus } from './enums';

/** Grupo de usuarias (HU-34). Fuente: docs/ESPECIFICACION.md §7. */
export interface GroupSummaryDto {
  id: string;
  name: string;
  /** Meta común del grupo. */
  objective: string;
  description: string | null;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMemberDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: UserStatus;
  /** HU-38: tiene el adicional de Nutrición. */
  nutritionEnabled: boolean;
}

export interface GroupDetailDto extends GroupSummaryDto {
  members: GroupMemberDto[];
}
