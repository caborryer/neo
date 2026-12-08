import type { DailyEnrollmentStatus } from './enums';

/** Retos diarios de N días (HU-36). Fuente: docs/ESPECIFICACION.md §4.6. */

/** Día del programa tal como lo edita la Coach. */
export interface DailyChallengeDayDto {
  dayNumber: number;
  name: string;
  description: string;
  instructions: string;
  durationSeconds: number;
  durationNote: string | null;
  imageUrl: string | null;
  imageAssetId: string | null;
}

/** Resumen de la participación EN CURSO de la usuaria (listados). */
export interface DailyChallengeMyEnrollmentSummaryDto {
  enrollmentId: string;
  status: DailyEnrollmentStatus;
  currentDay: number;
  completedDays: number;
  percent: number;
}

/** Tarjeta de un reto diario para la usuaria. */
export interface DailyChallengeUserSummaryDto {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  dayCount: number;
  my: DailyChallengeMyEnrollmentSummaryDto | null;
}

/** Participación detallada de la usuaria (vista de detalle). */
export interface DailyChallengeMyEnrollmentDto extends DailyChallengeMyEnrollmentSummaryDto {
  startedOn: string;
  completedAt: string | null;
  completedDayNumbers: number[];
}

export interface DailyChallengeUserDetailDto {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  dayCount: number;
  days: DailyChallengeDayDto[];
  /** Participación EN CURSO, o la última COMPLETADA si no hay una en curso; null si nunca participó. */
  my: DailyChallengeMyEnrollmentDto | null;
}

export interface DailyChallengeHistoryItemDto {
  enrollmentId: string;
  challengeId: string;
  name: string;
  startedOn: string;
  completedAt: string;
  dayCount: number;
}

/** Resumen para la Coach. */
export interface DailyChallengeCoachSummaryDto {
  id: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  coverAssetId: string | null;
  published: boolean;
  dayCount: number;
  activeCount: number;
  completedCount: number;
  enrollmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DailyChallengeParticipantDto {
  enrollmentId: string;
  user: { id: string; firstName: string; lastName: string };
  status: DailyEnrollmentStatus;
  startedOn: string;
  completedDays: number;
  currentDay: number;
  completedAt: string | null;
}

export interface DailyChallengeCoachDetailDto extends DailyChallengeCoachSummaryDto {
  days: DailyChallengeDayDto[];
  participants: DailyChallengeParticipantDto[];
}

/** Plantilla definida en código (no hay semilla en base de datos). */
export interface DailyChallengeTemplateDto {
  key: string;
  name: string;
  description: string;
  days: Array<Omit<DailyChallengeDayDto, 'imageUrl' | 'imageAssetId'>>;
}
