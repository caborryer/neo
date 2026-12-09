import { BACKOFF_MS, BATCH_SIZE, DeliveryWorker } from './delivery.worker';
import { DEFAULT_TEMPLATES } from './default-templates';

const NOW = new Date('2026-12-09T15:00:00Z'); // 10:00 en Bogotá (fuera del horario silencioso)
const QUIET_NOW = new Date('2026-12-09T03:30:00Z'); // 22:30 del 8 de diciembre en Bogotá

const sub = (id: string) => ({ id, endpoint: `https://push.example.com/${id}`, p256dh: 'p', auth: 'a' });
const delivery = (over: object = {}) => ({ id: 'd1', notificationId: 'n1', userId: 'u1', channel: 'PUSH', type: 'WORKOUT_ASSIGNED', dedupeKey: 'n1:PUSH', attempts: 0, ...over });
const userRow = (over: object = {}) => ({
  firstName: 'Ana', email: 'ana@mail.com', role: 'USER', status: 'ACTIVE', timezone: 'America/Bogota',
  notificationPreference: { pushEnabled: true, emailEnabled: true, disabledTypes: [], lastGreetingIndex: null },
  pushSubscriptions: [sub('s1')],
  ...over,
});

function setup(opts: { config?: Record<string, unknown>; vapid?: boolean } = {}) {
  const tx: any = { $queryRaw: jest.fn() };
  const prisma: any = {
    $transaction: jest.fn(async (fn: any) => fn(tx)),
    user: { findUnique: jest.fn().mockResolvedValue(userRow()) },
    notificationSetting: { findUnique: jest.fn().mockResolvedValue({ quietHoursStart: '21:00', quietHoursEnd: '07:00' }) },
    notification: { findUnique: jest.fn().mockResolvedValue({ title: 'Nuevo entrenamiento', message: 'Tienes algo', data: { assignmentId: 'a1' } }) },
    workoutAssignment: { findUnique: jest.fn().mockResolvedValue({ scheduledDate: new Date('2026-12-10T00:00:00Z'), scheduledTime: '07:30', workout: { title: 'Full Body' } }) },
    dailyChallenge: { findUnique: jest.fn() },
    challenge: { findUnique: jest.fn() },
    announcement: { findUnique: jest.fn() },
    pushSubscription: { deleteMany: jest.fn(), updateMany: jest.fn() },
    notificationDelivery: { updateMany: jest.fn(), createMany: jest.fn() },
    notificationPreference: { findUnique: jest.fn().mockResolvedValue({ emailEnabled: true, disabledTypes: [] }) },
  };
  const push: any = { isEnabled: jest.fn().mockReturnValue(opts.vapid !== false), send: jest.fn().mockResolvedValue({ ok: true }) };
  const mail: any = { sendNotification: jest.fn().mockResolvedValue(true) };
  const templates: any = { resolve: jest.fn().mockImplementation(async (type: string) => ((DEFAULT_TEMPLATES as any)[type] ? { ...(DEFAULT_TEMPLATES as any)[type], active: true } : null)) };
  const greetings: any = { nextFor: jest.fn().mockResolvedValue('¡Hola, bonitas!') };
  const registry: any = { addInterval: jest.fn(), doesExist: jest.fn().mockReturnValue(false), deleteInterval: jest.fn() };
  const config: any = { get: (k: string) => ({ WEB_ORIGIN: 'https://neo.example.com', NODE_ENV: 'test', ...opts.config })[k] };
  const worker = new DeliveryWorker(prisma, config, registry, push, mail, templates, greetings);
  /** Prepara el bloqueo (adquirido) y el lote reclamado. */
  const claim = (rows: object[], locked = true) => tx.$queryRaw.mockResolvedValueOnce([{ locked }]).mockResolvedValueOnce(rows);
  const lastUpdate = () => prisma.notificationDelivery.updateMany.mock.calls.at(-1)![0];
  return { worker, prisma, tx, push, mail, templates, greetings, registry, claim, lastUpdate };
}

