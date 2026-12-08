import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Dumbbell, HeartPulse, Lock, PartyPopper, Timer } from 'lucide-react';
import type { DailyChallengeDayDto, DailyChallengeMyEnrollmentDto, DailyChallengeUserDetailDto } from '@neo/shared-types';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { ApiError } from '@/services/apiClient';
import { userRoutes } from '@/app/routes';
import { cn } from '@/utils/cn';
import { formatDate } from '@/utils/format';
import { fmtDay } from '@/features/challenges/labels';
import { dailyChallengesApi } from './dailyChallengesApi';
import { EnrollmentBadge, HEALTH_NOTE, daysLabel, formatDuration, instructionSteps } from './labels';

type CellState = 'completed' | 'today' | 'pending' | 'locked';

/** Estado visual de un día del calendario. Solo cuenta lo que el servidor devolvió (currentDay, completados). */
export function cellState(day: number, my: DailyChallengeMyEnrollmentDto): CellState {
  if (my.status === 'IN_PROGRESS' && day > my.currentDay) return 'locked';
  if (my.completedDayNumbers.includes(day)) return 'completed';
  if (my.status === 'IN_PROGRESS' && day === my.currentDay) return 'today';
  return 'pending';
}

const CELL_LABEL: Record<CellState, string> = { completed: 'completado', today: 'hoy, pendiente', pending: 'pendiente', locked: 'bloqueado' };

