import { isQuietTime, nextQuietEnd } from './quiet-hours';
import { sanitizeError } from './sanitize';

describe('horario silencioso (HU-37)', () => {
  it('rango que cruza la medianoche: 21:00–07:00', () => {
    for (const t of ['21:00', '23:59', '00:00', '06:59']) expect(isQuietTime(t, '21:00', '07:00')).toBe(true);
    for (const t of ['07:00', '12:00', '20:59']) expect(isQuietTime(t, '21:00', '07:00')).toBe(false);
  });
  it('rango dentro del mismo día y rango vacío', () => {
    expect(isQuietTime('13:30', '13:00', '14:00')).toBe(true);
    expect(isQuietTime('14:00', '13:00', '14:00')).toBe(false);
    expect(isQuietTime('03:00', '08:00', '08:00')).toBe(false);
  });
  it('el fin es la mañana siguiente si ya pasó el inicio, o el mismo día si es de madrugada (zona de la usuaria)', () => {
    // 03:30Z = 22:30 del 8 dic en Bogotá (UTC-5) → termina el 9 a las 07:00 local = 12:00Z
    expect(nextQuietEnd(new Date('2026-12-09T03:30:00Z'), 'America/Bogota', '21:00', '07:00').toISOString()).toBe('2026-12-09T12:00:00.000Z');
    // 09:00Z = 04:00 local del 9 → termina ese mismo día 12:00Z
    expect(nextQuietEnd(new Date('2026-12-09T09:00:00Z'), 'America/Bogota', '21:00', '07:00').toISOString()).toBe('2026-12-09T12:00:00.000Z');
    // Madrid (UTC+1): 23:30 locales → 07:00 local del día siguiente = 06:00Z
    expect(nextQuietEnd(new Date('2026-12-08T22:30:00Z'), 'Europe/Madrid', '21:00', '07:00').toISOString()).toBe('2026-12-09T06:00:00.000Z');
  });
});

describe('sanitizeError', () => {
  it('quita URLs, correos y tokens y limita a 500', () => {
    const out = sanitizeError(new Error('fallo https://fcm.googleapis.com/fcm/send/abc con ana@mail.com y BKey1234567890abcdefghijklmnopqrstuvwxyz'));
    expect(out).toBe('fallo [url] con [correo] y [token]');
    expect(sanitizeError('fallo '.repeat(200))).toHaveLength(500);
    expect(sanitizeError(42)).toBe('Error desconocido');
  });
});
