import { RemindersService } from './reminders.service';

const NOW = new Date('2026-12-09T15:00:00Z'); // 10:00 en Bogotá, miércoles 9
const pref = (over: object = {}, tz = 'America/Bogota') => ({ userId: 'u1', reminderTime: '07:00', disabledTypes: [], user: { timezone: tz }, ...over });
const assignment = (over: object = {}) => ({ id: 'a1', userId: 'u1', scheduledDate: new Date('2026-12-09T00:00:00Z'), workout: { title: 'Full Body' }, ...over });
const enrollment = (over: object = {}) => ({
  id: 'e1', userId: 'u1', challengeId: 'dc1', startedOn: new Date('2026-12-07T00:00:00Z'),
  challenge: { name: 'Plancha 30 días', _count: { days: 30 } }, completions: [{ dayNumber: 1 }, { dayNumber: 2 }], ...over,
});

function setup(opts: { settings?: object | null } = {}) {
  const tx: any = { $queryRaw: jest.fn().mockResolvedValue([{ locked: true }]) };
  const seen = new Set<string>();
  const prisma: any = {
    $transaction: jest.fn(async (fn: any) => fn(tx)),
    notificationSetting: { findUnique: jest.fn().mockResolvedValue(opts.settings === undefined ? { workoutReminderEnabled: true, dailyChallengeReminderEnabled: true, quietHoursStart: '21:00', quietHoursEnd: '07:00' } : opts.settings) },
    notificationPreference: { findMany: jest.fn().mockResolvedValue([pref()]) },
    workoutAssignment: { findMany: jest.fn().mockResolvedValue([]) },
    dailyChallengeEnrollment: { findMany: jest.fn().mockResolvedValue([]) },
    reminderLog: { deleteMany: jest.fn() },
  };
  // Imita la marca única de ReminderLog: la segunda vez con la misma clave no crea nada.
  const notifications: any = { notifyOnce: jest.fn(async (key: string) => (seen.has(key) ? false : (seen.add(key), true))) };
  const registry: any = { addInterval: jest.fn(), doesExist: jest.fn(), deleteInterval: jest.fn() };
  const config: any = { get: (k: string) => ({ NODE_ENV: 'test' })[k] };
  return { service: new RemindersService(prisma, notifications, config, registry), prisma, tx, notifications, registry };
}