describe('DeliveryWorker · bloqueo y reclamo (HU-37)', () => {
  it('si otra réplica tiene el bloqueo no reclama ni procesa nada', async () => {
    const { worker, tx, prisma, claim } = setup();
    claim([delivery()], false);
    expect(await worker.runOnce(NOW)).toBe(0);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1); // solo el intento de bloqueo
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.notificationDelivery.updateMany).not.toHaveBeenCalled();
  });

  it('reclama un lote con FOR UPDATE SKIP LOCKED (máx. 50) y arrienda las filas', async () => {
    const { worker, tx, claim } = setup();
    claim([]);
    expect(await worker.runOnce(NOW)).toBe(0);
    const query = tx.$queryRaw.mock.calls[1][0];
    expect(query.sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(query.sql).toContain('LIMIT');
    expect(query.values).toContain(BATCH_SIZE);
    expect(query.sql).toContain('::timestamp');
    expect(query.values).toEqual(expect.arrayContaining(['2026-12-09T15:05:00.000Z', NOW.toISOString()])); // arriendo de 5 min y "ahora"
  });

  it('tick no se solapa consigo mismo y no lanza aunque falle', async () => {
    const { worker, prisma } = setup();
    prisma.$transaction.mockRejectedValue(new Error('db caída https://x.y/z'));
    await expect(worker.tick()).resolves.toBeUndefined();
  });
});

describe('DeliveryWorker · temporizadores', () => {
  it('con NODE_ENV=test o NOTIFICATIONS_WORKER=off no registra temporizadores', () => {
    for (const config of [{ NODE_ENV: 'test' }, { NODE_ENV: 'production', NOTIFICATIONS_WORKER: 'off' }]) {
      const { worker, registry } = setup({ config });
      worker.onApplicationBootstrap();
      expect(registry.addInterval).not.toHaveBeenCalled();
    }
  });

  it('en producción con el worker encendido registra el intervalo y lo retira al cerrar', () => {
    const { worker, registry } = setup({ config: { NODE_ENV: 'production', NOTIFICATIONS_WORKER: 'on' } });
    worker.onApplicationBootstrap();
    expect(registry.addInterval).toHaveBeenCalledWith('notification-deliveries', expect.anything());
    clearInterval(registry.addInterval.mock.calls[0][1]);
    registry.doesExist.mockReturnValue(true);
    worker.onModuleDestroy();
    expect(registry.deleteInterval).toHaveBeenCalledWith('notification-deliveries');
  });
});

