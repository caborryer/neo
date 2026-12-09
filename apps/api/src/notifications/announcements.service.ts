import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma, UserRole, UserStatus } from '@prisma/client';
import type { AnnouncementCreatedDto, AnnouncementDto, AnnouncementSummaryDto, ApiList, DeliveryCountsDto } from '@neo/shared-types';
import { ANNOUNCEMENT_MAX_RECIPIENTS, type CreateAnnouncementInput, type ListAnnouncementsQuery } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from './notifications.service';

const emptyCounts = (): DeliveryCountsDto => ({ sent: 0, failed: 0, pending: 0, skipped: 0 });

/** Comunicados de la Coach: una notificación interna por destinataria (y, según sus preferencias, push/correo). */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Solo usuarias ACTIVAS (rol USER); en grupos, integrantes sin repetir. */
  private async recipients(db: Prisma.TransactionClient, input: CreateAnnouncementInput): Promise<string[]> {
    if (input.audience === 'GROUPS') {
      const groups = await db.userGroup.count({ where: { id: { in: input.groupIds } } });
      if (groups !== input.groupIds.length) throw new BadRequestException('Algún grupo no existe');
    }
    const users = await db.user.findMany({
      where: {
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        ...(input.audience === 'GROUPS' ? { groupMemberships: { some: { groupId: { in: input.groupIds } } } } : {}),
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      // Un tope más: así se detecta que se pasó sin cargar todas.
      take: ANNOUNCEMENT_MAX_RECIPIENTS + 1,
    });
    return [...new Set(users.map((u) => u.id))];
  }

  async create(coach: AuthenticatedUser, input: CreateAnnouncementInput): Promise<AnnouncementCreatedDto> {
    return this.prisma.$transaction(async (tx) => {
      const userIds = await this.recipients(tx, input);
      if (userIds.length === 0) throw new BadRequestException('No hay usuarias activas a quienes enviar el comunicado');
      if (userIds.length > ANNOUNCEMENT_MAX_RECIPIENTS) throw new BadRequestException(`Un comunicado admite máximo ${ANNOUNCEMENT_MAX_RECIPIENTS} destinatarias`);
      const announcement = await tx.announcement.create({
        data: { title: input.title, body: input.body, audience: input.audience, groupIds: input.groupIds, recipientCount: userIds.length, createdById: coach.id },
      });
      await this.notifications.notify(
        userIds.map((userId) => ({ userId, type: NotificationType.ANNOUNCEMENT, title: input.title, message: input.body, data: { announcementId: announcement.id } })),
        tx,
      );
      await this.audit.record(
        { actorId: coach.id, action: 'ANNOUNCEMENT_SENT', resource: 'Announcement', resourceId: announcement.id, metadata: { audience: input.audience, groupIds: input.groupIds, recipientCount: userIds.length } },
        tx,
      );
      return { id: announcement.id, recipientCount: userIds.length };
    });
  }

  async list(query: ListAnnouncementsQuery): Promise<ApiList<AnnouncementSummaryDto>> {
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.announcement.count(),
      this.prisma.announcement.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit }),
    ]);
    const stats = await this.statsFor(rows.map((r) => r.id));
    return {
      data: rows.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        audience: a.audience as AnnouncementSummaryDto['audience'],
        groupIds: a.groupIds,
        recipientCount: a.recipientCount,
        createdAt: a.createdAt.toISOString(),
        deliveries: stats.get(a.id) ?? { PUSH: emptyCounts(), EMAIL: emptyCounts() },
      })),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  }

  /** Envíos por canal y estado de cada comunicado, en una sola consulta agrupada. */
  private async statsFor(ids: string[]): Promise<Map<string, AnnouncementSummaryDto['deliveries']>> {
    const out = new Map<string, AnnouncementSummaryDto['deliveries']>();
    if (ids.length === 0) return out;
    const rows = await this.prisma.$queryRaw<Array<{ announcementId: string; channel: 'PUSH' | 'EMAIL'; status: string; total: number }>>(Prisma.sql`
      SELECT n."data"->>'announcementId' AS "announcementId", d."channel"::text AS "channel", d."status"::text AS "status", COUNT(*)::int AS "total"
      FROM "NotificationDelivery" d
      JOIN "Notification" n ON n."id" = d."notificationId"
      WHERE n."type" = 'ANNOUNCEMENT'::"NotificationType" AND n."data"->>'announcementId' IN (${Prisma.join(ids)})
      GROUP BY 1, 2, 3`);
    for (const r of rows) {
      const entry = out.get(r.announcementId) ?? { PUSH: emptyCounts(), EMAIL: emptyCounts() };
      const key = r.status.toLowerCase() as keyof DeliveryCountsDto;
      if (key in entry[r.channel]) entry[r.channel][key] += r.total;
      out.set(r.announcementId, entry);
    }
    return out;
  }

  /** Solo quien lo recibió puede leerlo completo; para cualquier otra, 404. */
  async getForRecipient(user: AuthenticatedUser, id: string): Promise<AnnouncementDto> {
    const received = await this.prisma.notification.findFirst({
      where: { userId: user.id, type: NotificationType.ANNOUNCEMENT, data: { path: ['announcementId'], equals: id } },
      select: { id: true },
    });
    const announcement = received ? await this.prisma.announcement.findUnique({ where: { id } }) : null;
    if (!announcement) throw new NotFoundException('Comunicado no encontrado');
    return { id: announcement.id, title: announcement.title, body: announcement.body, createdAt: announcement.createdAt.toISOString() };
  }
}
