import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Trophy } from 'lucide-react';
import { AppCard } from '@/components/ui/AppCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { userRoutes } from '@/app/routes';
import { formatDate } from '@/utils/format';
import { fmtDay } from '@/features/challenges/labels';
import { dailyChallengesApi } from './dailyChallengesApi';
import { daysLabel } from './labels';

/** U07 · HU-36: retos diarios que la usuaria ya completó, del más reciente al más antiguo. */
export function DailyChallengeHistoryPage() {
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['daily-challenges-history'], queryFn: () => dailyChallengesApi.history() });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link to={userRoutes.challenges} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Retos
      </Link>
      <h1>Historial de retos completados</h1>
      {isPending ? (
        <AppCard><SkeletonLoader lines={4} /></AppCard>
      ) : isError ? (
        <ErrorState message="No pudimos cargar tu historial." onRetry={() => void refetch()} />
      ) : data.length === 0 ? (
        <EmptyState
          icon={<Trophy className="size-8" aria-hidden="true" />}
          title="Aún no completas ningún reto diario"
          description="Cuando termines uno, aparecerá aquí."
          action={<Link to={userRoutes.challenges} className="text-sm font-medium text-neo-primary-dark hover:underline">Ver retos</Link>}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {data.map((h) => (
            <li key={h.enrollmentId} className="flex flex-col gap-1 rounded-neo-card border border-neo-border bg-neo-surface p-4 shadow-neo-card">
              <h2 className="text-base"><Link to={userRoutes.dailyChallenge(h.challengeId)} className="hover:underline">{h.name}</Link></h2>
              <p className="text-sm text-neo-muted">{daysLabel(h.dayCount)}</p>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-xs text-neo-muted">Fecha de inicio</dt><dd>{fmtDay(h.startedOn)}</dd></div>
                <div><dt className="text-xs text-neo-muted">Fecha de finalización</dt><dd>{formatDate(h.completedAt)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