describe('DeliveryWorker · push', () => {
  it('éxito: envía a TODAS las suscripciones con el payload, marca SENT y lastSuccessAt', async () => {
    const { worker, prisma, push, claim, lastUpdate } = setup();
    prisma.user.findUnique.mockResolvedValue(userRow({ pushSubscriptions: [sub('s1'), sub('s2')] }));
    claim([delivery()]);
    expect(await worker.runOnce(NOW)).toBe(1);
    expect(push.send).toHaveBeenCalledTimes(2);
    const payload = push.send.mock.calls[0][1];
    expect(payload).toEqual({
      title: 'Nuevo entrenamiento 🏋️‍♀️',
      body: '¡Hola, bonitas! Ana, tienes «Full Body» para el jueves, 10 de diciembre. ¡Vamos con toda, reina bella! 👑',
      url: 'https://neo.example.com/app/workouts/a1',
      tag: 'WORKOUT_ASSIGNED',
      notificationId: 'n1',
    });
    expect(prisma.pushSubscription.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: { in: ['s1', 's2'] } }, data: { lastSuccessAt: expect.any(Date) } });
    expect(lastUpdate()).toMatchObject({ where: { id: 'd1', status: 'PENDING' }, data: { status: 'SENT', sentAt: NOW, attempts: 1, lastError: null } });
  });

  it('usa el saludo que rota por usuaria y guarda su posición vía GreetingsService', async () => {
    const { worker, greetings, claim } = setup();
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(greetings.nextFor).toHaveBeenCalledWith('u1', null);
  });

  it('no pide saludo si la plantilla no lo usa', async () => {
    const { worker, greetings, templates, claim } = setup();
    templates.resolve.mockResolvedValue({ title: 'Hola', body: 'Sin saludo', active: true });
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(greetings.nextFor).not.toHaveBeenCalled();
  });

  it('410/404 borra esa suscripción; si otra recibió el aviso queda SENT', async () => {
    const { worker, prisma, push, claim, lastUpdate } = setup();
    prisma.user.findUnique.mockResolvedValue(userRow({ pushSubscriptions: [sub('vieja'), sub('buena')] }));
    push.send.mockImplementation(async (s: any) => (s.endpoint.endsWith('vieja') ? { ok: false, statusCode: 410, gone: true, error: 'x' } : { ok: true }));
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['vieja'] } } });
    expect(prisma.pushSubscription.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ['buena'] } });
    expect(lastUpdate().data.status).toBe('SENT');
  });

  it('si todas las suscripciones vencieron: se borran, queda SKIPPED y se encola el correo de respaldo', async () => {
    const { worker, prisma, push, claim, lastUpdate } = setup();
    push.send.mockResolvedValue({ ok: false, statusCode: 410, gone: true, error: 'x' });
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(prisma.pushSubscription.deleteMany).toHaveBeenCalled();
    expect(lastUpdate().data.status).toBe('SKIPPED');
    expect(prisma.notificationDelivery.createMany).toHaveBeenCalledWith({
      data: [{ notificationId: 'n1', userId: 'u1', channel: 'EMAIL', type: 'WORKOUT_ASSIGNED', dedupeKey: 'n1:EMAIL' }],
      skipDuplicates: true,
    });
  });

  it.each([
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
  ])('fallo transitorio con %i intentos previos: reintenta con la espera %i del backoff y sin marcar FAILED', async (attempts, next) => {
    const { worker, push, claim, lastUpdate } = setup();
    push.send.mockResolvedValue({ ok: false, statusCode: 503, gone: false, error: 'El servicio de push respondió 503' });
    claim([delivery({ attempts })]);
    await worker.runOnce(NOW);
    const data = lastUpdate().data;
    expect(data.status).toBeUndefined();
    expect(data.attempts).toBe(next);
    expect(data.nextAttemptAt.getTime()).toBe(NOW.getTime() + BACKOFF_MS[attempts]!);
    expect(data.lastError).toBe('El servicio de push respondió 503');
  });

  it('el quinto fallo deja FAILED y encola el respaldo por correo', async () => {
    const { worker, prisma, push, claim, lastUpdate } = setup();
    push.send.mockResolvedValue({ ok: false, statusCode: 500, gone: false, error: 'El servicio de push respondió 500' });
    claim([delivery({ attempts: 4 })]);
    await worker.runOnce(NOW);
    expect(lastUpdate().data).toMatchObject({ status: 'FAILED', attempts: 5 });
    expect(prisma.notificationDelivery.createMany.mock.calls[0][0].data[0].dedupeKey).toBe('n1:EMAIL');
  });

  it('backoff: 1 min, 5 min, 30 min y 2 h', () => {
    expect(BACKOFF_MS).toEqual([60_000, 300_000, 1_800_000, 7_200_000]);
  });

  it('sin suscripciones: SKIPPED y correo de respaldo; sin correo activado no encola nada', async () => {
    const a = setup();
    a.prisma.user.findUnique.mockResolvedValue(userRow({ pushSubscriptions: [] }));
    a.claim([delivery()]);
    await a.worker.runOnce(NOW);
    expect(a.push.send).not.toHaveBeenCalled();
    expect(a.lastUpdate().data).toEqual({ status: 'SKIPPED', lastError: 'Sin suscripciones push' });
    expect(a.prisma.notificationDelivery.createMany.mock.calls[0][0].data[0]).toMatchObject({ channel: 'EMAIL', dedupeKey: 'n1:EMAIL' });

    const b = setup();
    b.prisma.user.findUnique.mockResolvedValue(userRow({ pushSubscriptions: [] }));
    b.prisma.notificationPreference.findUnique.mockResolvedValue({ emailEnabled: false, disabledTypes: [] });
    b.claim([delivery()]);
    await b.worker.runOnce(NOW);
    expect(b.prisma.notificationDelivery.createMany).not.toHaveBeenCalled();
  });

  it('VAPID sin configurar: SKIPPED con "Push no configurado" (y correo de respaldo)', async () => {
    const { worker, prisma, push, claim, lastUpdate } = setup({ vapid: false });
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(push.send).not.toHaveBeenCalled();
    expect(lastUpdate().data).toEqual({ status: 'SKIPPED', lastError: 'Push no configurado' });
    expect(prisma.notificationDelivery.createMany).toHaveBeenCalled();
  });
});

