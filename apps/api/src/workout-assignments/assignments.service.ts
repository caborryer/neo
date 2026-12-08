import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma, UserRole, UserStatus, WorkoutAssignmentStatus } from '@prisma/client';
import type { AssignmentDetailDto, AssignmentDto, SkippedAssignmentDto } from '@neo/shared-types';
import type { CreateAssignmentInput, ListAssignmentsQuery, UpdateAssignmentInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { formatDateOnly, parseDateOnly, todayIn } from '../common/dates';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { PrismaService } from '../database/prisma.service';
import { isWorkoutPublished } from '../workouts/workout-publication';
import { assignmentInclude, toAssignmentDetailDto, toAssignmentDto } from '../workouts/workout.mapper';

/** Contrato compartido con la web; `name` solo existe si la usuaria existe. */
export type SkippedAssignment = SkippedAssignmentDto;

const MAX_USERS_PER_ASSIGNMENT = 100;

/** "12/12/2026 06:00" en la zona de la Coach. */
function formatPublishAt(instant: Date, timeZone: string): string {
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat('es-CO', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant);
  try {
    return fmt(timeZone).replace(',', '');
  } catch {
    return fmt('UTC').replace(',', '');
  }
}

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * HU-10: asigna una clase publicada a una o varias usuarias. Cada usuaria se valida por separado
   * y las que no aplican se devuelven en `skipped` con el motivo, sin frenar al resto.
   * HU-34: también se puede asignar a grupos; se expanden a sus integrantes en este momento (fan-out)
   * y se unen sin repetir a las usuarias indicadas. Quien se una al grupo después no recibe esta asignación.
   */
  async create(actorId: string, input: CreateAssignmentInput): Promise<{ created: AssignmentDto[]; skipped: SkippedAssignment[] }> {
    const workout = await this.prisma.workout.findUnique({ where: { id: input.workoutId } });
    if (!workout) throw new NotFoundException('Clase no encontrada');
    // HU-35: una clase programada cuya fecha ya llegó cuenta como publicada.
    if (!isWorkoutPublished(workout)) {
      if (workout.publishAt) {
        const actor = await this.prisma.user.findUnique({ where: { id: actorId }, select: { timezone: true } });
        throw new BadRequestException(
          `Esta clase se publicará el ${formatPublishAt(workout.publishAt, actor?.timezone ?? 'UTC')}; podrás asignarla desde entonces`,
        );
      }
      throw new BadRequestException('Publica la clase antes de asignarla');
    }

    const groupIds = [...new Set(input.groupIds ?? [])];
    const userIds = await this.resolveUserIds(input.userIds ?? [], groupIds);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, role: UserRole.USER },
      select: { id: true, firstName: true, lastName: true, status: true, timezone: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    const date = parseDateOnly(input.scheduledDate);

    const existing = await this.prisma.workoutAssignment.findMany({
      where: { workoutId: workout.id, userId: { in: userIds }, scheduledDate: date, status: { not: WorkoutAssignmentStatus.CANCELLED } },
      select: { userId: true },
    });
    const alreadyAssigned = new Set(existing.map((e) => e.userId));

    const skipped: SkippedAssignment[] = [];
    const eligible: string[] = [];
    for (const userId of userIds) {
      const user = byId.get(userId);
      const name = user ? `${user.firstName} ${user.lastName}` : undefined;
      const skip = (reason: string) => skipped.push(name ? { userId, reason, name } : { userId, reason });
      if (!user) skip('Usuaria no encontrada');
      else if (user.status !== UserStatus.ACTIVE) skip('La usuaria no tiene el acceso activo');
      else if (input.scheduledDate < todayIn(user.timezone)) skip('La fecha ya pasó en su zona horaria');
      else if (alreadyAssigned.has(userId)) skip('Ya tiene esta clase en esa fecha');
      else eligible.push(userId);
    }
    if (eligible.length === 0) return { created: [], skipped };

    const rows = await this.prisma.$transaction(async (tx) => {
      const created = await Promise.all(
        eligible.map((userId) =>
          tx.workoutAssignment.create({
            data: {
              workoutId: workout.id,
              userId,
              scheduledDate: date,
              scheduledTime: input.scheduledTime ?? null,
              assignedById: actorId,
            },
            include: assignmentInclude,
          }),
        ),
      );
      await this.audit.record(
        {
          actorId,
          action: 'WORKOUT_ASSIGNED',
          resource: 'Workout',
          resourceId: workout.id,
          metadata: { userIds: eligible, scheduledDate: input.scheduledDate, ...(groupIds.length > 0 ? { groupIds } : {}) },
        },
        tx,
      );
      await this.notifications.notify(
        eligible.map((userId, i) => ({
          userId,
          type: NotificationType.WORKOUT_ASSIGNED,
          title: 'Nuevo entrenamiento',
          message: `Tienes "${workout.title}" el ${input.scheduledDate}.`,
          data: { assignmentId: created[i]!.id },
        })),
        tx,
      );
      return created;
    });
    return { created: rows.map(toAssignmentDto), skipped };
  }

  /** Une las usuarias indicadas con las integrantes actuales de los grupos, sin repetir (HU-34). */
  private async resolveUserIds(userIds: string[], groupIds: string[]): Promise<string[]> {
    const union = new Set(userIds);
    if (groupIds.length > 0) {
      const groups = await this.prisma.userGroup.findMany({
        where: { id: { in: groupIds } },
        select: { id: true, members: { select: { userId: true } } },
      });
      if (groups.length !== groupIds.length) throw new NotFoundException('Grupo no encontrado');
      for (const group of groups) for (const m of group.members) union.add(m.userId);
      if (union.size === 0) throw new BadRequestException('Los grupos seleccionados no tienen integrantes');
    }
    if (union.size > MAX_USERS_PER_ASSIGNMENT) throw new BadRequestException('Máximo 100 usuarias por asignación');
    return [...union];
  }

  /** Reprogramar o cancelar. Solo asignaciones aún programadas; una completada no se toca. */
  async update(actorId: string, id: string, input: UpdateAssignmentInput): Promise<AssignmentDto> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.workoutAssignment.findUnique({ where: { id }, include: { user: { select: { timezone: true } } } });
      if (!current) throw new NotFoundException('Asignación no encontrada');
      if (current.status !== WorkoutAssignmentStatus.SCHEDULED) {
        throw new ConflictException('Solo se pueden modificar asignaciones programadas');
      }

      const data: Prisma.WorkoutAssignmentUpdateInput = {};
      if (input.status === WorkoutAssignmentStatus.CANCELLED) {
        data.status = WorkoutAssignmentStatus.CANCELLED;
      } else {
        if (input.scheduledDate) {
          if (input.scheduledDate < todayIn(current.user.timezone)) throw new BadRequestException('La nueva fecha ya pasó');
          const clash = await tx.workoutAssignment.findFirst({
            where: {
              id: { not: id },
              userId: current.userId,
              workoutId: current.workoutId,
              scheduledDate: parseDateOnly(input.scheduledDate),
              status: { not: WorkoutAssignmentStatus.CANCELLED },
            },
            select: { id: true },
          });
          if (clash) throw new ConflictException('Ya tiene esta clase en esa fecha');
          data.scheduledDate = parseDateOnly(input.scheduledDate);
        }
        if (input.scheduledTime !== undefined) data.scheduledTime = input.scheduledTime;
      }

      const updated = await tx.workoutAssignment.update({ where: { id }, data, include: assignmentInclude });
      await this.audit.record(
        {
          actorId,
          action: input.status ? 'WORKOUT_ASSIGNMENT_CANCELLED' : 'WORKOUT_ASSIGNMENT_RESCHEDULED',
          resource: 'WorkoutAssignment',
          resourceId: id,
          metadata: { scheduledDate: input.scheduledDate ?? null, scheduledTime: input.scheduledTime ?? null },
        },
        tx,
      );
      if (!input.status) {
        await this.notifications.notify(
          {
            userId: current.userId,
            type: NotificationType.WORKOUT_RESCHEDULED,
            title: 'Entrenamiento reprogramado',
            message: `"${updated.workout.title}" quedó para el ${formatDateOnly(updated.scheduledDate)}${updated.scheduledTime ? ` a las ${updated.scheduledTime}` : ''}.`,
            data: { assignmentId: id },
          },
          tx,
        );
      }
      return toAssignmentDto(updated);
    });
  }

  /** Calendario por rol: la usuaria solo ve las suyas (y no las canceladas); la Coach filtra por usuaria. */
  async list(user: AuthenticatedUser, query: ListAssignmentsQuery): Promise<AssignmentDto[]> {
    const where: Prisma.WorkoutAssignmentWhereInput = {
      scheduledDate: { gte: parseDateOnly(query.from), lte: parseDateOnly(query.to) },
    };
    if (user.role === UserRole.USER) {
      // Se ignora cualquier userId enviado: no hay acceso horizontal (RNF-19).
      where.userId = user.id;
      // Las canceladas nunca se muestran a la usuaria, ni siquiera filtrando por ese estado.
      where.status =
        query.status && query.status !== WorkoutAssignmentStatus.CANCELLED ? query.status : { not: WorkoutAssignmentStatus.CANCELLED };
    } else {
      if (query.userId) where.userId = query.userId;
      if (query.status) where.status = query.status;
    }
    const rows = await this.prisma.workoutAssignment.findMany({
      where,
      include: assignmentInclude,
      orderBy: [{ scheduledDate: 'asc' }, { scheduledTime: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 1000,
    });
    return rows.map(toAssignmentDto);
  }

  async get(user: AuthenticatedUser, id: string): Promise<AssignmentDetailDto> {
    const where: Prisma.WorkoutAssignmentWhereInput = { id };
    if (user.role === UserRole.USER) {
      where.userId = user.id;
      where.status = { not: WorkoutAssignmentStatus.CANCELLED };
    }
    const row = await this.prisma.workoutAssignment.findFirst({ where, include: assignmentInclude });
    // 404 (no 403) si es de otra usuaria: no se confirma que exista.
    if (!row) throw new NotFoundException('Entrenamiento no encontrado');
    return toAssignmentDetailDto(row);
  }
}