function Calendar({ days, my, selected, onSelect }: { days: DailyChallengeDayDto[]; my: DailyChallengeMyEnrollmentDto; selected: number; onSelect: (day: number) => void }) {
  return (
    <AppCard>
      <h2 className="mb-3 text-lg">Tu calendario de progreso</h2>
      <ul className="grid grid-cols-6 gap-2 md:grid-cols-10">
        {days.map(({ dayNumber: n }) => {
          const state = cellState(n, my);
          const isToday = my.status === 'IN_PROGRESS' && n === my.currentDay;
          const label = state === 'completed' && isToday ? 'hoy, completado' : CELL_LABEL[state];
          return (
            <li key={n}>
              <button
                type="button"
                disabled={state === 'locked'}
                aria-label={`Día ${n}, ${label}`}
                aria-pressed={selected === n}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => onSelect(n)}
                className={cn(
                  'relative flex aspect-square w-full min-h-11 items-center justify-center rounded-neo-button border text-sm tabular-nums',
                  state === 'completed' && 'border-neo-dark bg-neo-dark text-white',
                  state === 'today' && 'border-2 border-neo-dark bg-neo-surface font-bold text-neo-dark',
                  state === 'pending' && 'border-neo-border bg-neo-neutral text-neo-dark',
                  state === 'locked' && 'cursor-not-allowed border-neo-border bg-neo-surface text-neo-muted opacity-60',
                  selected === n && state !== 'locked' && 'ring-2 ring-neo-primary ring-offset-1',
                )}
              >
                <span aria-hidden="true">{n}</span>
                {state === 'completed' && <Check className="absolute right-1 top-1 size-3" aria-hidden="true" />}
                {state === 'locked' && <Lock className="absolute bottom-1 right-1 size-3" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neo-muted" aria-label="Leyenda del calendario">
        <li className="inline-flex items-center gap-1"><Check className="size-3" aria-hidden="true" /> Completado</li>
        <li><strong>Hoy</strong> (borde grueso)</li>
        <li>Pendiente (gris)</li>
        <li className="inline-flex items-center gap-1"><Lock className="size-3" aria-hidden="true" /> Bloqueado</li>
      </ul>
    </AppCard>
  );
}

function DayCard({
  day,
  dayCount,
  isToday,
  done,
  readOnly,
  pending,
  onToggle,
}: {
  day: DailyChallengeDayDto;
  dayCount: number;
  isToday: boolean;
  done: boolean;
  readOnly: boolean;
  pending: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <AppCard>
      <p className="text-xs font-semibold uppercase tracking-wide text-neo-primary-dark">{isToday ? 'Reto de hoy' : `Reto del día ${day.dayNumber}`}</p>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row">
        <div className="flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden rounded-neo-card bg-neo-neutral sm:w-48">
          {day.imageUrl ? (
            <img src={day.imageUrl} alt={`Ilustración de ${day.name}`} className="size-full object-cover" />
          ) : (
            <Dumbbell className="size-10 text-neo-muted" aria-hidden="true" />
          )}
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <p className="text-sm text-neo-muted">Día {day.dayNumber} de {dayCount}</p>
          <h2 className="text-xl">{day.name}</h2>
          <p className="text-sm">{day.description}</p>
          <p className="inline-flex items-center gap-1 text-sm font-semibold"><Timer className="size-4" aria-hidden="true" /> {formatDuration(day.durationSeconds, day.durationNote)}</p>
        </div>
      </div>
      <h3 className="mb-1 mt-4 text-sm">Cómo hacerlo</h3>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {instructionSteps(day.instructions).map((step, i) => <li key={i}>{step}</li>)}
      </ol>
      <div className="mt-4 flex flex-col gap-1 border-t border-neo-border pt-4">
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5 accent-[var(--color-neo-primary)]"
            checked={done}
            disabled={pending || readOnly}
            onChange={(e) => onToggle(e.target.checked)}
          />
          Marcar reto como completado
        </label>
        {done && <p aria-live="polite" className="text-sm font-medium text-neo-green">{isToday ? '¡Hecho por hoy!' : `¡Día ${day.dayNumber} hecho!`}</p>}
      </div>
    </AppCard>
  );
}

function HealthNote() {
  return (
    <p className="flex items-start gap-2 rounded-neo-input bg-neo-pink-light px-3 py-2 text-sm text-neo-primary-dark">
      <HeartPulse className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{HEALTH_NOTE}</span>
    </p>
  );
}

/** U07 · HU-36: detalle de un reto diario con la tarjeta del día, el calendario de progreso y el cierre. */
export function DailyChallengeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const key = ['daily-challenge', id];
  const [selected, setSelected] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  const { data, isPending, error, refetch } = useQuery({ queryKey: key, queryFn: () => dailyChallengesApi.get(id), enabled: !!id });

  const invalidateLists = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['daily-challenges'] }), queryClient.invalidateQueries({ queryKey: ['daily-challenges-history'] })]);
  const errorText = (e: unknown) => (e instanceof ApiError && e.statusCode < 500 ? e.message : 'No pudimos completar la acción. Intenta de nuevo.');

  const join = useMutation({
    mutationFn: () => dailyChallengesApi.join(id),
    onSuccess: async (fresh) => {
      queryClient.setQueryData(key, fresh);
      setSelected(null);
      await invalidateLists();
    },
    onError: (e) => setActionError(errorText(e)),
  });

  const abandon = useMutation({
    mutationFn: () => dailyChallengesApi.abandon(id),
    onSuccess: async () => {
      setConfirmAbandon(false);
      await invalidateLists();
      queryClient.removeQueries({ queryKey: key });
      navigate(userRoutes.challenges, { replace: true });
    },
    onError: (e) => {
      setConfirmAbandon(false);
      setActionError(errorText(e));
    },
  });

  // Marcar / desmarcar con actualización optimista; si el servidor lo rechaza se revierte.
  const toggle = useMutation({
    mutationFn: ({ day, done }: { day: number; done: boolean }) => (done ? dailyChallengesApi.complete(id, day) : dailyChallengesApi.uncomplete(id, day)),
    onMutate: async ({ day, done }) => {
      setActionError(null);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<DailyChallengeUserDetailDto>(key);
      if (previous?.my) {
        const set = new Set(previous.my.completedDayNumbers);
        if (done) set.add(day);
        else set.delete(day);
        const completedDayNumbers = [...set].sort((a, b) => a - b);
        queryClient.setQueryData<DailyChallengeUserDetailDto>(key, {
          ...previous,
          my: { ...previous.my, completedDayNumbers, completedDays: completedDayNumbers.length, percent: Math.round((completedDayNumbers.length / previous.dayCount) * 100) },
        });
      }
      return { previous };
    },
    onError: (e, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(key, ctx.previous);
      setActionError(errorText(e));
    },
    onSettled: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: key }), invalidateLists()]);
    },
  });

  const my = data?.my ?? null;
  const inProgress = my?.status === 'IN_PROGRESS';
  const completed = my?.status === 'COMPLETED';
  const shownDay = data && my ? (selected ?? (inProgress ? my.currentDay : data.dayCount)) : null;
  const day = data && shownDay ? data.days.find((d) => d.dayNumber === shownDay) : undefined;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link to={userRoutes.challenges} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Retos
      </Link>
      {isPending ? (
        <AppCard><SkeletonLoader lines={6} /></AppCard>
      ) : error ? (
        error instanceof ApiError && error.statusCode === 404 ? <ErrorState message="No encontramos ese reto." /> : <ErrorState message="No pudimos cargar el reto." onRetry={() => void refetch()} />
      ) : (
        <>
          {data.coverUrl && <img src={data.coverUrl} alt="" className="aspect-[3/1] w-full rounded-neo-card border border-neo-border object-cover" />}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <EnrollmentBadge status={my ? my.status : 'NONE'} />
              <span className="text-sm text-neo-muted">{daysLabel(data.dayCount)}</span>
            </div>
            <h1>{data.name}</h1>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-sm">
                <span className="tabular-nums">{my?.completedDays ?? 0}/{data.dayCount} días</span>
                <span className="font-semibold tabular-nums">{my?.percent ?? 0}% completado</span>
              </div>
              <ProgressBar value={my?.completedDays ?? 0} max={data.dayCount} label={`Progreso en ${data.name}: ${my?.percent ?? 0}% completado`} />
            </div>
          </div>

          <HealthNote />

          {completed && my && (
            <div role="status" className="flex flex-col items-center gap-2 rounded-neo-card border border-neo-green bg-neo-green-light p-6 text-center">
              <PartyPopper className="size-8 text-neo-green" aria-hidden="true" />
              <h2 className="text-xl">¡Felicitaciones! Completaste los {data.dayCount} días</h2>
              {my.completedAt && <p className="text-sm">Terminaste el reto el {formatDate(my.completedAt)}.</p>}
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <AppButton loading={join.isPending} onClick={() => { setActionError(null); join.mutate(); }}>Volver a empezar</AppButton>
                <Link to={userRoutes.dailyChallengesHistory}><AppButton variant="secondary">Historial de retos completados</AppButton></Link>
              </div>
            </div>
          )}

          {!my && (
            <AppCard>
              {data.description && <p className="mb-4 whitespace-pre-line">{data.description}</p>}
              <AppButton loading={join.isPending} onClick={() => { setActionError(null); join.mutate(); }}>Empezar reto</AppButton>
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-neo-primary-dark">Ver los {data.dayCount} días del reto</summary>
                <ol className="mt-2 divide-y divide-neo-border text-sm">
                  {data.days.map((d) => (
                    <li key={d.dayNumber} className="flex justify-between gap-2 py-2">
                      <span>Día {d.dayNumber} · {d.name}</span>
                      <span className="text-neo-muted">{formatDuration(d.durationSeconds, d.durationNote)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            </AppCard>
          )}

          {my && data.description && !completed && (
            <details className="rounded-neo-card border border-neo-border bg-neo-surface p-4 text-sm">
              <summary className="cursor-pointer font-medium">Acerca de este reto</summary>
              <p className="mt-2 whitespace-pre-line">{data.description}</p>
            </details>
          )}

          {my && day && (
            <DayCard
              day={day}
              dayCount={data.dayCount}
              isToday={inProgress && day.dayNumber === my.currentDay}
              done={my.completedDayNumbers.includes(day.dayNumber)}
              readOnly={!inProgress}
              pending={toggle.isPending}
              onToggle={(done) => toggle.mutate({ day: day.dayNumber, done })}
            />
          )}

          {my && <Calendar days={data.days} my={my} selected={shownDay ?? 0} onSelect={setSelected} />}

          {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}

          {inProgress && (
            <div className="flex justify-end">
              <AppButton variant="ghost" onClick={() => setConfirmAbandon(true)}>Abandonar reto</AppButton>
            </div>
          )}
          {my && (
            <p className="text-xs text-neo-muted">
              Empezaste el {fmtDay(my.startedOn)}. <Link to={userRoutes.dailyChallengesHistory} className="font-medium text-neo-primary-dark hover:underline">Historial de retos completados</Link>
            </p>
          )}

          <Modal open={confirmAbandon} title="¿Abandonar el reto?" onClose={() => setConfirmAbandon(false)}>
            <p className="text-sm">Dejarás de ver tu avance en «{data.name}». Podrás volver a empezarlo desde el día 1 cuando quieras.</p>
            <div className="mt-4 flex justify-end gap-2">
              <AppButton variant="secondary" onClick={() => setConfirmAbandon(false)}>Cancelar</AppButton>
              <AppButton variant="danger" loading={abandon.isPending} onClick={() => abandon.mutate()}>Sí, abandonar</AppButton>
            </div>
          </Modal>
        </>
      )}
    </div>
  );
}
