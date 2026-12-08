import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, History } from 'lucide-react';
import { AppCard } from '@/components/ui/AppCard';
import { ErrorState } from '@/components/ui/ErrorState';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { userRoutes } from '@/app/routes';
import { dailyChallengesApi } from './dailyChallengesApi';
import { daysLabel } from './labels';

/** U07 · HU-36: sección «Retos diarios» dentro de la página de Retos de la usuaria. */
export function DailyChallengesSection() {
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['daily-challenges'], queryFn: () => dailyChallengesApi.list() });

  return (
    <section aria-labelledby="daily-challenges-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="daily-challenges-title" className="text-lg">Retos diarios</h2>
        <Link to={userRoutes.dailyChallengesHistory} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
          <History className="size-4" aria-hidden="true" /> Historial de retos completados
        </Link>
      </div>
      {isPending ? (
        <AppCard><SkeletonLoader lines={3} /></AppCard>
      ) : isError ? (
        <ErrorState message="No pudimos cargar los retos diarios." onRetry={() => void refetch()} />
      ) : data.data.length === 0 ? (
        <p className="rounded-neo-card border border-dashed border-neo-border bg-neo-surface p-4 text-sm text-neo-muted">Aún no hay retos diarios. Cuando tu Coach publique uno, aparecerá aquí.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.data.map((c) => (
            <li key={c.id}>
              <Link to={userRoutes.dailyChallenge(c.id)} className="flex h-full flex-col overflow-hidden rounded-neo-card border border-neo-border bg-neo-surface shadow-neo-card hover:border-neo-primary">
                <div className="flex aspect-[3/1] items-center justify-center bg-neo-neutral">
                  {c.coverUrl ? <img src={c.coverUrl} alt="" className="size-full object-cover" /> : <CalendarCheck className="size-8 text-neo-muted" aria-hidden="true" />}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h3 className="text-base">{c.name}</h3>
                  <p className="text-xs text-neo-muted">{daysLabel(c.dayCount)}</p>
                  {c.my && (
                    <div className="mt-1 flex flex-col gap-1">
                      <div className="flex items-center justify-between text-sm">
                        <span>Día {c.my.currentDay} de {c.dayCount}</span>
                        <span className="tabular-nums">{c.my.percent}%</span>
                      </div>
                      <ProgressBar value={c.my.completedDays} max={c.dayCount} label={`Progreso en ${c.name}: ${c.my.percent}%`} />
                    </div>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
