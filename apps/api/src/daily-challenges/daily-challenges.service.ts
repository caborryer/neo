import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DailyEnrollmentStatus, NotificationType, Prisma, UserRole, UserStatus } from '@prisma/client';
import type {
  ApiList,
  DailyChallengeCoachDetailDto,
  DailyChallengeCoachSummaryDto,
  DailyChallengeHistoryItemDto,
  DailyChallengeMyEnrollmentDto,
  DailyChallengeTemplateDto,
  DailyChallengeUserDetailDto,
  DailyChallengeUserSummaryDto,
} from '@neo/shared-types';
import type { CreateDailyChallengeInput, ListDailyChallengesQuery, UpdateDailyChallengeInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import { formatDateOnly, parseDateOnly, todayIn } from '../common/dates';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { coverUrlOf, currentDayOf, toDayDto, toMyEnrollmentDto, toMyEnrollmentSummary } from './daily-challenges.mapper';
import { DAILY_CHALLENGE_TEMPLATES } from './templates';

type Db = Prisma.TransactionClient;

const meta = (page: number, limit: number, total: number) => ({ page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });

const NOT_FOUND = 'Reto no encontrado';
const NOT_ENROLLED = 'No estás haciendo este reto';
const DAY_LOCKED = 'Este día aún no está disponible';
const ALREADY_COMPLETED = 'El reto ya está completado';
const DAY_COUNT_LOCKED = 'Ya hay usuarias en este reto: no puedes cambiar la cantidad de días';

const { IN_PROGRESS, COMPLETED, ABANDONED } = DailyEnrollmentStatus;

/**
 * Retos diarios de N días (HU-36). Independiente de los retos por fechas (ChallengesService).
 * El backend decide qué días están disponibles y cuándo termina el reto: la web nunca envía progreso.
 */
@Injectable()
export class DailyChallengesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Coach ───────────────────────────────────────────────────────────

  templates(): DailyChallengeTemplateDto[] {
    return DAILY_CHALLENGE_TEMPLATES;
  }

  /** Las imágenes (portada y de cada día) deben ser archivos subidos por la propia Coach. */
  private async assertImages(db: Db, assetIds: Array<string | null | undefined>, ownerId: string) {
    const ids = [...new Set(assetIds.filter((id): id is string => !!id))];
    if (ids.length === 0) return;
    const count = await db.mediaAsset.count({ where: { id: { in: ids }, ownerId } });
    if (count !== ids.length) throw new BadRequestException('La imagen no existe o no es tuya');
  }

  private dayRows(challengeId: string, days: CreateDailyChallengeInput['days']): Prisma.DailyChallengeDayCreateManyInput[] {
    return days.map((d) => ({
      challengeId,
      dayNumber: d.dayNumber,
      name: d.name,
      description: d.description,
      instructions: d.instructions,
      durationSeconds: d.durationSeconds,
      durationNote: d.durationNote ?? null,
      imageAssetId: d.imageAssetId ?? null,
    }));
  }

  /** Aviso interno a las usuarias activas cuando un reto diario se publica. */
  private async announce(db: Db, challengeId: string, name: string) {
    const users = await db.user.findMany({ where: { role: UserRole.USER, status: UserStatus.ACTIVE }, select: { id: true } });
    await this.notifications.notify(
      users.map((u) => ({
        userId: u.id,
        type: NotificationType.CHALLENGE_PUBLISHED,
        title: 'Nuevo reto',
        message: `Ya puedes empezar el reto “${name}”.`,
        data: { dailyChallengeId: challengeId },
      })),
      db,
    );
  }

  async create(coach: AuthenticatedUser, input: CreateDailyChallengeInput): Promise<DailyChallengeCoachDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertImages(tx, [input.coverAssetId, ...input.days.map((d) => d.imageAssetId)], coach.id);
      const created = await tx.dailyChallenge.create({
        data: {
          name: input.name,
          description: input.description ?? null,
          coverAssetId: input.coverAssetId ?? null,
          published: input.published,
          createdById: coach.id,
        },
      });
      await tx.dailyChallengeDay.createMany({ data: this.dayRows(created.id, input.days) });
      await this.audit.record(
        { actorId: coach.id, action: 'DAILY_CHALLENGE_CREATED', resource: 'DailyChallenge', resourceId: created.id, metadata: { dayCount: input.days.length } },
        tx,
      );
      if (input.published) await this.announce(tx, created.id, created.name);
      return this.coachDetail(tx, created.id, coach.timezone);
    });
  }

  async update(coach: AuthenticatedUser, id: string, input: UpdateDailyChallengeInput): Promise<DailyChallengeCoachDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.dailyChallenge.findUnique({ where: { id }, include: { _count: { select: { days: true, enrollments: true } } } });
      if (!current) throw new NotFoundException(NOT_FOUND);

      const { days, ...fields } = input;
      // Con participaciones (en curso, terminadas o abandonadas) cambiar la cantidad de días rompería su progreso.
      if (days !== undefined && current._count.enrollments > 0 && days.length !== current._count.days) {
        throw new BadRequestException(DAY_COUNT_LOCKED);
      }
      await this.assertImages(tx, [fields.coverAssetId, ...(days ?? []).map((d) => d.imageAssetId)], coach.id);

      const updated = await tx.dailyChallenge.update({ where: { id }, data: fields });
      if (days !== undefined) {
        // Reemplazo completo: el progreso se guarda por número de día, así que no depende de los ids de las filas.
        await tx.dailyChallengeDay.deleteMany({ where: { challengeId: id } });
        await tx.dailyChallengeDay.createMany({ data: this.dayRows(id, days) });
      }
      const changed = input.published !== undefined && input.published !== current.published;
      const action = changed ? (input.published ? 'DAILY_CHALLENGE_PUBLISHED' : 'DAILY_CHALLENGE_UNPUBLISHED') : 'DAILY_CHALLENGE_UPDATED';
      await this.audit.record({ actorId: coach.id, action, resource: 'DailyChallenge', resourceId: id, metadata: { fields: Object.keys(input) } }, tx);
      if (changed && input.published) await this.announce(tx, id, updated.name);
      return this.coachDetail(tx, id, coach.timezone);
    });
  }

  /** Solo se puede borrar un reto sin participaciones; si ya las tiene, la salida es despublicarlo. */
  async remove(coach: AuthenticatedUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.dailyChallenge.findUnique({ where: { id }, select: { id: true, name: true, _count: { select: { enrollments: true } } } });
      if (!current) throw new NotFoundException(NOT_FOUND);
      if (current._count.enrollments > 0) {
        throw new ConflictException('Este reto ya tiene participaciones: no se puede eliminar. Despublícalo para ocultarlo');
      }
      await tx.dailyChallenge.delete({ where: { id } });
      await this.audit.record({ actorId: coach.id, action: 'DAILY_CHALLENGE_DELETED', resource: 'DailyChallenge', resourceId: id, metadata: { name: current.name } }, tx);
    });
  }

  async listForCoach(query: ListDailyChallengesQuery): Promise<ApiList<DailyChallengeCoachSummaryDto>> {
    const where: Prisma.DailyChallengeWhereInput = {};
    if (query.published) where.published = query.published === 'true';
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.dailyChallenge.count({ where }),
      this.prisma.dailyChallenge.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { _count: { select: { days: true } } },
      }),
    ]);
    const counts = rows.length
      ? await this.prisma.dailyChallengeEnrollment.groupBy({ by: ['challengeId', 'status'], where: { challengeId: { in: rows.map((r) => r.id) } }, _count: { _all: true } })
      : [];
    const countOf = (challengeId: string, status: DailyEnrollmentStatus) =>
      counts.find((c) => c.challengeId === challengeId && c.status === status)?._count._all ?? 0;
    return {
      data: rows.map((r) =>
        this.coachSummary(r, r._count.days, {
          active: countOf(r.id, IN_PROGRESS),
          completed: countOf(r.id, COMPLETED),
          total: countOf(r.id, IN_PROGRESS) + countOf(r.id, COMPLETED) + countOf(r.id, ABANDONED),
        }),
      ),
      meta: meta(query.page, query.limit, total),
    };
  }

  private coachSummary(
    c: Prisma.DailyChallengeGetPayload<object>,
    dayCount: number,
    counts: { active: number; completed: number; total: number },
  ): DailyChallengeCoachSummaryDto {
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      coverUrl: coverUrlOf(c),
      coverAssetId: c.coverAssetId,
      published: c.published,
      dayCount,
      activeCount: counts.active,
      completedCount: counts.completed,
      enrollmentCount: counts.total,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async getForCoach(coach: AuthenticatedUser, id: string): Promise<DailyChallengeCoachDetailDto> {
    return this.coachDetail(this.prisma, id, coach.timezone);
  }

  private async coachDetail(db: Db | PrismaService, id: string, _coachTz: string, now: Date = new Date()): Promise<DailyChallengeCoachDetailDto> {
    const c = await db.dailyChallenge.findUnique({
      where: { id },
      include: {
        days: { orderBy: { dayNumber: 'asc' } },
        enrollments: {
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          include: { user: { select: { id: true, firstName: true, lastName: true, timezone: true } }, _count: { select: { completions: true } } },
        },
      },
    });
    if (!c) throw new NotFoundException(NOT_FOUND);
    const dayCount = c.days.length;
    const active = c.enrollments.filter((e) => e.status === IN_PROGRESS).length;
    const completed = c.enrollments.filter((e) => e.status === COMPLETED).length;
    return {
      ...this.coachSummary(c, dayCount, { active, completed, total: c.enrollments.length }),
      days: c.days.map(toDayDto),
      participants: c.enrollments.map((e) => {
        // El día de una participación terminada o abandonada se congela en el momento en que terminó.
        const ref = e.status === IN_PROGRESS ? now : (e.abandonedAt ?? e.completedAt ?? now);
        return {
          enrollmentId: e.id,
          user: { id: e.user.id, firstName: e.user.firstName, lastName: e.user.lastName },
          status: e.status as DailyChallengeCoachDetailDto['participants'][number]['status'],
          startedOn: formatDateOnly(e.startedOn),
          completedDays: e._count.completions,
          currentDay: currentDayOf(e.startedOn, dayCount, e.user.timezone, ref),
          completedAt: e.completedAt ? e.completedAt.toISOString() : null,
        };
      }),
    };
  }

  // ─── Usuaria ─────────────────────────────────────────────────────────

  /**
   * Un reto es visible para la usuaria si está publicado, o si ella tiene una participación en curso
   * o terminada (una despublicación no le quita el reto que ya está haciendo). Nunca ve borradores ajenos.
   */
  private visibleTo(userId: string): Prisma.DailyChallengeWhereInput {
    return {
      OR: [{ published: true }, { enrollments: { some: { userId, status: { in: [IN_PROGRESS, COMPLETED] } } } }],
    };
  }

  async listForUser(user: AuthenticatedUser, query: ListDailyChallengesQuery, now: Date = new Date()): Promise<ApiList<DailyChallengeUserSummaryDto>> {
    // En la lista solo cuentan los publicados y los que la usuaria tiene en curso.
    const where: Prisma.DailyChallengeWhereInput = {
      OR: [{ published: true }, { enrollments: { some: { userId: user.id, status: IN_PROGRESS } } }],
    };
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.dailyChallenge.count({ where }),
      this.prisma.dailyChallenge.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          _count: { select: { days: true } },
          enrollments: { where: { userId: user.id, status: IN_PROGRESS }, include: { _count: { select: { completions: true } } } },
        },
      }),
    ]);
    return {
      data: rows.map((r) => {
        const mine = r.enrollments[0];
        return {
          id: r.id,
          name: r.name,
          description: r.description,
          coverUrl: coverUrlOf(r),
          dayCount: r._count.days,
          my: mine ? toMyEnrollmentSummary(mine, mine._count.completions, r._count.days, user.timezone, now) : null,
        };
      }),
      meta: meta(query.page, query.limit, total),
    };
  }

  async getForUser(user: AuthenticatedUser, id: string, now: Date = new Date()): Promise<DailyChallengeUserDetailDto> {
    return this.userDetail(this.prisma, user, id, now);
  }

  /** Participación que se muestra: la en curso o, si no hay, la última terminada. Las abandonadas no se muestran. */
  private async userDetail(db: Db | PrismaService, user: AuthenticatedUser, id: string, now: Date): Promise<DailyChallengeUserDetailDto> {
    const c = await db.dailyChallenge.findFirst({
      where: { id, ...this.visibleTo(user.id) },
      include: {
        days: { orderBy: { dayNumber: 'asc' } },
        enrollments: {
          where: { userId: user.id, status: { in: [IN_PROGRESS, COMPLETED] } },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          include: { completions: { select: { dayNumber: true } } },
        },
      },
    });
    // Un reto sin publicar no existe para la usuaria (RNF-19).
    if (!c) throw new NotFoundException(NOT_FOUND);
    const dayCount = c.days.length;
    const mine = c.enrollments.find((e) => e.status === IN_PROGRESS) ?? c.enrollments.find((e) => e.status === COMPLETED) ?? null;
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      coverUrl: coverUrlOf(c),
      dayCount,
      days: c.days.map(toDayDto),
      my: mine
        ? toMyEnrollmentDto(
            mine,
            mine.completions.map((x) => x.dayNumber),
            dayCount,
            user.timezone,
            now,
          )
        : null,
    };
  }

  async join(user: AuthenticatedUser, id: string, now: Date = new Date()): Promise<DailyChallengeUserDetailDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Solo se puede empezar un reto publicado (404 si no lo está).
        const challenge = await tx.dailyChallenge.findFirst({ where: { id, published: true }, select: { id: true } });
        if (!challenge) throw new NotFoundException(NOT_FOUND);
        const active = await tx.dailyChallengeEnrollment.findFirst({ where: { userId: user.id, challengeId: id, status: IN_PROGRESS }, select: { id: true } });
        if (active) throw new ConflictException('Ya estás haciendo este reto');

        // Cada intento es una participación nueva: el historial de los anteriores se conserva.
        const enrollment = await tx.dailyChallengeEnrollment.create({
          data: { challengeId: id, userId: user.id, startedOn: parseDateOnly(todayIn(user.timezone, now)) },
        });
        await this.audit.record({ actorId: user.id, action: 'DAILY_CHALLENGE_JOINED', resource: 'DailyChallenge', resourceId: id, metadata: { enrollmentId: enrollment.id } }, tx);
        return this.userDetail(tx, user, id, now);
      });
    } catch (err) {
      // Dos solicitudes simultáneas: el índice único parcial deja pasar solo una.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('Ya estás haciendo este reto');
      throw err;
    }
  }

  async abandon(user: AuthenticatedUser, id: string, now: Date = new Date()): Promise<{ id: string; status: 'ABANDONED' }> {
    return this.prisma.$transaction(async (tx) => {
      const enrollment = await tx.dailyChallengeEnrollment.findFirst({ where: { userId: user.id, challengeId: id, status: IN_PROGRESS }, select: { id: true } });
      if (!enrollment) throw new NotFoundException(NOT_ENROLLED);
      // Si en paralelo se completó, la condición de estado evita pisarlo.
      const res = await tx.dailyChallengeEnrollment.updateMany({ where: { id: enrollment.id, status: IN_PROGRESS }, data: { status: ABANDONED, abandonedAt: now } });
      if (res.count === 0) throw new ConflictException(ALREADY_COMPLETED);
      await this.audit.record({ actorId: user.id, action: 'DAILY_CHALLENGE_ABANDONED', resource: 'DailyChallenge', resourceId: id, metadata: { enrollmentId: enrollment.id } }, tx);
      return { id: enrollment.id, status: 'ABANDONED' as const };
    });
  }

  /**
   * Participación sobre la que se marca: la en curso o, si ya terminó, la última completada
   * (así un doble clic en el último día sigue siendo idempotente). Siempre de la propia usuaria.
   */
  private async findOwnEnrollment(tx: Db, userId: string, challengeId: string) {
    const include = { challenge: { select: { name: true, _count: { select: { days: true } } } } } as const;
    const active = await tx.dailyChallengeEnrollment.findFirst({ where: { userId, challengeId, status: IN_PROGRESS }, include });
    if (active) return active;
    const done = await tx.dailyChallengeEnrollment.findFirst({ where: { userId, challengeId, status: COMPLETED }, orderBy: { createdAt: 'desc' }, include });
    if (!done) throw new NotFoundException(NOT_ENROLLED);
    return done;
  }

  /**
   * Bloquea la fila de la participación hasta el fin de la transacción. Así dos marcas simultáneas
   * se ejecutan una tras otra y la segunda ve lo que la primera ya guardó (sin esto, ninguna de las
   * dos vería el conteo completo y el reto no se cerraría). Devuelve el estado ya bloqueado.
   */
  private async lock(tx: Db, enrollmentId: string): Promise<DailyEnrollmentStatus> {
    const rows = await tx.$queryRaw<Array<{ status: DailyEnrollmentStatus }>>`SELECT "status" FROM "DailyChallengeEnrollment" WHERE "id" = ${enrollmentId} FOR UPDATE`;
    const row = rows[0];
    if (!row) throw new NotFoundException(NOT_ENROLLED);
    return row.status;
  }

  private async myState(tx: Db, enrollmentId: string, dayCount: number, timeZone: string, now: Date): Promise<DailyChallengeMyEnrollmentDto> {
    const e = await tx.dailyChallengeEnrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { completions: { select: { dayNumber: true } } } });
    return toMyEnrollmentDto(e, e.completions.map((c) => c.dayNumber), dayCount, timeZone, now);
  }

  /** Marca un día como hecho. Idempotente. Solo desde el día 1 hasta el día actual (no se adelanta). */
  async markDay(user: AuthenticatedUser, challengeId: string, dayNumber: number, now: Date = new Date()): Promise<DailyChallengeMyEnrollmentDto> {
    return this.prisma.$transaction(async (tx) => {
      const enrollment = await this.findOwnEnrollment(tx, user.id, challengeId);
      const dayCount = enrollment.challenge._count.days;
      if (dayNumber < 1 || dayNumber > dayCount) throw new NotFoundException('Día no encontrado');

      const status = await this.lock(tx, enrollment.id);
      if (status !== IN_PROGRESS) {
        // Reto ya terminado: repetir una marca que ya existe no cambia nada.
        const existing = await tx.dailyChallengeCompletion.findUnique({ where: { enrollmentId_dayNumber: { enrollmentId: enrollment.id, dayNumber } } });
        if (existing && status === COMPLETED) return this.myState(tx, enrollment.id, dayCount, user.timezone, now);
        throw new ConflictException(status === COMPLETED ? ALREADY_COMPLETED : NOT_ENROLLED);
      }

      // La disponibilidad la decide el servidor con la fecha local de la usuaria, nunca la web.
      if (dayNumber > currentDayOf(enrollment.startedOn, dayCount, user.timezone, now)) throw new BadRequestException(DAY_LOCKED);

      await tx.dailyChallengeCompletion.createMany({ data: [{ enrollmentId: enrollment.id, dayNumber, completedAt: now }], skipDuplicates: true });
      const completedDays = await tx.dailyChallengeCompletion.count({ where: { enrollmentId: enrollment.id } });
      if (completedDays >= dayCount) {
        // Solo la transición IN_PROGRESS → COMPLETED notifica; si otra solicitud ya la hizo, count es 0.
        const res = await tx.dailyChallengeEnrollment.updateMany({ where: { id: enrollment.id, status: IN_PROGRESS }, data: { status: COMPLETED, completedAt: now } });
        if (res.count === 1) {
          await this.notifications.notify(
            {
              userId: user.id,
              type: NotificationType.CHALLENGE_COMPLETED,
              title: '¡Completaste el reto!',
              message: `Terminaste "${enrollment.challenge.name}". ¡Felicitaciones!`,
              data: { dailyChallengeId: challengeId, enrollmentId: enrollment.id },
            },
            tx,
          );
          await this.audit.record(
            { actorId: user.id, action: 'DAILY_CHALLENGE_COMPLETED', resource: 'DailyChallenge', resourceId: challengeId, metadata: { enrollmentId: enrollment.id } },
            tx,
          );
        }
      }
      return this.myState(tx, enrollment.id, dayCount, user.timezone, now);
    });
  }

  /** Desmarca un día mientras el reto siga en curso. Idempotente. */
  async unmarkDay(user: AuthenticatedUser, challengeId: string, dayNumber: number, now: Date = new Date()): Promise<DailyChallengeMyEnrollmentDto> {
    return this.prisma.$transaction(async (tx) => {
      const enrollment = await this.findOwnEnrollment(tx, user.id, challengeId);
      const dayCount = enrollment.challenge._count.days;
      if (dayNumber < 1 || dayNumber > dayCount) throw new NotFoundException('Día no encontrado');

      const status = await this.lock(tx, enrollment.id);
      if (status !== IN_PROGRESS) throw new ConflictException(ALREADY_COMPLETED);
      if (dayNumber > currentDayOf(enrollment.startedOn, dayCount, user.timezone, now)) throw new BadRequestException(DAY_LOCKED);

      await tx.dailyChallengeCompletion.deleteMany({ where: { enrollmentId: enrollment.id, dayNumber } });
      return this.myState(tx, enrollment.id, dayCount, user.timezone, now);
    });
  }

  async history(user: AuthenticatedUser): Promise<{ data: DailyChallengeHistoryItemDto[] }> {
    const rows = await this.prisma.dailyChallengeEnrollment.findMany({
      where: { userId: user.id, status: COMPLETED },
      orderBy: [{ completedAt: 'desc' }, { id: 'asc' }],
      take: 200,
      include: { challenge: { select: { name: true, _count: { select: { days: true } } } } },
    });
    return {
      data: rows.map((e) => ({
        enrollmentId: e.id,
        challengeId: e.challengeId,
        name: e.challenge.name,
        startedOn: formatDateOnly(e.startedOn),
        completedAt: (e.completedAt ?? e.createdAt).toISOString(),
        dayCount: e.challenge._count.days,
      })),
    };
  }
}
