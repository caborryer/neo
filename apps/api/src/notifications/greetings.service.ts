import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Greeting, Prisma } from '@prisma/client';
import type { GreetingDto } from '@neo/shared-types';
import type { CreateGreetingInput, UpdateGreetingInput } from '@neo/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../database/prisma.service';
import { pickGreeting } from './rendering';

type Db = Prisma.TransactionClient | PrismaService;

const toDto = (g: Greeting): GreetingDto => ({ id: g.id, text: g.text, active: g.active, sortOrder: g.sortOrder, createdAt: g.createdAt.toISOString() });
const ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }, { id: 'asc' as const }];
const LAST_ACTIVE = 'Debe quedar al menos un saludo activo';

/** Saludos de la comunidad ({saludo}). La Coach los administra; deben quedar siempre al menos uno activo. */
@Injectable()
export class GreetingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<GreetingDto[]> {
    return (await this.prisma.greeting.findMany({ orderBy: ORDER })).map(toDto);
  }

  async create(actorId: string, input: CreateGreetingInput): Promise<GreetingDto> {
    return this.prisma.$transaction(async (tx) => {
      let sortOrder = input.sortOrder;
      if (sortOrder === undefined) {
        const max = await tx.greeting.aggregate({ _max: { sortOrder: true } });
        sortOrder = (max._max.sortOrder ?? 0) + 1;
      }
      const created = await tx.greeting.create({ data: { text: input.text, active: input.active, sortOrder } });
      await this.audit.record({ actorId, action: 'GREETING_CREATED', resource: 'Greeting', resourceId: created.id }, tx);
      return toDto(created);
    });
  }

  async update(actorId: string, id: string, input: UpdateGreetingInput): Promise<GreetingDto> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.greeting.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Saludo no encontrado');
      if (input.active === false && current.active) await this.assertAnotherActive(tx, id);
      const updated = await tx.greeting.update({ where: { id }, data: input });
      await this.audit.record({ actorId, action: 'GREETING_UPDATED', resource: 'Greeting', resourceId: id, metadata: { fields: Object.keys(input) } }, tx);
      return toDto(updated);
    });
  }

  /** No se puede borrar el último saludo activo (los avisos quedarían sin saludo). */
  async remove(actorId: string, id: string): Promise<{ deleted: true }> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.greeting.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Saludo no encontrado');
      if (current.active) await this.assertAnotherActive(tx, id);
      await tx.greeting.delete({ where: { id } });
      await this.audit.record({ actorId, action: 'GREETING_DELETED', resource: 'Greeting', resourceId: id }, tx);
    });
    return { deleted: true };
  }

  private async assertAnotherActive(db: Db, exceptId: string) {
    const others = await db.greeting.count({ where: { active: true, id: { not: exceptId } } });
    if (others === 0) throw new BadRequestException(LAST_ACTIVE);
  }

  /** Saludos activos en orden de rotación. */
  activeList(db: Db = this.prisma): Promise<Array<{ id: string; text: string }>> {
    return db.greeting.findMany({ where: { active: true }, orderBy: ORDER, select: { id: true, text: true } });
  }

  /** Siguiente saludo (round-robin) para la usuaria; guarda su posición en lastGreetingIndex. */
  async nextFor(userId: string, lastIndex: number | null): Promise<string> {
    const greetings = await this.activeList();
    const picked = pickGreeting(greetings, lastIndex);
    if (picked.index !== lastIndex && picked.index !== null) {
      await this.prisma.notificationPreference.update({ where: { userId }, data: { lastGreetingIndex: picked.index } });
    }
    return picked.text;
  }
}
