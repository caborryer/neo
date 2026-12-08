import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarPlus, Pencil, Trash2, UsersRound } from 'lucide-react';
import type { GroupDetailDto } from '@neo/shared-types';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { AssignModal } from '@/features/calendar/AssignModal';
import { StatusBadge } from '@/features/users/userStatus';
import { ApiError } from '@/services/apiClient';
import { coachRoutes } from '@/app/routes';
import { todayKey } from '@/utils/calendar';
import { groupsApi } from './groupsApi';
import { UserPicker } from './UserPicker';

const errorMessage = (err: unknown, fallback: string) => (err instanceof ApiError && err.statusCode < 500 ? err.message : fallback);

/** Diálogo para reemplazar el conjunto de integrantes. Se monta al abrirse, así parte siempre de lo guardado. */
function MembersModal({ group, onClose }: { group: GroupDetailDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string[]>(group.members.map((m) => m.id));
  const save = useMutation({
    mutationFn: () => groupsApi.setMembers(group.id, selected),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['group', group.id] });
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      onClose();
    },
  });

  return (
    <Modal open title="Editar integrantes" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <UserPicker selected={selected} onChange={setSelected} />
        <p className="text-xs text-neo-muted">Las asignaciones ya hechas no cambian: solo las nuevas toman en cuenta estas integrantes.</p>
        {save.isError && (
          <p role="alert" className="rounded-neo-input bg-red-50 px-3 py-2 text-sm text-red-900">
            {errorMessage(save.error, 'No pudimos guardar los integrantes. Intenta de nuevo.')}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <AppButton variant="secondary" onClick={onClose}>Cancelar</AppButton>
          <AppButton loading={save.isPending} onClick={() => save.mutate()}>Guardar integrantes</AppButton>
        </div>
      </div>
    </Modal>
  );
}

/** HU-34: detalle del grupo con sus integrantes y las acciones de asignar, editar y eliminar. */
export function GroupDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [assignOpen, setAssignOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['group', id], queryFn: () => groupsApi.get(id!), enabled: !!id });

  const remove = useMutation({
    mutationFn: () => groupsApi.remove(id!),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ['group', id] });
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      navigate(coachRoutes.groups, { replace: true });
    },
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link to={coachRoutes.groups} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Grupos
      </Link>
      {isPending ? (
        <AppCard><SkeletonLoader lines={6} /></AppCard>
      ) : error ? (
        error instanceof ApiError && error.statusCode === 404 ? <ErrorState message="No encontramos ese grupo." /> : <ErrorState message="No pudimos cargar el grupo." onRetry={() => void refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1>{data.name}</h1>
              <p className="mt-1 text-sm"><span className="font-medium">Objetivo:</span> {data.objective}</p>
              {data.description && <p className="mt-2 whitespace-pre-line text-sm text-neo-muted">{data.description}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AppButton onClick={() => setAssignOpen(true)} disabled={data.memberCount === 0}>
                <CalendarPlus className="size-4" aria-hidden="true" /> Asignar entrenamiento
              </AppButton>
              <Link to={coachRoutes.groupEdit(data.id)}>
                <AppButton variant="secondary"><Pencil className="size-4" aria-hidden="true" /> Editar</AppButton>
              </Link>
              <AppButton variant="danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="size-4" aria-hidden="true" /> Eliminar
              </AppButton>
            </div>
          </div>

          <AppCard>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg">Integrantes ({data.memberCount})</h2>
              <AppButton variant="secondary" onClick={() => setMembersOpen(true)}>Editar integrantes</AppButton>
            </div>
            {data.members.length === 0 ? (
              <EmptyState
                icon={<UsersRound className="size-8" aria-hidden="true" />}
                title="Este grupo aún no tiene integrantes"
                description="Agrega usuarias para poder asignarles entrenamientos en conjunto."
              />
            ) : (
              <ul className="flex flex-col divide-y divide-neo-border">
                {data.members.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <Link to={coachRoutes.user(m.id)} className="font-medium hover:underline">{m.firstName} {m.lastName}</Link>
                      <p className="truncate text-xs text-neo-muted">{m.email}</p>
                    </div>
                    <StatusBadge status={m.status} />
                  </li>
                ))}
              </ul>
            )}
          </AppCard>

          {assignOpen && <AssignModal defaultDate={todayKey()} defaultGroupId={data.id} onClose={() => setAssignOpen(false)} />}
          {membersOpen && <MembersModal group={data} onClose={() => setMembersOpen(false)} />}
          <Modal open={deleteOpen} title="Eliminar grupo" onClose={() => setDeleteOpen(false)}>
            <p className="text-sm">
              Se eliminará el grupo <strong>{data.name}</strong>. Las asignaciones ya hechas no se borran.
            </p>
            {remove.isError && <p role="alert" className="mt-2 text-sm text-red-700">{errorMessage(remove.error, 'No pudimos eliminarlo. Intenta de nuevo.')}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <AppButton variant="secondary" onClick={() => setDeleteOpen(false)}>Cancelar</AppButton>
              <AppButton variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Eliminar grupo</AppButton>
            </div>
          </Modal>
        </>
      )}
    </div>
  );
}
