import { describe, expect, it } from 'vitest';
import { createDailyChallengeSchema, dailyChallengeDayParamSchema, listDailyChallengesQuerySchema, updateDailyChallengeSchema } from './index';

const UUID = '11111111-1111-4111-8111-111111111111';
const day = (n: number, over: object = {}) => ({
  dayNumber: n,
  name: `Día ${n}`,
  description: 'Descripción',
  instructions: '1. Alinea el cuerpo.',
  durationSeconds: 30,
  ...over,
});
const days = (n: number) => Array.from({ length: n }, (_, i) => day(i + 1));

describe('retos diarios (HU-36)', () => {
  it('crear: acepta un reto válido, sin publicar por defecto, y limpia textos vacíos', () => {
    const r = createDailyChallengeSchema.parse({ name: '  Plancha  ', description: '  ', coverAssetId: '', days: days(3) });
    expect(r.name).toBe('Plancha');
    expect(r.description).toBeNull();
    expect(r.coverAssetId).toBeNull();
    expect(r.published).toBe(false);
    expect(r.days[0]?.durationNote ?? null).toBeNull();
  });

  it('crear: valida el largo del nombre y de la descripción', () => {
    const base = { name: 'Plancha', days: days(1) };
    expect(createDailyChallengeSchema.safeParse({ ...base, name: 'P' }).success).toBe(false);
    expect(createDailyChallengeSchema.safeParse({ ...base, name: 'x'.repeat(121) }).success).toBe(false);
    expect(createDailyChallengeSchema.safeParse({ ...base, description: 'x'.repeat(2001) }).success).toBe(false);
    expect(createDailyChallengeSchema.safeParse({ ...base, coverAssetId: 'no' }).success).toBe(false);
  });

  it('crear: de 1 a 60 días', () => {
    expect(createDailyChallengeSchema.safeParse({ name: 'Reto', days: [] }).success).toBe(false);
    expect(createDailyChallengeSchema.safeParse({ name: 'Reto', days: days(60) }).success).toBe(true);
    expect(createDailyChallengeSchema.safeParse({ name: 'Reto', days: days(61) }).success).toBe(false);
    expect(createDailyChallengeSchema.safeParse({ name: 'Reto' }).success).toBe(false);
  });

  it('crear: los días deben ser consecutivos desde 1, sin repetir (el orden del arreglo no importa)', () => {
    const ok = (d: object[]) => createDailyChallengeSchema.safeParse({ name: 'Reto', days: d }).success;
    expect(ok([day(2), day(1), day(3)])).toBe(true);
    expect(ok([day(1), day(3)])).toBe(false);
    expect(ok([day(2), day(3)])).toBe(false);
    expect(ok([day(1), day(1)])).toBe(false);
    const r = createDailyChallengeSchema.safeParse({ name: 'Reto', days: [day(1), day(1)] });
    expect(!r.success && r.error.issues[0]?.path).toEqual(['days']);
  });

  it('día: valida largos, duración 5..3600 y nota ≤ 60', () => {
    const ok = (over: object) => createDailyChallengeSchema.safeParse({ name: 'Reto', days: [day(1, over)] });
    expect(ok({}).success).toBe(true);
    expect(ok({ name: '' }).success).toBe(false);
    expect(ok({ name: 'x'.repeat(121) }).success).toBe(false);
    expect(ok({ description: 'x'.repeat(1001) }).success).toBe(false);
    expect(ok({ instructions: 'x'.repeat(2001) }).success).toBe(false);
    expect(ok({ durationSeconds: 4 }).success).toBe(false);
    expect(ok({ durationSeconds: 5 }).success).toBe(true);
    expect(ok({ durationSeconds: 3600 }).success).toBe(true);
    expect(ok({ durationSeconds: 3601 }).success).toBe(false);
    expect(ok({ durationSeconds: 20.5 }).success).toBe(false);
    expect(ok({ durationNote: 'x'.repeat(61) }).success).toBe(false);
    expect(ok({ durationNote: 'cada lado' }).success).toBe(true);
    expect(ok({ imageAssetId: 'no' }).success).toBe(false);
  });

  it('el error de un día lleva la ruta days.N.campo', () => {
    const r = createDailyChallengeSchema.safeParse({ name: 'Reto', days: [day(1), day(2, { name: '' })] });
    expect(!r.success && r.error.issues.some((i) => i.path.join('.') === 'days.1.name')).toBe(true);
  });

  it('editar: parcial, estricto y SIN defaults inyectados', () => {
    expect(updateDailyChallengeSchema.parse({})).toEqual({});
    expect(updateDailyChallengeSchema.parse({ name: 'Nuevo' })).toEqual({ name: 'Nuevo' });
    expect(updateDailyChallengeSchema.parse({ published: true })).toEqual({ published: true });
    expect(updateDailyChallengeSchema.safeParse({ createdById: UUID }).success).toBe(false);
    expect(updateDailyChallengeSchema.safeParse({ days: [day(1), day(3)] }).success).toBe(false);
    expect(updateDailyChallengeSchema.safeParse({ days: days(2) }).success).toBe(true);
  });

  it('listado y parámetro de día', () => {
    expect(listDailyChallengesQuerySchema.parse({}).page).toBe(1);
    expect(listDailyChallengesQuerySchema.safeParse({ published: 'quizá' }).success).toBe(false);
    expect(dailyChallengeDayParamSchema.parse({ dayNumber: '12' }).dayNumber).toBe(12);
    expect(dailyChallengeDayParamSchema.safeParse({ dayNumber: '0' }).success).toBe(false);
    expect(dailyChallengeDayParamSchema.safeParse({ dayNumber: '61' }).success).toBe(false);
  });
});
