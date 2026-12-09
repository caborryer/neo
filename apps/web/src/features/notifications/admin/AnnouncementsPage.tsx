import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import type { AnnouncementAudience, AnnouncementSummaryDto, DeliveryCountsDto } from '@neo/shared-types';
import { createAnnouncementSchema } from '@neo/validation';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { groupsApi } from '@/features/groups/groupsApi';
import { formatDateTime } from '@/utils/format';
import { zodFormResolver } from '@/utils/zodFormResolver';
import { adminApi } from './adminApi';
import { errMessage } from './labels';

interface Form {
  title: string;
  body: string;
  audience: `${AnnouncementAudience}`;
  groupIds: string[];
}
const BODY_MAX = 1000;
const TITLE_MAX = 80;

const stats = (c: DeliveryCountsDto) => `${c.sent} enviados · ${c.failed} fallidos · ${c.pending} pendientes`;

function AnnouncementRow({ a, groupNames }: { a: AnnouncementSummaryDto; groupNames: Map<string, string> }) {
  const audience = a.audience === 'ALL' ? 'Todas las usuarias activas' : `Grupos: ${a.groupIds.map((id) => groupNames.get(id) ?? 'Grupo eliminado').join(', ')}`;
  return (
    <li className="rounded-neo-card border border-neo-border bg-neo-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="font-medium">{a.title}</h4>
        <time dateTime={a.createdAt} className="text-xs text-neo-muted">{formatDateTime(a.createdAt)}</time>
      </div>
      <p className="mt-1 line-clamp-2 text-sm text-neo-muted">{a.body}</p>
      <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
        <div><dt className="inline font-semibold">Destinatarias: </dt><dd className="inline">{audience} ({a.recipientCount})</dd></div>
        <div><dt className="inline font-semibold">Push: </dt><dd className="inline">{stats(a.deliveries.PUSH)}</dd></div>
        <div><dt className="inline font-semibold">Correo: </dt><dd className="inline">{stats(a.deliveries.EMAIL)}</dd></div>
      </dl>
    </li>
  );
}

