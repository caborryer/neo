import { CheckCircle2, CircleDashed, Play, XCircle } from 'lucide-react';
import type { DailyEnrollmentStatus } from '@neo/shared-types';
import { AppBadge } from '@/components/ui/AppBadge';

/** Nota de salud que la usuaria ve siempre junto a un reto diario. */
export const HEALTH_NOTE = 'Los tiempos son orientativos. Adapta la duración a tu condición, descansa cuando lo necesites y detente si sientes dolor.';

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const daysLabel = (n: number) => plural(n, 'día', 'días');

/** «30 segundos» o «30 segundos cada lado». */
export function formatDuration(seconds: number, note?: string | null): string {
  const base = plural(seconds, 'segundo', 'segundos');
  return note ? `${base} ${note}` : base;
}

/** Las instrucciones vienen como un paso por línea; se aceptan también pasos numerados («1. …»). */
export const instructionSteps = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter(Boolean);

type Shown = DailyEnrollmentStatus | 'NONE';

const STATUS: Record<Shown, { label: string; tone: 'info' | 'success' | 'neutral'; icon: typeof Play }> = {
  IN_PROGRESS: { label: 'En progreso', tone: 'info', icon: CircleDashed },
  COMPLETED: { label: 'Completado', tone: 'success', icon: CheckCircle2 },
  ABANDONED: { label: 'Abandonado', tone: 'neutral', icon: XCircle },
  NONE: { label: 'Sin empezar', tone: 'neutral', icon: Play },
};

/** Texto + icono: el estado nunca depende solo del color (§3.2). */
export function EnrollmentBadge({ status }: { status: Shown }) {
  const v = STATUS[status];
  const Icon = v.icon;
  return <AppBadge tone={v.tone} icon={<Icon className="size-3" aria-hidden="true" />}>{v.label}</AppBadge>;
}