describe('DeliveryWorker · vuelve a comprobar al enviar', () => {
  it.each([
    ['canal apagado', { notificationPreference: { pushEnabled: false, emailEnabled: false, disabledTypes: [], lastGreetingIndex: null } }, 'Canal desactivado por la usuaria'],
    ['tipo apagado', { notificationPreference: { pushEnabled: true, emailEnabled: false, disabledTypes: ['WORKOUT_ASSIGNED'], lastGreetingIndex: null } }, 'Tipo desactivado por la usuaria'],
    ['cuenta suspendida', { status: 'SUSPENDED' }, 'Usuaria inactiva'],
    ['sin preferencias', { notificationPreference: null }, 'Canal desactivado por la usuaria'],
  ])('%s → SKIPPED sin enviar', async (_name, over, reason) => {
    const { worker, push, mail, claim, lastUpdate } = setup();
    const { prisma } = { prisma: (worker as any).prisma };
    prisma.user.findUnique.mockResolvedValue(userRow(over));
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(push.send).not.toHaveBeenCalled();
    expect(mail.sendNotification).not.toHaveBeenCalled();
    expect(lastUpdate().data).toEqual({ status: 'SKIPPED', lastError: reason });
  });

  it('plantilla desactivada por la Coach → SKIPPED', async () => {
    const { worker, templates, push, claim, lastUpdate } = setup();
    templates.resolve.mockResolvedValue({ title: 't', body: 'b', active: false });
    claim([delivery()]);
    await worker.runOnce(NOW);
    expect(push.send).not.toHaveBeenCalled();
    expect(lastUpdate().data).toEqual({ status: 'SKIPPED', lastError: 'Plantilla desactivada' });
  });
});

describe('DeliveryWorker · horario silencioso', () => {
  it('pospone al fin del horario silencioso de SU zona, sin gastar intentos ni enviar', async () => {
    const { worker, push, claim, lastUpdate } = setup();
    claim([delivery({ attempts: 2 })]);
    await worker.runOnce(QUIET_NOW);
    expect(push.send).not.toHaveBeenCalled();
    const data = lastUpdate().data;
    expect(data).toEqual({ nextAttemptAt: new Date('2026-12-09T12:00:00Z') }); // 07:00 en Bogotá; sin attempts ni status
  });

  it('una usuaria en otra zona horaria usa la suya (Madrid a las 16:00Z es 17:00 local: se envía)', async () => {
    const { worker, prisma, push, claim } = setup();
    prisma.user.findUnique.mockResolvedValue(userRow({ timezone: 'Europe/Madrid' }));
    claim([delivery()]);
    await worker.runOnce(new Date('2026-12-09T20:00:00Z')); // 21:00 en Madrid → silencioso
    expect(push.send).not.toHaveBeenCalled();
    claim([delivery()]);
    await worker.runOnce(new Date('2026-12-09T19:59:00Z')); // 20:59 en Madrid → no silencioso
    expect(push.send).toHaveBeenCalled();
  });

  it('la prueba de avisos ignora el horario silencioso y usa un texto de ejemplo', async () => {
    const { worker, push, claim, prisma } = setup();
    claim([delivery({ notificationId: null, type: 'ANNOUNCEMENT', dedupeKey: 'test:u1:2026-12-09T03:30:PUSH' })]);
    await worker.runOnce(QUIET_NOW);
    expect(prisma.notification.findUnique).not.toHaveBeenCalled();
    expect(push.send.mock.calls[0][1]).toMatchObject({ title: 'Prueba de avisos', body: expect.stringContaining('Así se verán tus avisos'), url: 'https://neo.example.com/app/notifications' });
  });
});

