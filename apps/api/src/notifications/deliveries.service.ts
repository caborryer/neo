import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { ApiList, NotificationDeliveryDto } from '@neo/shared-types';
import type { ListNotificationDeliveriesQuery } from '@neo/validation';
import { PrismaService } from '../database/prisma.service';

/** Bitácora de envíos para la Coach: sin correos, endpoints ni claves; el error ya viene saneado. */
@Injectable()
export class DeliveriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListNotificationDeliveriesQuery): Promise<ApiList<NotificationDeliveryDto>> {
    const where: Prisma.NotificationDeliveryWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.channel) where.channel = query.channel;
    if (query.type) where.type = query.type;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.notificationDelivery.count({ where }),
      this.prisma.notificationDelivery.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { user: { select: { id: true, firstName: true, lastName: true } } },
      }),
    ]);
    return {
      data: rows.map((d) => ({
        id: d.id,
        createdAt: d.createdAt.toISOString(),
        sentAt: d.sentAt ? d.sentAt.toISOString() : null,
        nextAttemptAt: d.nextAttemptAt.toISOString(),
        user: d.user,
        channel: d.channel as NotificationDeliveryDto['channel'],
        type: d.type as NotificationDeliveryDto['type'],
        status: d.status as NotificationDeliveryDto['status'],
        attempts: d.attempts,
        lastError: d.lastError,
      })),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  }
}
