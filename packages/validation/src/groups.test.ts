import { describe, expect, it } from 'vitest';
import { createGroupSchema, listGroupsQuerySchema, setGroupMembersSchema, updateGroupSchema } from './index';

const UUID = '11111111-1111-4111-8111-111111111111';
const UUID2 = '22222222-2222-4222-8222-222222222222';
const ids = (n: number) => Array.from({ length: n }, (_, i) => `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`);

describe('grupos de usuarias (HU-34)', () => {
  it('crear: recorta textos, userIds opcional y descripción vacía pasa a null', () => {
    const r = createGroupSchema.parse({ name: '  Grupo A  ', objective: ' Correr 5K ', description: '  ' });
    expect(r.name).toBe('Grupo A');
    expect(r.objective).toBe('Correr 5K');
    expect(r.description).toBeNull();
    expect(r.userIds).toEqual([]);
  });

  it('crear: valida largos de nombre, objetivo y descripción', () => {
    const base = { name: 'Grupo', objective: 'Meta' };
    expect(createGroupSchema.safeParse(base).success).toBe(true);
    expect(createGroupSchema.safeParse({ ...base, name: 'A' }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, name: 'x'.repeat(81) }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, objective: '' }).success).toBe(false);
    expect(createGroupSchema.safeParse({ name: 'Grupo' }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, objective: 'x'.repeat(201) }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, description: 'x'.repeat(501) }).success).toBe(false);
  });

  it('crear: deduplica userIds, exige UUID y máximo 100', () => {
    const base = { name: 'Grupo', objective: 'Meta' };
    expect(createGroupSchema.parse({ ...base, userIds: [UUID, UUID, UUID2] }).userIds).toEqual([UUID, UUID2]);
    expect(createGroupSchema.safeParse({ ...base, userIds: ['no'] }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, userIds: ids(100) }).success).toBe(true);
    expect(createGroupSchema.safeParse({ ...base, userIds: ids(101) }).success).toBe(false);
  });

  it('editar: parcial, estricto, no vacío y permite quitar la descripción', () => {
    expect(updateGroupSchema.safeParse({}).success).toBe(false);
    expect(updateGroupSchema.safeParse({ name: 'Nuevo' }).success).toBe(true);
    expect(updateGroupSchema.safeParse({ description: null }).success).toBe(true);
    expect(updateGroupSchema.parse({ description: '' }).description).toBeNull();
    expect(updateGroupSchema.safeParse({ userIds: [UUID] }).success).toBe(false);
    expect(updateGroupSchema.safeParse({ name: 'A' }).success).toBe(false);
  });

  it('integrantes: acepta lista vacía, deduplica y limita a 100', () => {
    expect(setGroupMembersSchema.parse({ userIds: [] }).userIds).toEqual([]);
    expect(setGroupMembersSchema.parse({ userIds: [UUID, UUID] }).userIds).toEqual([UUID]);
    expect(setGroupMembersSchema.safeParse({}).success).toBe(false);
    expect(setGroupMembersSchema.safeParse({ userIds: ids(101) }).success).toBe(false);
  });

  it('listado: pagina con valores por defecto', () => {
    const q = listGroupsQuerySchema.parse({ search: ' ana ' });
    expect(q.page).toBe(1);
    expect(q.search).toBe('ana');
  });
});
