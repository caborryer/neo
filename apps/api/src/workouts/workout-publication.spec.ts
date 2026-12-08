import { isWorkoutPublished, notPublishedWhere, publishedWhere, scheduledWhere, workoutPublicationStatus } from './workout-publication';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const before = new Date('2026-12-10T11:59:59.999Z');
const after = new Date('2026-12-10T12:00:00.001Z');

describe('publicación efectiva (HU-35)', () => {
  it('publicada manualmente', () => {
    expect(isWorkoutPublished({ isPublished: true, publishAt: null }, NOW)).toBe(true);
    expect(workoutPublicationStatus({ isPublished: true, publishAt: null }, NOW)).toBe('PUBLISHED');
  });
  it('borrador: sin publicar ni fecha', () => {
    expect(isWorkoutPublished({ isPublished: false, publishAt: null }, NOW)).toBe(false);
    expect(workoutPublicationStatus({ isPublished: false, publishAt: null }, NOW)).toBe('DRAFT');
  });
  it('programada con fecha futura', () => {
    expect(isWorkoutPublished({ isPublished: false, publishAt: after }, NOW)).toBe(false);
    expect(workoutPublicationStatus({ isPublished: false, publishAt: after }, NOW)).toBe('SCHEDULED');
  });
  it('programada cuya fecha ya pasó (o es ahora) cuenta como publicada', () => {
    expect(isWorkoutPublished({ isPublished: false, publishAt: before }, NOW)).toBe(true);
    expect(isWorkoutPublished({ isPublished: false, publishAt: NOW }, NOW)).toBe(true);
    expect(workoutPublicationStatus({ isPublished: false, publishAt: before }, NOW)).toBe('PUBLISHED');
  });
  it('usa la hora actual por defecto', () => {
    expect(isWorkoutPublished({ isPublished: false, publishAt: new Date(Date.now() - 1000) })).toBe(true);
    expect(isWorkoutPublished({ isPublished: false, publishAt: new Date(Date.now() + 60_000) })).toBe(false);
  });
  it('filtros de Prisma', () => {
    expect(publishedWhere(NOW)).toEqual({ OR: [{ isPublished: true }, { publishAt: { lte: NOW } }] });
    expect(notPublishedWhere(NOW)).toEqual({ isPublished: false, OR: [{ publishAt: null }, { publishAt: { gt: NOW } }] });
    expect(scheduledWhere(NOW)).toEqual({ isPublished: false, publishAt: { gt: NOW } });
  });
});
