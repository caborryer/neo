import type { Prisma } from '@prisma/client';
import type { WorkoutPublicationStatus } from '@neo/shared-types';

/** Lo mínimo de una clase que hace falta para decidir si está publicada (HU-35). */
export interface WorkoutPublicationFields {
  isPublished: boolean;
  publishAt: Date | null;
}

/**
 * Publicada de forma efectiva: la Coach la publicó, o su publicación programada ya llegó.
 * No hay tarea programada: el estado se calcula al leer comparando `publishAt` con la hora actual.
 */
export function isWorkoutPublished(w: WorkoutPublicationFields, now: Date = new Date()): boolean {
  return w.isPublished === true || (w.publishAt != null && w.publishAt.getTime() <= now.getTime());
}

export function workoutPublicationStatus(w: WorkoutPublicationFields, now: Date = new Date()): WorkoutPublicationStatus {
  if (isWorkoutPublished(w, now)) return 'PUBLISHED';
  return w.publishAt != null ? 'SCHEDULED' : 'DRAFT';
}

/** Filtros Prisma equivalentes a las funciones de arriba, para listados. */
export const publishedWhere = (now: Date): Prisma.WorkoutWhereInput => ({
  OR: [{ isPublished: true }, { publishAt: { lte: now } }],
});

export const notPublishedWhere = (now: Date): Prisma.WorkoutWhereInput => ({
  isPublished: false,
  OR: [{ publishAt: null }, { publishAt: { gt: now } }],
});

/** Programada: sin publicar y con fecha de publicación futura. */
export const scheduledWhere = (now: Date): Prisma.WorkoutWhereInput => ({ isPublished: false, publishAt: { gt: now } });

/** Borrador: sin publicar y sin fecha de publicación. */
export const draftWhere: Prisma.WorkoutWhereInput = { isPublished: false, publishAt: null };
