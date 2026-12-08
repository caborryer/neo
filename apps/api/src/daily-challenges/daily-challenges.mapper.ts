import type { DailyChallenge, DailyChallengeDay, DailyChallengeEnrollment } from '@prisma/client';
import type {
  DailyChallengeDayDto,
  DailyChallengeMyEnrollmentDto,
  DailyChallengeMyEnrollmentSummaryDto,
} from '@neo/shared-types';
import { diffDays, formatDateOnly, todayIn } from '../common/dates';
import { mediaUrl } from '../storage/media.service';

/**
 * Día actual del programa (1..N). El día 1 es la fecha local en que la usuaria empezó; cada día
 * calendario siguiente habilita uno más y nunca pasa de N. La fecha de hoy se toma en SU zona horaria.
 */
export function currentDayOf(startedOn: Date, dayCount: number, timeZone: string, now: Date = new Date()): number {
  const elapsed = diffDays(formatDateOnly(startedOn), todayIn(timeZone, now));
  return Math.max(1, Math.min(dayCount, elapsed + 1));
}

export const percentOf = (completed: number, dayCount: number): number => (dayCount <= 0 ? 0 : Math.round((completed / dayCount) * 100));

export function toDayDto(d: DailyChallengeDay): DailyChallengeDayDto {
  return {
    dayNumber: d.dayNumber,
    name: d.name,
    description: d.description,
    instructions: d.instructions,
    durationSeconds: d.durationSeconds,
    durationNote: d.durationNote,
    imageUrl: d.imageAssetId ? mediaUrl(d.imageAssetId) : null,
    imageAssetId: d.imageAssetId,
  };
}

export const coverUrlOf = (c: Pick<DailyChallenge, 'coverAssetId'>): string | null => (c.coverAssetId ? mediaUrl(c.coverAssetId) : null);

type EnrollmentCore = Pick<DailyChallengeEnrollment, 'id' | 'status' | 'startedOn' | 'completedAt'>;

export function toMyEnrollmentSummary(e: EnrollmentCore, completedDays: number, dayCount: number, timeZone: string, now: Date = new Date()): DailyChallengeMyEnrollmentSummaryDto {
  return {
    enrollmentId: e.id,
    status: e.status as DailyChallengeMyEnrollmentSummaryDto['status'],
    // Una participación terminada ya no avanza de día: queda en N.
    currentDay: e.status === 'COMPLETED' ? dayCount : currentDayOf(e.startedOn, dayCount, timeZone, now),
    completedDays,
    percent: percentOf(completedDays, dayCount),
  };
}

export function toMyEnrollmentDto(
  e: EnrollmentCore,
  completedDayNumbers: number[],
  dayCount: number,
  timeZone: string,
  now: Date = new Date(),
): DailyChallengeMyEnrollmentDto {
  const sorted = [...completedDayNumbers].sort((a, b) => a - b);
  return {
    ...toMyEnrollmentSummary(e, sorted.length, dayCount, timeZone, now),
    startedOn: formatDateOnly(e.startedOn),
    completedAt: e.completedAt ? e.completedAt.toISOString() : null,
    completedDayNumbers: sorted,
  };
}