describe('RemindersService · entrenamiento (HU-37)', () => {
  it('avisa una sola vez por día aunque el ciclo corra varias veces', async () => {
    const { service, prisma, notifications } = setup();
    prisma.workoutAssignment.findMany.mockResolvedValue([assignment()]);
    expect(await service.runOnce(NOW)).toBe(1);
    expect(await service.runOnce(new Date(NOW.getTime() + 5 * 60_000))).toBe(0);
    expect(notifications.notifyOnce).toHaveBeenCalledTimes(2);
    expect(notifications.notifyOnce.mock.calls[0][0]).toBe('reminder:WORKOUT:u1:2026-12-09');
    expect(notifications.notifyOnce.mock.calls[0][1]).toMatchObject({
      userId: 'u1', type: 'WORKOUT_REMINDER', message: 'Hoy tienes "Full Body" pendiente.', data: { assignmentId: 'a1', date: '2026-12-09' },
    });
  });

  it('solo cuenta entrenamientos pendientes (programados/en curso) y sin sesión completada', async () => {
    const { service, prisma } = setup();
    await service.runOnce(NOW);
    expect(prisma.workoutAssignment.findMany.mock.calls[0][0].where).toMatchObject({
      status: { in: ['SCHEDULED', 'IN_PROGRESS'] },
      sessions: { none: { status: 'COMPLETED' } },
    });
  });

  it('un entrenamiento ya completado (no devuelto por la consulta) no genera aviso', async () => {
    const { service, notifications } = setup();
    expect(await service.runOnce(NOW)).toBe(0);
    expect(notifications.notifyOnce).not.toHaveBeenCalled();
  });

  it('no avisa de entrenamientos de otro día (fecha local de la usuaria)', async () => {
    const { service, prisma } = setup();
    prisma.workoutAssignment.findMany.mockResolvedValue([assignment({ scheduledDate: new Date('2026-12-10T00:00:00Z') }), assignment({ id: 'a0', scheduledDate: new Date('2026-12-08T00:00:00Z') })]);
    expect(await service.runOnce(NOW)).toBe(0);
  });

  it('solo desde su hora de recordatorio (en su zona): 06:59 no, 07:00 sí', async () => {
    const { service, prisma } = setup();
    prisma.workoutAssignment.findMany.mockResolvedValue([assignment()]);
    expect(await service.runOnce(new Date('2026-12-09T11:59:00Z'))).toBe(0); // 06:59 local
    expect(await service.runOnce(new Date('2026-12-09T12:00:00Z'))).toBe(1); // 07:00 local
  });

  it('frontera de zona horaria: en Auckland ya es el día siguiente y se usa SU fecha', async () => {
    const { service, prisma, notifications } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([pref({}, 'Pacific/Auckland')]);
    prisma.workoutAssignment.findMany.mockResolvedValue([assignment({ scheduledDate: new Date('2026-12-10T00:00:00Z') })]);
    // 15:00Z = 04:00 del 10 en Auckland (UTC+13): antes de las 07:00 → nada
    expect(await service.runOnce(NOW)).toBe(0);
    // 18:30Z = 07:30 del 10 local: toca el entrenamiento del 10, no el del 9
    expect(await service.runOnce(new Date('2026-12-09T18:30:00Z'))).toBe(1);
    expect(notifications.notifyOnce.mock.calls[0][0]).toBe('reminder:WORKOUT:u1:2026-12-10');
  });

  it('no avisa en horario silencioso aunque ya haya pasado su hora', async () => {
    const { service, prisma } = setup();
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ reminderTime: '20:00' })]);
    prisma.workoutAssignment.findMany.mockResolvedValue([assignment()]);
    expect(await service.runOnce(new Date('2026-12-10T02:30:00Z'))).toBe(0); // 21:30 local del 9
    expect(await service.runOnce(new Date('2026-12-10T01:30:00Z'))).toBe(1); // 20:30 local del 9
  });

  it('solo considera usuarias activas con algún canal externo, y respeta el tipo apagado', async () => {
    const { service, prisma, notifications } = setup();
    await service.runOnce(NOW);
    expect(prisma.notificationPreference.findMany.mock.calls[0][0].where).toMatchObject({
      OR: [{ pushEnabled: true }, { emailEnabled: true }],
      user: { role: 'USER', status: 'ACTIVE' },
    });
    prisma.notificationPreference.findMany.mockResolvedValue([pref({ disabledTypes: ['WORKOUT_REMINDER'] })]);
    prisma.workoutAssignment.findMany.mockClear();
    prisma.workoutAssignment.findMany.mockResolvedValue([assignment()]);
    expect(await service.runOnce(NOW)).toBe(0);
    expect(prisma.workoutAssignment.findMany).not.toHaveBeenCalled();
    expect(notifications.notifyOnce).not.toHaveBeenCalled();
  });

  it('con el recordatorio apagado por la Coach no consulta asignaciones', async () => {
    const { service, prisma } = setup({ settings: { workoutReminderEnabled: false, dailyChallengeReminderEnabled: true, quietHoursStart: '21:00', quietHoursEnd: '07:00' } });
    await service.runOnce(NOW);
    expect(prisma.workoutAssignment.findMany).not.toHaveBeenCalled();
    expect(prisma.dailyChallengeEnrollment.findMany).toHaveBeenCalled();
  });

  it('si ambos recordatorios están apagados no hace nada', async () => {
    const { service, prisma } = setup({ settings: { workoutReminderEnabled: false, dailyChallengeReminderEnabled: false, quietHoursStart: '21:00', quietHoursEnd: '07:00' } });
    expect(await service.runOnce(NOW)).toBe(0);
    expect(prisma.notificationPreference.findMany).not.toHaveBeenCalled();
  });

  it('con otra réplica con el bloqueo no hace nada', async () => {
    const { service, tx, prisma } = setup();
    tx.$queryRaw.mockResolvedValue([{ locked: false }]);
    expect(await service.runOnce(NOW)).toBe(0);
    expect(prisma.notificationSetting.findUnique).not.toHaveBeenCalled();
  });

  it('elimina marcas de más de 60 días', async () => {
    const { service, prisma } = setup();
    await service.runOnce(NOW);
    const cutoff = prisma.reminderLog.deleteMany.mock.calls[0][0].where.createdAt.lt as Date;
    expect(cutoff.toISOString()).toBe('2026-10-10T15:00:00.000Z');
  });
});

describe('RemindersService · reto diario (HU-37)', () => {
  it('avisa del día actual si aún no está marcado, con clave por participación y día', async () => {
    const { service, prisma, notifications } = setup();
    prisma.dailyChallengeEnrollment.findMany.mockResolvedValue([enrollment()]);
    expect(await service.runOnce(NOW)).toBe(1);
    expect(notifications.notifyOnce).toHaveBeenCalledWith(
      'reminder:DAILY:e1:2026-12-09',
      expect.objectContaining({ userId: 'u1', type: 'DAILY_CHALLENGE_REMINDER', data: { dailyChallengeId: 'dc1', enrollmentId: 'e1', day: 3 }, message: 'Hoy es el día 3 de “Plancha 30 días”.' }),
      expect.anything(),
    );
    expect(prisma.dailyChallengeEnrollment.findMany.mock.calls[0][0].where).toMatchObject({ status: 'IN_PROGRESS' });
  });

  it('si el día de hoy ya está completado no avisa', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallengeEnrollment.findMany.mockResolvedValue([enrollment({ completions: [{ dayNumber: 1 }, { dayNumber: 3 }] })]);
    expect(await service.runOnce(NOW)).toBe(0);
  });

  it('el día se calcula con la zona de la usuaria y nunca pasa de N', async () => {
    const { service, prisma, notifications } = setup();
    prisma.dailyChallengeEnrollment.findMany.mockResolvedValue([enrollment({ startedOn: new Date('2026-10-01T00:00:00Z'), challenge: { name: 'R', _count: { days: 7 } }, completions: [] })]);
    await service.runOnce(NOW);
    expect(notifications.notifyOnce.mock.calls[0][1].data.day).toBe(7);
  });

  it('es una vez por día y participación', async () => {
    const { service, prisma } = setup();
    prisma.dailyChallengeEnrollment.findMany.mockResolvedValue([enrollment()]);
    expect(await service.runOnce(NOW)).toBe(1);
    expect(await service.runOnce(new Date(NOW.getTime() + 600_000))).toBe(0);
    expect(await service.runOnce(new Date(NOW.getTime() + 86_400_000))).toBe(1); // al día siguiente toca el día 4
  });
});
