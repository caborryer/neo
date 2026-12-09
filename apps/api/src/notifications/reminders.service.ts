import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { DailyEnrollmentStatus, NotificationType, UserRole, UserStatus, WorkoutAssignmentStatus } from '@prisma/client';
import { formatDateOnly, parseDateOnly, utcToZoned } from '../common/dates';
import { currentDayOf } from '../daily-challenges/daily-challenges.mapper';
import { PrismaService } from '../database/prisma.service';
import { LOCK_REMINDERS, withAdvisoryLock } from './advisory-lock';
import { NotificationsService, type NotifyEntry } from './notifications.service';
import { isQuietTime } from './quiet-hours';
import { DEFAULT_SETTINGS } from './settings.service';
import { sanitizeError } from './sanitize';

export const REMINDERS_INTERVAL_MS = 5 * 60_000;
const LOG_RETENTION_DAYS = 60;

interface Candidate {
  userId: string;
  timezone: string;
  date: string;
  disabled: Set<NotificationType>;
}

/**
 * HU-37: recordatorios programados (cada 5 min, una sola réplica por bloqueo consultivo).
 *
 * Decisión: solo se crean (dentro de la app y por canal externo) para usuarias ACTIVAS que activaron al menos un canal
 * externo y no apagaron ese tipo; sin canal externo el recordatorio solo sería ruido en la campana.
 * Cada recordatorio se emite una vez al día gracias a una marca única en ReminderLog (atómica con la notificación).
 *
 * Costo: una consulta de preferencias + una por tipo de recordatorio para TODAS las candidatas (sin N+1 por usuaria);
 * el bucle posterior solo hace una transacción corta por recordatorio realmente emitido.
 */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RemindersService.name);
  private readonly active: boolean;
  private running = false;
  private static readonly TIMER = 'notification-reminders';

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
    private readonly registry: SchedulerRegistry,
  ) {
    this.active = config.get<string>('NOTIFICATIONS_WORKER') !== 'off' && config.get<string>('NODE_ENV') !== 'test';
  }

  onApplicationBootstrap(): void {
    if (!this.active) return;
    const timer = setInterval(() => void this.tick(), REMINDERS_INTERVAL_MS);
    timer.unref();
    this.registry.addInterval(RemindersService.TIMER, timer);
  }

  onModuleDestroy(): void {
    if (this.registry.doesExist('interval', RemindersService.TIMER)) this.registry.deleteInterval(RemindersService.TIMER);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runOnce();
    } catch (err) {
      this.logger.error(`Falló el ciclo de recordatorios: ${sanitizeError(err)}`);
    } finally {
      this.running = false;
    }
  }

  /** Devuelve cuántos recordatorios emitió (0 si otra réplica tiene el bloqueo). */
  async runOnce(now: Date = new Date()): Promise<number> {
    const res = await withAdvisoryLock(this.prisma, LOCK_REMINDERS, () => this.run(now));
    return res.acquired ? res.result : 0;
  }

  private async run(now: Date): Promise<number> {
    const settings = (await this.prisma.notificationSetting.findUnique({ where: { id: 1 } })) ?? DEFAULT_SETTINGS;
    if (!settings.workoutReminderEnabled && !settings.dailyChallengeReminderEnabled) return 0;

    const prefs = await this.prisma.notificationPreference.findMany({
      where: { OR: [{ pushEnabled: true }, { emailEnabled: true }], user: { role: UserRole.USER, status: UserStatus.ACTIVE } },
      select: { userId: true, reminderTime: true, disabledTypes: true, user: { select: { timezone: true } } },
    });
    // Solo quienes ya pasaron su hora de recordatorio (en su zona) y no están en horario silencioso.
    const candidates: Candidate[] = [];
    for (const p of prefs) {
      const local = utcToZoned(now, p.user.timezone);
      if (local.time < p.reminderTime || isQuietTime(local.time, settings.quietHoursStart, settings.quietHoursEnd)) continue;
      candidates.push({ userId: p.userId, timezone: p.user.timezone, date: local.date, disabled: new Set(p.disabledTypes) });
    }
    if (candidates.length === 0) return 0;

    let emitted = 0;
    if (settings.workoutReminderEnabled) emitted += await this.workoutReminders(candidates.filter((c) => !c.disabled.has(NotificationType.WORKOUT_REMINDER)));
    if (settings.dailyChallengeReminderEnabled) emitted += await this.dailyReminders(candidates.filter((c) => !c.disabled.has(NotificationType.DAILY_CHALLENGE_REMINDER)), now);
    await this.prisma.reminderLog.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - LOG_RETENTION_DAYS * 86_400_000) } } });
    return emitted;
  }

  /** Entrenamiento de HOY (fecha local de la usuaria) aún pendiente: SCHEDULED/IN_PROGRESS y sin sesión completada. */
  private async workoutReminders(candidates: Candidate[]): Promise<number> {
    if (candidates.length === 0) return 0;
    const byUser = new Map(candidates.map((c) => [c.userId, c]));
    const dates = candidates.map((c) => c.date).sort();
    const rows = await this.prisma.workoutAssignment.findMany({
      where: {
        userId: { in: [...byUser.keys()] },
        status: { in: [WorkoutAssignmentStatus.SCHEDULED, WorkoutAssignmentStatus.IN_PROGRESS] },
        scheduledDate: { gte: parseDateOnly(dates[0]!), lte: parseDateOnly(dates[dates.length - 1]!) },
        sessions: { none: { status: WorkoutAssignmentStatus.COMPLETED } },
      },
      orderBy: [{ scheduledTime: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      select: { id: true, userId: true, scheduledDate: true, workout: { select: { title: true } } },
    });
    const first = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const c = byUser.get(r.userId)!;
      if (formatDateOnly(r.scheduledDate) === c.date && !first.has(r.userId)) first.set(r.userId, r);
    }
    let emitted = 0;
    for (const [userId, a] of first) {
      const date = byUser.get(userId)!.date;
      const entry: NotifyEntry = {
        userId,
        type: NotificationType.WORKOUT_REMINDER,
        title: 'Hoy toca entrenar',
        message: `Hoy tienes "${a.workout.title}" pendiente.`,
        data: { assignmentId: a.id, date },
      };
      if (await this.emit(`reminder:WORKOUT:${userId}:${date}`, entry)) emitted++;
    }
    return emitted;
  }

  /** Participaciones en curso cuyo día actual (según la zona de la usuaria) aún no está marcado. */
  private async dailyReminders(candidates: Candidate[], now: Date): Promise<number> {
    if (candidates.length === 0) return 0;
    const byUser = new Map(candidates.map((c) => [c.userId, c]));
    const rows = await this.prisma.dailyChallengeEnrollment.findMany({
      where: { userId: { in: [...byUser.keys()] }, status: DailyEnrollmentStatus.IN_PROGRESS },
      select: {
        id: true,
        userId: true,
        challengeId: true,
        startedOn: true,
        challenge: { select: { name: true, _count: { select: { days: true } } } },
        completions: { select: { dayNumber: true } },
      },
    });
    let emitted = 0;
    for (const e of rows) {
      const c = byUser.get(e.userId)!;
      const day = currentDayOf(e.startedOn, e.challenge._count.days, c.timezone, now);
      if (e.completions.some((x) => x.dayNumber === day)) continue;
      const entry: NotifyEntry = {
        userId: e.userId,
        type: NotificationType.DAILY_CHALLENGE_REMINDER,
        title: 'Reto diario',
        message: `Hoy es el día ${day} de “${e.challenge.name}”.`,
        data: { dailyChallengeId: e.challengeId, enrollmentId: e.id, day },
      };
      if (await this.emit(`reminder:DAILY:${e.id}:${c.date}`, entry)) emitted++;
    }
    return emitted;
  }

  /** Marca + notificación en una misma transacción: si se repite la clave, no hace nada. */
  private emit(key: string, entry: NotifyEntry): Promise<boolean> {
    return this.prisma.$transaction((tx) => this.notifications.notifyOnce(key, entry, tx));
  }
}