describe('DeliveryWorker · correo', () => {
  const emailDelivery = (over: object = {}) => delivery({ channel: 'EMAIL', dedupeKey: 'n1:EMAIL', ...over });

  it('envía por MailService con el mismo texto y marca SENT', async () => {
    const { worker, mail, push, claim, lastUpdate } = setup();
    claim([emailDelivery()]);
    await worker.runOnce(NOW);
    expect(push.send).not.toHaveBeenCalled();
    expect(mail.sendNotification).toHaveBeenCalledWith('ana@mail.com', 'Ana', {
      subject: 'Nuevo entrenamiento 🏋️‍♀️',
      title: 'Nuevo entrenamiento 🏋️‍♀️',
      body: expect.stringContaining('«Full Body»'),
      ctaLabel: 'Abrir Neo',
      link: 'https://neo.example.com/app/workouts/a1',
    });
    expect(lastUpdate().data.status).toBe('SENT');
  });

  it('si el proveedor falla reintenta (sin guardar el correo en el error)', async () => {
    const { worker, mail, claim, lastUpdate } = setup();
    mail.sendNotification.mockResolvedValue(false);
    claim([emailDelivery()]);
    await worker.runOnce(NOW);
    expect(lastUpdate().data).toMatchObject({ attempts: 1, nextAttemptAt: new Date(NOW.getTime() + 60_000) });
    expect(lastUpdate().data.lastError).not.toMatch(/@/);
  });

  it('una excepción inesperada se sanea: sin URLs, correos ni tokens en lastError', async () => {
    const { worker, mail, claim, lastUpdate } = setup();
    mail.sendNotification.mockRejectedValue(new Error('boom ana@mail.com https://push.example.com/abc'));
    claim([emailDelivery()]);
    await worker.runOnce(NOW);
    expect(lastUpdate().data.lastError).toBe('boom [correo] [url]');
  });

  it('los avisos de la Coach (FEEDBACK_RECEIVED) van sin saludo y con su enlace de Coach', async () => {
    const { worker, prisma, mail, claim } = setup();
    prisma.user.findUnique.mockResolvedValue(userRow({ role: 'COACH' }));
    prisma.notification.findUnique.mockResolvedValue({ title: 'Nueva retroalimentación', message: 'Ana dejó su retroalimentación.', data: { sessionId: 's' } });
    claim([emailDelivery({ type: 'FEEDBACK_RECEIVED' })]);
    await worker.runOnce(NOW);
    expect(mail.sendNotification.mock.calls[0][2]).toMatchObject({ title: 'Nueva retroalimentación', body: 'Ana dejó su retroalimentación.', link: 'https://neo.example.com/coach/dashboard' });
  });

  it('un comunicado usa título y mensaje del comunicado completo', async () => {
    const { worker, prisma, mail, claim } = setup();
    prisma.notification.findUnique.mockResolvedValue({ title: 'T', message: 'M', data: { announcementId: 'an1' } });
    prisma.announcement.findUnique.mockResolvedValue({ title: 'Cambio de horario', body: 'Mañana clase a las 6.' });
    claim([emailDelivery({ type: 'ANNOUNCEMENT' })]);
    await worker.runOnce(NOW);
    expect(mail.sendNotification.mock.calls[0][2]).toMatchObject({ title: 'Cambio de horario', body: '¡Hola, bonitas! Mañana clase a las 6.', link: 'https://neo.example.com/app/notifications' });
  });

  it('recordatorio del reto diario: el día viene de data.day y el enlace al reto', async () => {
    const { worker, prisma, mail, claim } = setup();
    prisma.notification.findUnique.mockResolvedValue({ title: 'x', message: 'y', data: { dailyChallengeId: 'dc1', day: 5 } });
    prisma.dailyChallenge.findUnique.mockResolvedValue({ name: 'Plancha 30 días' });
    claim([emailDelivery({ type: 'DAILY_CHALLENGE_REMINDER' })]);
    await worker.runOnce(NOW);
    expect(mail.sendNotification.mock.calls[0][2]).toMatchObject({ body: expect.stringContaining('Hoy es el día 5 de «Plancha 30 días»'), link: 'https://neo.example.com/app/daily-challenges/dc1' });
  });
});
