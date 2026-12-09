import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationChannel, NotificationType, Prisma, WorkoutAssignmentStatus } from '@prisma/client';
import type { ApiList, NotificationDto } from '@neo/shared-types';
import type { ListNotificationsQuery } from '@neo/validation';
import { parseDateOnly, todayIn, weekStartOf } from '../common/dates';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { PrismaService } from '../database/prisma.service';
import { hasDefaultTemplate } from './default-templates';

type Db = Prisma.TransactionClient | PrismaService;

export interface NotifyEntry {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  /** Referencia para navegar al recurso, p. ej. { assignmentId }. Sin datos sensibles. */
  data?: Prisma.InputJsonValue;
}

type Row = Prisma.NotificationGetPayload<object>;

export const toNotificationDto = (n: Row): NotificationDto => ({
  id: n.id,
  type: n.type as NotificationDto['type'],
  title: n.title,
  message: n.message,
  data: (n.data as Record<string, unknown> | null) ?? null,
  readAt: n.readAt ? n.readAt.toISOString() : null,
  createdAt: n.createdAt.toISOString(),
});

/**
 * HU-25: notificaciones internas (dentro de la app). HU-37: además encola envíos por canales externos
 * (Web Push y correo) según las preferencias de cada usuaria; el worker los entrega.
 * Los métodos de creación reciben el cliente de la transacción para que la notificación y sus envíos
 * pendientes queden atómicos con el hecho que los origina.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notify(entries: NotifyEntry | NotifyEntry[], db: Db = this.prisma): Promise<void> {
    const list = Array.isArray(entries) ? entries : [entries];
    if (list.length === 0) return;
    // createManyAndReturn conserva el orden de inserción: el id i corresponde a la entrada i.
    const created = await db.notification.createManyAndReturn({
      data: list.map((e) => ({ userId: e.userId, type: e.type, title: e.title, message: e.message, data: e.data })),
      select: { id: true, userId: true, type: true },
    });
    await this.enqueueDeliveries(created, db);
  }

  /**
   * Encola los envíos externos de notificaciones ya creadas. Una sola lectura de preferencias para todas.
   * - Solo canales que la usuaria activó y tipos que no apagó; la plantilla (si la Coach la desactivó) también cuenta.
   * - Respaldo por correo: solo si activó correo Y (no tiene push activado o no tiene ninguna suscripción en este momento).
   * - La suscripción push se vuelve a comprobar al enviar, no aquí.
   * - `dedupeKey` = `${notificationId}:${canal}`: un reintento de la misma operación no duplica envíos.
   */
  async enqueueDeliveries(created: Array<{ id: string; userId: string; type: NotificationType }>, db: Db = this.prisma): Promise<void> {
    const external = created.filter((n) => hasDefaultTemplate(n.type));
    if (external.length === 0) return;
    const userIds = [...new Set(external.map((n) => n.userId))];
    const prefs = await db.notificationPreference.findMany({
      where: { userId: { in: userIds }, OR: [{ pushEnabled: true }, { emailEnabled: true }] },
      select: { userId: true, pushEnabled: true, emailEnabled: true, disabledTypes: true },
    });
    if (prefs.length === 0) return;
    const prefByUser = new Map(prefs.map((p) => [p.userId, p]));

    const types = [...new Set(external.map((n) => n.type))];
    const inactive = new Set((await db.notificationTemplate.findMany({ where: { type: { in: types }, active: false }, select: { type: true } })).map((t) => t.type));

    const pushUserIds = prefs.filter((p) => p.pushEnabled).map((p) => p.userId);
    const withSubscription = new Set(
      pushUserIds.length === 0 ? [] : (await db.pushSubscription.findMany({ where: { userId: { in: pushUserIds } }, select: { userId: true }, distinct: ['userId'] })).map((s) => s.userId),
    );

    const data: Prisma.NotificationDeliveryCreateManyInput[] = [];
    for (const n of external) {
      const pref = prefByUser.get(n.userId);
      if (!pref || inactive.has(n.type) || pref.disabledTypes.includes(n.type)) continue;
      const base = { notificationId: n.id, userId: n.userId, type: n.type };
      if (pref.pushEnabled) data.push({ ...base, channel: NotificationChannel.PUSH, dedupeKey: `${n.id}:${NotificationChannel.PUSH}` });
      if (pref.emailEnabled && (!pref.pushEnabled || !withSubscription.has(n.userId))) {
        data.push({ ...base, channel: NotificationChannel.EMAIL, dedupeKey: `${n.id}:${NotificationChannel.EMAIL}` });
      }
    }
    if (data.length > 0) await db.notificationDelivery.createMany({ data, skipDuplicates: true });
  }

  /**
   * Crea la notificación solo la primera vez que se usa `key` (marca en ReminderLog, atómica con la notificación
   * si se pasa el cliente de la transacción). Devuelve true si se creó. Sirve para recordatorios diarios y metas semanales.
   */
  async notifyOnce(key: string, entry: NotifyEntry, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.reminderLog.createMany({ data: [{ key }], skipDuplicates: true });
    if (count === 0) return false;
    await this.notify(entry, db);
    return true;
  }

  /**
   * HU-37: avisa una vez por semana cuando la usuaria CRUZA su meta semanal (completadas == meta).
   * Mismo criterio de «completadas» que el dashboard: asignaciones COMPLETED de la semana local (lunes a hoy).
   * Debe llamarse dentro de la transacción que dejó la asignación en COMPLETED.
   */
  async notifyWeeklyGoalIfReached(user: Pick<AuthenticatedUser, 'id' | 'timezone'>, db: Db = this.prisma): Promise<boolean> {
    const me = await db.user.findUnique({ where: { id: user.id }, select: { weeklyGoal: true } });
    if (!me || me.weeklyGoal < 1) return false;
    const today = todayIn(user.timezone);
    const weekStart = weekStartOf(today);
    const done = await db.workoutAssignment.count({
      where: { userId: user.id, status: WorkoutAssignmentStatus.COMPLETED, scheduledDate: { gte: parseDateOnly(weekStart), lte: parseDateOnly(today) } },
    });
    if (done !== me.weeklyGoal) return false;
    return this.notifyOnce(
      `goal:${user.id}:${weekStart}`,
      {
        userId: user.id,
        type: NotificationType.WEEKLY_GOAL_REACHED,
        title: '¡Meta semanal cumplida!',
        message: `Cumpliste tu meta de ${me.weeklyGoal} ${me.weeklyGoal === 1 ? 'entrenamiento' : 'entrenamientos'} esta semana. ¡Felicitaciones!`,
        data: { weekStart },
      },
      db,
    );
  }

  /**
   * Avisa a la Coach de una usuaria. `{name}` en título o mensaje se reemplaza por el nombre de la usuaria.
   * Si la usuaria no tiene Coach asignada no hace nada.
   */
  async notifyCoachOf(userId: string, entry: Omit<NotifyEntry, 'userId'>, db: Db = this.prisma): Promise<void> {
    const user = await db.user.findUnique({ where: { id: userId }, select: { coachId: true, firstName: true, lastName: true } });
    if (!user?.coachId) return;
    const name = `${user.firstName} ${user.lastName}`.trim();
    await this.notify(
      { ...entry, userId: user.coachId, title: entry.title.replace('{name}', name), message: entry.message.replace('{name}', name) },
      db,
    );
  }

  async list(user: AuthenticatedUser, query: ListNotificationsQuery): Promise<ApiList<NotificationDto>> {
    const where: Prisma.NotificationWhereInput = { userId: user.id };
    if (query.unread === 'true') where.readAt = null;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    return {
      data: rows.map(toNotificationDto),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  }

  async unreadCount(userId: string): Promise<{ count: number }> {
    return { count: await this.prisma.notification.count({ where: { userId, readAt: null } }) };
  }

  /** Solo las propias: una ajena responde 404 (RNF-19). Marcar una ya leída no la modifica. */
  async markRead(user: AuthenticatedUser, id: string): Promise<NotificationDto> {
    const current = await this.prisma.notification.findFirst({ where: { id, userId: user.id } });
    if (!current) throw new NotFoundException('Notificación no encontrada');
    if (current.readAt) return toNotificationDto(current);
    const updated = await this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
    return toNotificationDto(updated);
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const res = await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: res.count };
  }
}
