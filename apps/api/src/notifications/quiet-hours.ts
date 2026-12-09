import { addDays, utcToZoned, zonedTimeToUtc } from '../common/dates';

/** ¿La hora local HH:mm cae en el horario silencioso [start, end)? Cruza medianoche si start > end; start == end → sin horario silencioso. */
export function isQuietTime(time: string, start: string, end: string): boolean {
  if (start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

/** Próximo fin del horario silencioso (instante UTC) para la zona de la usuaria. Pensado para llamarse cuando ya está en horario silencioso. */
export function nextQuietEnd(now: Date, timeZone: string, start: string, end: string): Date {
  const local = utcToZoned(now, timeZone);
  const crossesMidnight = start > end;
  const endsTomorrow = crossesMidnight && local.time >= start;
  const date = endsTomorrow ? addDays(local.date, 1) : local.date;
  const at = zonedTimeToUtc(date, end, timeZone);
  // Defensa ante cambios de horario: nunca en el pasado.
  return at.getTime() > now.getTime() ? at : new Date(now.getTime() + 60_000);
}
