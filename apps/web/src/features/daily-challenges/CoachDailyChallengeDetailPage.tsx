import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { AppBadge } from '@/components/ui/AppBadge';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { ApiError } from '@/services/apiClient';
import { coachRoutes } from '@/app/routes';
import { fmtDay } from '@/features/challenges/labels';
import { coachDailyChallengesApi } from './dailyChallengesApi';
import { EnrollmentBadge, daysLabel, formatDuration } from './labels';

/** C08 · HU-36: información del reto diario, resumen de días y participantes. */
export function CoachDailyChallengeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['coach-daily-challenge', id], queryFn: () => coachDailyChallengesApi.get(id), enabled: !!id });

  const remove = useMutation({
    mutationFn: () => coachDailyChallengesApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['coach-daily-challenges'] });
      queryClient.removeQueries({ queryKey: ['coach-daily-challenge', id] });
      navigate(coachRoutes.dailyChallenges, { replace: true });
    },
    onError: (e) => {
      setConfirmDelete(false);
      setActionError(e instanceof ApiError && e.statusCode < 500 ? e.message : 'No pudimos eliminar el reto. Intenta de nuevo.');
    },
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link to={coachRoutes.dailyChallenges} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Retos diarios
      </Link>
      {isPending ? (
        <AppCard><SkeletonLoader lines={6} /></AppCard>
      ) : error ? (
        error instanceof ApiError && error.statusCode === 404 ? <ErrorState message="No encontramos ese reto." /> : <ErrorState message="No pudimos cargar el reto." onRetry={() => void refetch()} />
      ) : (
        <>
          {data.coverUrl && <img src={data.coverUrl} alt="Portada del reto" className="aspect-[3/1] w-full rounded-neo-card border border-neo-border object-cover" />}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1>{data.name}</h1>
              <p className="mt-1 text-sm text-neo-muted">{daysLabel(data.dayCount)} · {data.activeCount} en curso · {data.completedCount} completaron</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AppBadge tone={data.published ? 'success' : 'neutral'}>{data.published ? 'Publicado' : 'Borrador'}</AppBadge>
              <Link to={coachRoutes.dailyChallengeEdit(data.id)}><AppButton variant="secondary">Editar</AppButton></Link>
              {data.enrollmentCount === 0 && <AppButton variant="danger" onClick={() => setConfirmDelete(true)}>Eliminar</AppButton>}
            </div>
          </div>
          {data.enrollmentCount > 0 && (
            <p className="text-xs text-neo-muted">Este reto ya tiene participaciones, así que no se puede eliminar. Si no quieres que se vea, despublícalo.</p>
          )}
          {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
          {data.description && <AppCard><p className="whitespace-pre-line">{data.description}</p></AppCard>}

          <AppCard>
            <h2 className="mb-3 text-lg">Días del reto</h2>
            <ol className="divide-y divide-neo-border text-sm">
              {data.days.map((d) => (
                <li key={d.dayNumber} className="flex justify-between gap-2 py-2">
                  <span>Día {d.dayNumber} · {d.name}</span>
                  <span className="shrink-0 text-neo-muted">{formatDuration(d.durationSeconds, d.durationNote)}</span>
                </li>
              ))}
            </ol>
          </AppCard>

          <AppCard>
            <h2 className="mb-3 text-lg">Participantes ({data.participants.length})</h2>
            {data.participants.length === 0 ? (
              <EmptyState title="Aún no hay participantes" description={data.published ? 'Cuando una usuaria empiece el reto, verás aquí su avance.' : 'Publica el reto para que las usuarias puedan empezarlo.'} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Participantes del reto</caption>
                  <thead>
                    <tr className="border-b border-neo-border text-xs text-neo-muted">
                      <th scope="col" className="py-2 pr-3 font-medium">Nombre</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Inicio</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Días completados</th>
                      <th scope="col" className="py-2 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neo-border">
                    {data.participants.map((p) => (
                      <tr key={p.enrollmentId}>
                        <td className="py-2 pr-3"><Link to={coachRoutes.user(p.user.id)} className="font-medium hover:underline">{p.user.firstName} {p.user.lastName}</Link></td>
                        <td className="py-2 pr-3">{fmtDay(p.startedOn)}</td>
                        <td className="py-2 pr-3 tabular-nums">{p.completedDays}/{data.dayCount}</td>
                        <td className="py-2"><EnrollmentBadge status={p.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AppCard>

          <Modal open={confirmDelete} title="¿Eliminar el reto?" onClose={() => setConfirmDelete(false)}>
            <p className="text-sm">Se eliminará «{data.name}» con sus {data.dayCount} días. Esta acción no se puede deshacer.</p>
            <div className="mt-4 flex justify-end gap-2">
              <AppButton variant="secondary" onClick={() => setConfirmDelete(false)}>Cancelar</AppButton>
              <AppButton variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Sí, eliminar</AppButton>
            </div>
          </Modal>
        </>
      )}
    </div>
  );
}