/** HU-37 · Comunicados: redactar y enviar, más los enviados con sus estadísticas. */
export function AnnouncementsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<Form | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const groups = useQuery({ queryKey: ['groups', 'all-for-announcements'], queryFn: () => groupsApi.list({ page: 1, limit: 100 }) });
  const list = useQuery({ queryKey: ['announcements', page], queryFn: () => adminApi.announcements.list(page), placeholderData: keepPreviousData });

  const {
    register, handleSubmit, watch, setValue, reset,
    formState: { errors },
  } = useForm<Form>({ defaultValues: { title: '', body: '', audience: 'ALL', groupIds: [] }, resolver: zodFormResolver<Form>(createAnnouncementSchema) });
  const v = watch();

  const send = useMutation({
    mutationFn: (f: Form) => adminApi.announcements.create({ title: f.title.trim(), body: f.body.trim(), audience: f.audience as AnnouncementAudience, groupIds: f.audience === 'ALL' ? [] : f.groupIds }),
    onSuccess: (r) => {
      setConfirm(null);
      reset();
      setPage(1);
      void qc.invalidateQueries({ queryKey: ['announcements'] });
      setResult({ ok: true, text: `Comunicado enviado a ${r.recipientCount} ${r.recipientCount === 1 ? 'usuaria' : 'usuarias'}.` });
    },
    onError: (e) => {
      setConfirm(null);
      setResult({ ok: false, text: errMessage(e, 'No pudimos enviar el comunicado. Intenta de nuevo.') });
    },
  });

  const groupNames = new Map((groups.data?.data ?? []).map((g) => [g.id, g.name]));
  const toggleGroup = (id: string, on: boolean) =>
    setValue('groupIds', on ? [...v.groupIds, id] : v.groupIds.filter((g) => g !== id), { shouldValidate: true });
  const meta = list.data?.meta;

  return (
    <div className="flex flex-col gap-4">
      <AppCard title="Nuevo comunicado">
        <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((f) => { setResult(null); setConfirm(f); })}>
          <AppInput label="Título" maxLength={TITLE_MAX} hint={`${v.title.length}/${TITLE_MAX}`} error={errors.title?.message} {...register('title')} />
          <div className="flex flex-col gap-1">
            <label htmlFor="ann-body" className="text-sm font-medium">Mensaje</label>
            <textarea
              id="ann-body"
              rows={5}
              maxLength={BODY_MAX}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby="ann-body-count"
              className="rounded-neo-input border border-neo-border bg-neo-surface p-3 text-sm"
              {...register('body')}
            />
            <p id="ann-body-count" className="text-xs text-neo-muted">{v.body.length}/{BODY_MAX}</p>
            {errors.body && <p role="alert" className="text-xs text-red-700">{errors.body.message}</p>}
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-medium">Destinatarias</legend>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" value="ALL" className="size-5" {...register('audience')} /> Todas las usuarias activas</label>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" value="GROUPS" className="size-5" {...register('audience')} /> Grupos</label>
            {v.audience === 'GROUPS' && (
              <div className="ml-7 flex flex-col">
                {groups.isPending ? <SkeletonLoader lines={2} /> : groups.error ? (
                  <ErrorState message="No pudimos cargar tus grupos." onRetry={() => void groups.refetch()} />
                ) : groups.data.data.length === 0 ? (
                  <p className="text-sm text-neo-muted">Aún no tienes grupos. Créalos en Usuarias → Grupos.</p>
                ) : (
                  groups.data.data.map((g) => (
                    <label key={g.id} className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-5" checked={v.groupIds.includes(g.id)} onChange={(e) => toggleGroup(g.id, e.target.checked)} />
                      {g.name} <span className="text-neo-muted">· {g.memberCount} {g.memberCount === 1 ? 'integrante' : 'integrantes'}</span>
                    </label>
                  ))
                )}
                {errors.groupIds && <p role="alert" className="text-xs text-red-700">{errors.groupIds.message as string}</p>}
              </div>
            )}
          </fieldset>

          <div aria-label="Vista previa" role="group" className="rounded-neo-card border border-dashed border-neo-border bg-neo-neutral/40 p-3">
            <p className="mb-1 text-xs font-semibold uppercase text-neo-muted">Vista previa</p>
            <p className="text-xs text-neo-muted">Hola, Ana (el saludo cambia según tus saludos activos)</p>
            <p className="font-semibold">{v.title || 'Título del comunicado'}</p>
            <p className="whitespace-pre-line text-sm">{v.body || 'Aquí verás tu mensaje.'}</p>
          </div>

          <div>
            <AppButton type="submit"><Megaphone className="size-4" aria-hidden="true" /> Revisar y enviar</AppButton>
          </div>
        </form>
        {result && <p role={result.ok ? 'status' : 'alert'} className={`mt-3 text-sm ${result.ok ? 'text-neo-green' : 'text-red-700'}`}>{result.text}</p>}
      </AppCard>

      <Modal open={!!confirm} title="¿Enviar este comunicado?" onClose={() => (send.isPending ? undefined : setConfirm(null))}>
        {confirm && (
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              {confirm.audience === 'ALL'
                ? 'Se enviará a todas las usuarias activas.'
                : `Se enviará a las integrantes de los grupos seleccionados (${confirm.groupIds.length}).`}
            </p>
            <p className="text-sm text-neo-muted">Lo recibirán en su bandeja y, según sus preferencias, por push o correo. No se puede deshacer.</p>
            <div className="flex justify-end gap-2">
              <AppButton variant="secondary" disabled={send.isPending} onClick={() => setConfirm(null)}>Cancelar</AppButton>
              <AppButton loading={send.isPending} onClick={() => send.mutate(confirm)}>Enviar comunicado</AppButton>
            </div>
          </div>
        )}
      </Modal>

      <section aria-labelledby="sent-heading" className="flex flex-col gap-3">
        <h2 id="sent-heading" className="text-lg font-semibold">Comunicados enviados</h2>
        {list.isPending ? <SkeletonLoader lines={4} /> : list.error ? (
          <ErrorState message="No pudimos cargar los comunicados." onRetry={() => void list.refetch()} />
        ) : list.data.data.length === 0 ? (
          <EmptyState icon={<Megaphone className="size-8" aria-hidden="true" />} title="Aún no has enviado comunicados" description="Cuando envíes uno, aquí verás cuántas lo recibieron." />
        ) : (
          <>
            <ul className="flex flex-col gap-2">{list.data.data.map((a) => <AnnouncementRow key={a.id} a={a} groupNames={groupNames} />)}</ul>
            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between text-sm">
                <AppButton variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</AppButton>
                <span>Página {meta.page} de {meta.totalPages}</span>
                <AppButton variant="secondary" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Siguiente</AppButton>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
