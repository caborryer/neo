import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import type { ApiList, WorkoutDto } from '@neo/shared-types';
import type { CreateWorkoutInput, ListWorkoutsQuery, UpdateWorkoutInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { zonedTimeToUtc } from '../common/dates';
import { PrismaService } from '../database/prisma.service';
import { toWorkoutDto } from './workout.mapper';
import { draftWhere, notPublishedWhere, publishedWhere, scheduledWhere } from './workout-publication';

@Injectable()
export class WorkoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * HU-35: instante de la publicación programada (fecha y hora en la zona de la Coach). Debe ser futuro:
   * se rechaza si es <= ahora, sin tolerancia, para que "programar" nunca sea una forma de publicar ya.
   */
  private async scheduledInstant(actorId: string, publishOn: string, publishTime: string, now: Date): Promise<Date> {
    const coach = await this.prisma.user.findUnique({ where: { id: actorId }, select: { timezone: true } });
    const instant = zonedTimeToUtc(publishOn, publishTime, coach?.timezone ?? 'UTC');
    if (instant.getTime() <= now.getTime()) throw new BadRequestException('La fecha de publicación debe ser futura');
    return instant;
  }

  /** HU-09: clase reutilizable con video de YouTube. Si se crea publicada ya queda disponible para asignar. */
  async create(actorId: string, input: CreateWorkoutInput): Promise<WorkoutDto> {
    const publishAt =
      input.publishOn && input.publishTime ? await this.scheduledInstant(actorId, input.publishOn, input.publishTime, new Date()) : null;
    return this.prisma.$transaction(async (tx) => {
      const workout = await tx.workout.create({
        data: {
          title: input.title,
          description: input.description ?? null,
          durationMinutes: input.durationMinutes,
          difficulty: input.difficulty,
          category: input.category,
          videoId: input.video,
          videoVisibility: input.videoVisibility,
          equipment: input.equipment,
          tips: input.tips,
          // Programar implica no estar publicada todavía; publicar ahora descarta la programación.
          isPublished: publishAt ? false : input.isPublished,
          publishAt: input.isPublished ? null : publishAt,
          createdById: actorId,
        },
      });
      await this.audit.record({ actorId, action: 'WORKOUT_CREATED', resource: 'Workout', resourceId: workout.id }, tx);
      return toWorkoutDto(workout);
    });
  }

  async update(actorId: string, id: string, input: UpdateWorkoutInput): Promise<WorkoutDto> {
    const { video, publishOn, publishTime, ...rest } = input;
    const data: Prisma.WorkoutUpdateInput = { ...rest, ...(video !== undefined ? { videoId: video } : {}) };
    // HU-35: programar fija publishAt (y deja la clase sin publicar); quitar la programación o fijar
    // isPublished explícitamente (publicar / despublicar) la borra, para que "Despublicar" sea predecible.
    if (publishOn && publishTime) {
      data.isPublished = false;
      data.publishAt = await this.scheduledInstant(actorId, publishOn, publishTime, new Date());
    } else if (publishOn === null || publishTime === null || input.isPublished !== undefined) {
      data.publishAt = null;
    }
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.workout.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new NotFoundException('Clase no encontrada');
      const workout = await tx.workout.update({ where: { id }, data });
      await this.audit.record(
        { actorId, action: 'WORKOUT_UPDATED', resource: 'Workout', resourceId: id, metadata: {
            fields: Object.keys(input),
            ...(data.publishAt !== undefined ? { publishAt: data.publishAt instanceof Date ? data.publishAt.toISOString() : null } : {}),
          },
        },
        tx,
      );
      return toWorkoutDto(workout);
    });
  }

  /** La Coach ve todas las clases (también borradores); la usuaria solo las que tiene asignadas (§13.4). */
  async list(user: AuthenticatedUser, query: ListWorkoutsQuery): Promise<ApiList<WorkoutDto>> {
    const where: Prisma.WorkoutWhereInput = {};
    if (user.role === UserRole.USER) {
      where.assignments = { some: { userId: user.id, status: { not: 'CANCELLED' } } };
    }
    // HU-35: el estado se calcula con la hora actual. Se compone con AND para no pisar el OR de cada filtro.
    const and: Prisma.WorkoutWhereInput[] = [];
    if (user.role !== UserRole.USER) {
      const now = new Date();
      if (query.status) and.push({ PUBLISHED: publishedWhere(now), SCHEDULED: scheduledWhere(now), DRAFT: draftWhere }[query.status]);
      else if (query.published) and.push(query.published === 'true' ? publishedWhere(now) : notPublishedWhere(now));
    }
    if (and.length > 0) where.AND = and;
    if (query.category) where.category = query.category;
    if (query.difficulty) where.difficulty = query.difficulty;
    if (query.search) where.title = { contains: query.search, mode: 'insensitive' };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.workout.count({ where }),
      this.prisma.workout.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    return {
      data: rows.map((w) => toWorkoutDto(w)),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  }

  async get(user: AuthenticatedUser, id: string): Promise<WorkoutDto> {
    const where: Prisma.WorkoutWhereInput = { id };
    if (user.role === UserRole.USER) where.assignments = { some: { userId: user.id, status: { not: 'CANCELLED' } } };
    const workout = await this.prisma.workout.findFirst({ where });
    // 404 también cuando existe pero no es de la usuaria: no se revela su existencia (RNF-19).
    if (!workout) throw new NotFoundException('Clase no encontrada');
    return toWorkoutDto(workout);
  }
}
