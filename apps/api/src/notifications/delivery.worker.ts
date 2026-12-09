import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { DeliveryStatus, NotificationChannel, NotificationType, Prisma, UserRole, UserStatus } from '@prisma/client';
import { utcToZoned } from '../common/dates';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { LOCK_DELIVERIES, withAdvisoryLock } from './advisory-lock';
import { routeFor } from './catalog';
import { DEFAULT_SETTINGS } from './settings.service';
import { GreetingsService } from './greetings.service';
import { PushService } from './push.service';
import { isQuietTime, nextQuietEnd } from './quiet-hours';
import { render, type TemplateVars } from './rendering';
import { sanitizeError } from './sanitize';
import { TemplatesService } from './templates.service';

export const WORKER_INTERVAL_MS = 20_000;
export const BATCH_SIZE = 50;
/** Mientras se envía, la fila queda "arrendada" por este tiempo; si el proceso muere, se reintenta después. */
const LEASE_MS = 5 * 60_000;
export const MAX_ATTEMPTS = 5;
/** Espera tras el intento n (1..4); el quinto fallo deja el envío en FAILED. */
export const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000];

export interface ClaimedDelivery {
  id: string;
  notificationId: string | null;
  userId: string;
  channel: NotificationChannel;
  type: NotificationType;
  dedupeKey: string;
  attempts: number;
}

type Outcome =
  | { kind: 'sent' }
  | { kind: 'skipped'; reason: string; fallbackToEmail?: boolean }
  | { kind: 'retry'; error: string }
  | { kind: 'reschedule'; at: Date };

const dateFormat = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * HU-37: entrega los envíos pendientes de la cola (outbox) por Web Push y correo.
 * Cada 20 s una sola réplica (bloqueo consultivo) reclama hasta 50 envíos con FOR UPDATE SKIP LOCKED y los entrega.
 * Para añadir otro canal (p. ej. WhatsApp) se agrega el valor al enum y una rama en `send`.
 */
