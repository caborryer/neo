import { Prisma } from '@prisma/client';
import type { PrismaService } from '../database/prisma.service';

/** Claves de bloqueo (arbitrarias pero fijas) para que solo una réplica trabaje a la vez. */
export const LOCK_DELIVERIES = 903_701;
export const LOCK_REMINDERS = 903_702;

/**
 * Ejecuta `fn` solo si esta réplica obtiene el bloqueo consultivo de Postgres; si no, devuelve acquired=false.
 * Se usa el bloqueo de TRANSACCIÓN (pg_try_advisory_xact_lock): con un pool de conexiones, el de sesión podría
 * liberarse en otra conexión distinta de la que lo tomó y quedar colgado. Se libera solo al terminar la transacción.
 */
export async function withAdvisoryLock<T>(
  prisma: Pick<PrismaService, '$transaction'>,
  key: number,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  timeoutMs = 120_000,
): Promise<{ acquired: true; result: T } | { acquired: false }> {
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<Array<{ locked: boolean }>>(Prisma.sql`SELECT pg_try_advisory_xact_lock(${key}) AS locked`);
      if (!rows[0]?.locked) return { acquired: false as const };
      return { acquired: true as const, result: await fn(tx) };
    },
    { timeout: timeoutMs, maxWait: 5_000 },
  );
}
