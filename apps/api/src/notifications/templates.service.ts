import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import type { NotificationTemplateDto, NotificationTemplatePreviewDto } from '@neo/shared-types';
import type { UpdateNotificationTemplateInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../database/prisma.service';
import { TEMPLATE_LABELS, TYPE_VARIABLES } from './catalog';
import { DEFAULT_TEMPLATES, hasDefaultTemplate } from './default-templates';
import { render, type TemplateVars } from './rendering';

export interface ResolvedTemplate {
  title: string;
  body: string;
  active: boolean;
}

/** Valores de ejemplo para la vista previa de la Coach. */
const SAMPLE_VARS: TemplateVars = {
  nombre: 'Ana',
  entrenamiento: 'Fuerza tren inferior',
  fecha: 'lunes, 8 de diciembre',
  hora: ' a las 07:00',
  reto: 'Plancha abdominal 30 días',
  titulo: 'Título del comunicado',
  mensaje: 'Este es un mensaje de ejemplo.',
  enlace: 'https://neo.example.com/app/notifications',
};

const NOT_FOUND = 'Ese tipo de aviso no tiene plantilla';

@Injectable()
export class TemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Plantilla vigente: la de la Coach si existe; si no, la del código. null si el tipo no sale por canales externos. */
  async resolve(type: NotificationType): Promise<ResolvedTemplate | null> {
    const base = DEFAULT_TEMPLATES[type];
    if (!base) return null;
    const row = await this.prisma.notificationTemplate.findUnique({ where: { type } });
    return row ? { title: row.title, body: row.body, active: row.active } : { ...base, active: true };
  }

  async list(): Promise<NotificationTemplateDto[]> {
    const rows = await this.prisma.notificationTemplate.findMany();
    const byType = new Map(rows.map((r) => [r.type, r]));
    return (Object.keys(DEFAULT_TEMPLATES) as NotificationType[]).map((type) => this.toDto(type, byType.get(type)));
  }

  async update(actorId: string, type: NotificationType, input: UpdateNotificationTemplateInput): Promise<NotificationTemplateDto> {
    if (!hasDefaultTemplate(type)) throw new NotFoundException(NOT_FOUND);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.notificationTemplate.upsert({
        where: { type },
        create: { type, title: input.title, body: input.body, active: input.active, updatedById: actorId },
        update: { title: input.title, body: input.body, active: input.active, updatedById: actorId },
      });
      await this.audit.record({ actorId, action: 'NOTIFICATION_TEMPLATE_UPDATED', resource: 'NotificationTemplate', resourceId: type, metadata: { active: input.active } }, tx);
      return this.toDto(type, row);
    });
  }

  /** Vuelve a los textos por defecto (borra la fila). */
  async reset(actorId: string, type: NotificationType): Promise<NotificationTemplateDto> {
    if (!hasDefaultTemplate(type)) throw new NotFoundException(NOT_FOUND);
    return this.prisma.$transaction(async (tx) => {
      await tx.notificationTemplate.deleteMany({ where: { type } });
      await this.audit.record({ actorId, action: 'NOTIFICATION_TEMPLATE_RESET', resource: 'NotificationTemplate', resourceId: type }, tx);
      return this.toDto(type, undefined);
    });
  }

  /** Vista previa con datos de ejemplo de la plantilla vigente (aunque esté desactivada). */
  async preview(type: NotificationType): Promise<NotificationTemplatePreviewDto> {
    const tpl = await this.resolve(type);
    if (!tpl) throw new NotFoundException(NOT_FOUND);
    const greeting = (await this.prisma.greeting.findFirst({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { text: true } }))?.text ?? '¡Hola, bonitas!';
    const mensaje = type === NotificationType.DAILY_CHALLENGE_REMINDER ? '5' : SAMPLE_VARS.mensaje;
    return render(tpl, { ...SAMPLE_VARS, saludo: greeting, mensaje });
  }

  private toDto(type: NotificationType, row: { title: string; body: string; active: boolean; updatedAt: Date } | undefined): NotificationTemplateDto {
    const def = DEFAULT_TEMPLATES[type]!;
    return {
      type: type as NotificationTemplateDto['type'],
      label: TEMPLATE_LABELS[type] ?? type,
      title: row?.title ?? def.title,
      body: row?.body ?? def.body,
      active: row?.active ?? true,
      defaultTitle: def.title,
      defaultBody: def.body,
      customized: Boolean(row),
      variables: (TYPE_VARIABLES[type] ?? []).map((v) => `{${v}}`),
      updatedAt: row ? row.updatedAt.toISOString() : null,
    };
  }
}