@Injectable()
export class DeliveryWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DeliveryWorker.name);
  private readonly webOrigin: string;
  private readonly active: boolean;
  private running = false;
  private static readonly TIMER = 'notification-deliveries';

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly registry: SchedulerRegistry,
    private readonly push: PushService,
    private readonly mail: MailService,
    private readonly templates: TemplatesService,
    private readonly greetings: GreetingsService,
  ) {
    this.webOrigin = (config.get<string>('WEB_ORIGIN') ?? 'http://localhost:5173').replace(/\/$/, '');
    this.active = config.get<string>('NOTIFICATIONS_WORKER') !== 'off' && config.get<string>('NODE_ENV') !== 'test';
  }

  onApplicationBootstrap(): void {
    if (!this.active) return;
    const timer = setInterval(() => void this.tick(), WORKER_INTERVAL_MS);
    timer.unref();
    this.registry.addInterval(DeliveryWorker.TIMER, timer);
  }

  onModuleDestroy(): void {
    if (this.registry.doesExist('interval', DeliveryWorker.TIMER)) this.registry.deleteInterval(DeliveryWorker.TIMER);
  }

  /** Un tick nunca se solapa con el anterior en este proceso y nunca lanza (se registra y sigue). */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runOnce();
    } catch (err) {
      this.logger.error(`Falló el ciclo de envíos: ${sanitizeError(err)}`);
    } finally {
      this.running = false;
    }
  }

  /** Reclama un lote y lo procesa. Devuelve cuántos envíos tomó (0 si otra réplica tiene el bloqueo). */
  async runOnce(now: Date = new Date()): Promise<number> {
    const claim = await withAdvisoryLock(this.prisma, LOCK_DELIVERIES, (tx) => this.claim(tx, now));
    if (!claim.acquired) return 0;
    for (const delivery of claim.result) await this.process(delivery, now);
    return claim.result.length;
  }

  private claim(tx: Prisma.TransactionClient, now: Date): Promise<ClaimedDelivery[]> {
    // Se pasan como texto ISO y se castean a timestamp: así la comparación no depende de la zona horaria de la sesión de Postgres.
    const lease = new Date(now.getTime() + LEASE_MS).toISOString();
    const nowIso = now.toISOString();
    return tx.$queryRaw<ClaimedDelivery[]>(Prisma.sql`
      UPDATE "NotificationDelivery" SET "nextAttemptAt" = ${lease}::timestamp
      WHERE "id" IN (
        SELECT "id" FROM "NotificationDelivery"
        WHERE "status" = 'PENDING'::"DeliveryStatus" AND "nextAttemptAt" <= ${nowIso}::timestamp
        ORDER BY "nextAttemptAt" ASC
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id", "notificationId", "userId", "channel", "type", "dedupeKey", "attempts"`);
  }

  private async process(delivery: ClaimedDelivery, now: Date): Promise<void> {
    let outcome: Outcome;
    try {
      outcome = await this.deliver(delivery, now);
    } catch (err) {
      outcome = { kind: 'retry', error: sanitizeError(err) };
    }
    await this.settle(delivery, outcome, now);
  }

  /** Decide y envía un solo aviso. Toda la información de la usuaria se vuelve a leer: las preferencias pueden haber cambiado. */
  private async deliver(delivery: ClaimedDelivery, now: Date): Promise<Outcome> {
    const isTest = delivery.dedupeKey.startsWith('test:');
    const user = await this.prisma.user.findUnique({
      where: { id: delivery.userId },
      select: {
        firstName: true,
        email: true,
        role: true,
        status: true,
        timezone: true,
        notificationPreference: true,
        pushSubscriptions: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
      },
    });
    if (!user || user.status !== UserStatus.ACTIVE) return { kind: 'skipped', reason: 'Usuaria inactiva' };
    const pref = user.notificationPreference;
    const enabled = delivery.channel === NotificationChannel.PUSH ? pref?.pushEnabled : pref?.emailEnabled;
    if (!pref || !enabled) return { kind: 'skipped', reason: 'Canal desactivado por la usuaria' };

    const template = await this.templates.resolve(delivery.type);
    if (!template) return { kind: 'skipped', reason: 'Tipo sin plantilla' };
    if (!isTest) {
      if (pref.disabledTypes.includes(delivery.type)) return { kind: 'skipped', reason: 'Tipo desactivado por la usuaria' };
      if (!template.active) return { kind: 'skipped', reason: 'Plantilla desactivada' };
      // Horario silencioso: se pospone sin gastar un intento. La notificación dentro de la app ya existe.
      const settings = (await this.prisma.notificationSetting.findUnique({ where: { id: 1 } })) ?? DEFAULT_SETTINGS;
      const local = utcToZoned(now, user.timezone);
      if (isQuietTime(local.time, settings.quietHoursStart, settings.quietHoursEnd)) {
        return { kind: 'reschedule', at: nextQuietEnd(now, user.timezone, settings.quietHoursStart, settings.quietHoursEnd) };
      }
    }

    if (delivery.channel === NotificationChannel.PUSH) {
      if (!this.push.isEnabled()) return { kind: 'skipped', reason: 'Push no configurado', fallbackToEmail: true };
      if (user.pushSubscriptions.length === 0) return { kind: 'skipped', reason: 'Sin suscripciones push', fallbackToEmail: true };
    }

    const content = await this.compose(delivery, template, { firstName: user.firstName, role: user.role }, pref, isTest);
    if (delivery.channel === NotificationChannel.PUSH) return this.sendPush(user.pushSubscriptions, delivery, content);
    const ok = await this.mail.sendNotification(user.email, user.firstName, { subject: content.title, title: content.title, body: content.body, ctaLabel: 'Abrir Neo', link: content.url });
    return ok ? { kind: 'sent' } : { kind: 'retry', error: 'El proveedor de correo no aceptó el mensaje' };
  }

  private async sendPush(subs: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>, delivery: ClaimedDelivery, content: Composed): Promise<Outcome> {
    const payload = { title: content.title, body: content.body, url: content.url, tag: delivery.type, notificationId: delivery.notificationId };
    const results = await Promise.all(subs.map(async (s) => ({ sub: s, res: await this.push.send(s, payload) })));
    const gone = results.filter((r) => !r.res.ok && r.res.gone).map((r) => r.sub.id);
    if (gone.length > 0) await this.prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
    const okIds = results.filter((r) => r.res.ok).map((r) => r.sub.id);
    if (okIds.length > 0) {
      await this.prisma.pushSubscription.updateMany({ where: { id: { in: okIds } }, data: { lastSuccessAt: new Date() } });
      return { kind: 'sent' };
    }
    const transient = results.find((r) => !r.res.ok && !r.res.gone);
    if (!transient) return { kind: 'skipped', reason: 'Las suscripciones push ya no están vigentes', fallbackToEmail: true };
    return { kind: 'retry', error: (transient.res as { error: string }).error };
  }

  private async compose(
    delivery: ClaimedDelivery,
    template: { title: string; body: string },
    user: { firstName: string; role: UserRole },
    pref: { lastGreetingIndex: number | null },
    isTest: boolean,
  ): Promise<Composed> {
    const notification = delivery.notificationId
      ? await this.prisma.notification.findUnique({ where: { id: delivery.notificationId }, select: { title: true, message: true, data: true } })
      : null;
    const data = (notification?.data as Record<string, unknown> | null) ?? null;
    const url = `${this.webOrigin}${routeFor(delivery.type, data, user.role)}`;

    // La Coach recibe mensajes de las usuarias: el texto de la plantilla ("de tu Coach") no aplica.
    if (user.role === UserRole.COACH && delivery.type === NotificationType.NEW_MESSAGE && notification) {
      return { ...render({ title: '{titulo}', body: '{mensaje}' }, { titulo: notification.title, mensaje: notification.message }), url };
    }

    const vars: TemplateVars = { nombre: user.firstName, enlace: url };
    if (isTest) {
      vars.titulo = 'Prueba de avisos';
      vars.mensaje = 'Así se verán tus avisos en Neo. ¡Todo funciona!';
    } else if (notification) {
      Object.assign(vars, await this.lookupVars(delivery.type, notification, data));
    }
    if (`${template.title} ${template.body}`.includes('{saludo}')) vars.saludo = await this.greetings.nextFor(delivery.userId, pref.lastGreetingIndex);
    return { ...render(template, vars), url };
  }

  /** Datos que el aviso solo referencia por id (entrenamiento, reto, comunicado). Cada consulta es por clave primaria. */
  private async lookupVars(type: NotificationType, n: { title: string; message: string }, data: Record<string, unknown> | null): Promise<TemplateVars> {
    const str = (v: unknown) => (typeof v === 'string' ? v : null);
    const vars: TemplateVars = { titulo: n.title, mensaje: n.message };
    const assignmentId = str(data?.assignmentId);
    if (assignmentId && type !== NotificationType.NUTRITION_PLAN_ASSIGNED && type !== NotificationType.MEAL_LOG_REVIEWED) {
      const a = await this.prisma.workoutAssignment.findUnique({ where: { id: assignmentId }, select: { scheduledDate: true, scheduledTime: true, workout: { select: { title: true } } } });
      if (a) {
        vars.entrenamiento = a.workout.title;
        vars.fecha = dateFormat.format(a.scheduledDate);
        vars.hora = a.scheduledTime ? ` a las ${a.scheduledTime}` : '';
      }
    }
    const dailyId = str(data?.dailyChallengeId);
    const challengeId = str(data?.challengeId);
    if (dailyId) vars.reto = (await this.prisma.dailyChallenge.findUnique({ where: { id: dailyId }, select: { name: true } }))?.name;
    else if (challengeId) vars.reto = (await this.prisma.challenge.findUnique({ where: { id: challengeId }, select: { name: true } }))?.name;
    if (type === NotificationType.DAILY_CHALLENGE_REMINDER) vars.mensaje = String(data?.day ?? '');
    const announcementId = str(data?.announcementId);
    if (announcementId) {
      const a = await this.prisma.announcement.findUnique({ where: { id: announcementId }, select: { title: true, body: true } });
      if (a) {
        vars.titulo = a.title;
        vars.mensaje = a.body;
      }
    }
    return vars;
  }

  /** Guarda el resultado. Solo actualiza filas aún PENDING (otra réplica o la usuaria pudo cambiarlas). */
  private async settle(delivery: ClaimedDelivery, outcome: Outcome, now: Date): Promise<void> {
    const where = { id: delivery.id, status: DeliveryStatus.PENDING };
    switch (outcome.kind) {
      case 'sent':
        await this.prisma.notificationDelivery.updateMany({ where, data: { status: DeliveryStatus.SENT, sentAt: now, attempts: delivery.attempts + 1, lastError: null } });
        return;
      case 'skipped':
        await this.prisma.notificationDelivery.updateMany({ where, data: { status: DeliveryStatus.SKIPPED, lastError: outcome.reason } });
        if (outcome.fallbackToEmail) await this.enqueueEmailFallback(delivery);
        return;
      case 'reschedule':
        await this.prisma.notificationDelivery.updateMany({ where, data: { nextAttemptAt: outcome.at } });
        return;
      case 'retry': {
        const attempts = delivery.attempts + 1;
        const lastError = sanitizeError(outcome.error);
        if (attempts >= MAX_ATTEMPTS) {
          await this.prisma.notificationDelivery.updateMany({ where, data: { status: DeliveryStatus.FAILED, attempts, lastError } });
          await this.enqueueEmailFallback(delivery);
          return;
        }
        await this.prisma.notificationDelivery.updateMany({ where, data: { attempts, lastError, nextAttemptAt: new Date(now.getTime() + BACKOFF_MS[attempts - 1]!) } });
      }
    }
  }

  /** Respaldo: si el push no pudo salir y la usuaria activó el correo, se encola el correo (una sola vez por aviso). */
  private async enqueueEmailFallback(delivery: ClaimedDelivery): Promise<void> {
    if (delivery.channel !== NotificationChannel.PUSH || !delivery.notificationId) return;
    const pref = await this.prisma.notificationPreference.findUnique({ where: { userId: delivery.userId }, select: { emailEnabled: true, disabledTypes: true } });
    if (!pref?.emailEnabled || pref.disabledTypes.includes(delivery.type)) return;
    await this.prisma.notificationDelivery.createMany({
      data: [{ notificationId: delivery.notificationId, userId: delivery.userId, channel: NotificationChannel.EMAIL, type: delivery.type, dedupeKey: `${delivery.notificationId}:${NotificationChannel.EMAIL}` }],
      skipDuplicates: true,
    });
  }
}

interface Composed {
  title: string;
  body: string;
  url: string;
}
