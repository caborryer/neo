import { describe, expect, it } from 'vitest';
import { createUserSchema, listUsersQuerySchema, setNutritionAccessSchema, updateUserSchema } from './index';

const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;

describe('HU-38 · Nutrición como adicional', () => {
  it('createUserSchema: nutritionEnabled es false por defecto y acepta true', () => {
    const base = { firstName: 'Ana', lastName: 'Ruiz', email: 'ana@mail.com' };
    expect(createUserSchema.parse(base).nutritionEnabled).toBe(false);
    expect(createUserSchema.parse({ ...base, nutritionEnabled: true }).nutritionEnabled).toBe(true);
    expect(createUserSchema.safeParse({ ...base, nutritionEnabled: 'si' }).success).toBe(false);
  });

  it('updateUserSchema no introduce valores por defecto (partial) y no acepta nutritionEnabled', () => {
    expect(updateUserSchema.parse({})).toEqual({});
    expect(updateUserSchema.safeParse({ nutritionEnabled: true }).success).toBe(false);
  });

  it('listUsersQuerySchema acepta nutrition enabled|disabled', () => {
    expect(listUsersQuerySchema.parse({ nutrition: 'enabled' }).nutrition).toBe('enabled');
    expect(listUsersQuerySchema.parse({ nutrition: 'disabled' }).nutrition).toBe('disabled');
    expect(listUsersQuerySchema.parse({}).nutrition).toBeUndefined();
    expect(listUsersQuerySchema.safeParse({ nutrition: 'todas' }).success).toBe(false);
  });

  describe('setNutritionAccessSchema', () => {
    it('acepta usuarias, grupos o ambos', () => {
      expect(setNutritionAccessSchema.safeParse({ enabled: true, userIds: [id(1)] }).success).toBe(true);
      expect(setNutritionAccessSchema.safeParse({ enabled: false, groupIds: [id(2)] }).success).toBe(true);
      expect(setNutritionAccessSchema.safeParse({ enabled: true, userIds: [id(1)], groupIds: [id(2)] }).success).toBe(true);
    });
    it('exige enabled booleano y al menos una usuaria o grupo', () => {
      expect(setNutritionAccessSchema.safeParse({ userIds: [id(1)] }).success).toBe(false);
      expect(setNutritionAccessSchema.safeParse({ enabled: 'true', userIds: [id(1)] }).success).toBe(false);
      expect(setNutritionAccessSchema.safeParse({ enabled: true }).success).toBe(false);
      expect(setNutritionAccessSchema.safeParse({ enabled: true, userIds: [], groupIds: [] }).success).toBe(false);
    });
    it('valida uuids y topes (500 usuarias, 50 grupos)', () => {
      expect(setNutritionAccessSchema.safeParse({ enabled: true, userIds: ['x'] }).success).toBe(false);
      const many = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
      expect(setNutritionAccessSchema.safeParse({ enabled: true, userIds: many(500) }).success).toBe(true);
      expect(setNutritionAccessSchema.safeParse({ enabled: true, userIds: many(501) }).success).toBe(false);
      expect(setNutritionAccessSchema.safeParse({ enabled: true, groupIds: many(50) }).success).toBe(true);
      expect(setNutritionAccessSchema.safeParse({ enabled: true, groupIds: many(51) }).success).toBe(false);
    });
  });
});
