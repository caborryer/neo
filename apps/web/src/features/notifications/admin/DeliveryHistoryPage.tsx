import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import type { DeliveryStatus, NotificationChannel, NotificationType } from '@neo/shared-types';
import { AppBadge } from '@/components/ui/AppBadge';
import { AppButton } from '@/components/ui/AppButton';
import { AppSelect } from '@/components/ui/AppSelect';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { formatDateTime } from '@/utils/format';
import { adminApi } from './adminApi';
import { CHANNEL_LABELS, STATUS_LABELS, STATUS_TONES, TYPE_LABELS } from './labels';

const opts = (all: string, labels: Record<string, string>) => [{ value: '', label: all }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))];

/** HU-37 · Historial de envíos (bitácora). */
export function DeliveryHistoryPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [type, setType] = useState('');
  const filtered = !!(status || channel || type);

  const q = useQuery({
    queryKey: ['notification-deliveries', page, status, channel, type],
    queryFn: () =>
      adminApi.deliveries.list({
        page,
        limit: 20,
        status: (status || undefined) as DeliveryStatus | undefined,
        channel: (channel || undefined) as NotificationChannel | undefined,
        type: (type || undefined) as NotificationType | undefined,
      }),
    placeholderData: keepPreviousData,
  });
  const onFilter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setPage(1); };
  const meta = q.data?.meta;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <AppSelect label="Estado" value={status} onChange={onFilter(setStatus)} options={opts('Todos', STATUS_LABELS)} />
        <AppSelect label="Canal" value={channel} onChange={onFilter(setChannel)} options={opts('Todos', CHANNEL_LABELS)} />
        <AppSelect label="Tipo" value={type} onChange={onFilter(setType)} options={opts('Todos', TYPE_LABELS)} />
      </div>
      {q.isPending ? <SkeletonLoader lines={6} /> : q.error ? (
        <ErrorState message="No pudimos cargar el historial." onRetry={() => void q.refetch()} />
      ) : q.data.data.length === 0 ? (
        <EmptyState icon={<History className="size-8" aria-hidden="true" />} title={filtered ? 'Sin resultados' : 'Aún no hay envíos'} description={filtered ? 'Prueba con otros filtros.' : 'Cuando se envíen avisos por push o correo, los verás aquí.'} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-neo-card border border-neo-border bg-neo-surface">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Historial de envíos de avisos</caption>
              <thead className="bg-neo-neutral text-xs uppercase text-neo-muted">
                <tr>
                  <th scope="col" className="p-3">Fecha</th><th scope="col" className="p-3">Usuaria</th><th scope="col" className="p-3">Canal</th>
                  <th scope="col" className="p-3">Tipo</th><th scope="col" className="p-3">Estado</th><th scope="col" className="p-3">Intentos</th><th scope="col" className="p-3">Error</th>
                </tr>
              </thead>
              <tbody>
                {q.data.data.map((d) => (
                  <tr key={d.id} className="border-t border-neo-border align-top">
                    <td className="whitespace-nowrap p-3">{formatDateTime(d.createdAt)}</td>
                    <td className="p-3">{d.user.firstName} {d.user.lastName}</td>
                    <td className="p-3">{CHANNEL_LABELS[d.channel]}</td>
                    <td className="p-3">{TYPE_LABELS[d.type]}</td>
                    <td className="p-3"><AppBadge tone={STATUS_TONES[d.status]}>{STATUS_LABELS[d.status]}</AppBadge></td>
                    <td className="p-3">{d.attempts}</td>
                    <td className="max-w-48 p-3"><span className="block truncate" title={d.lastError ?? undefined}>{d.lastError ?? '—'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <AppButton variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</AppButton>
              <span>Página {meta.page} de {meta.totalPages}</span>
              <AppButton variant="secondary" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Siguiente</AppButton>
            </div>
          )}
        </>
      )}
    </div>
  );
}
