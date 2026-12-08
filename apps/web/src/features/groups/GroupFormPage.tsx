import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import type { GroupDetailDto } from '@neo/shared-types';
import { createGroupSchema } from '@neo/validation';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { ApiError } from '@/services/apiClient';
import { coachRoutes } from '@/app/routes';
import { zodFormResolver } from '@/utils/zodFormResolver';
import { groupsApi, type GroupFormBody } from './groupsApi';
import { UserPicker } from './UserPicker';

interface FormValues {
  name: string;
  objective: string;
  description: string;
}

const EMPTY: FormValues = { name: '', objective: '', description: '' };

const toBody = (v: FormValues): GroupFormBody => ({
  name: v.name.trim(),
  objective: v.objective.trim(),
  description: v.description.trim() || null,
});

function GroupForm({ group }: { group?: GroupDetailDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  // Solo al crear: al editar, los integrantes se gestionan desde el detalle del grupo.
  const [userIds, setUserIds] = useState<string[]>([]);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: group ? { name: group.name, objective: group.objective, description: group.description ?? '' } : EMPTY,
    resolver: zodFormResolver<FormValues>(createGroupSchema),
  });

  const save = useMutation({
    mutationFn: (v: FormValues) => (group ? groupsApi.update(group.id, toBody(v)) : groupsApi.create({ ...toBody(v), userIds })),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      await queryClient.invalidateQueries({ queryKey: ['group', saved.id] });
      navigate(coachRoutes.group(saved.id), { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.statusCode === 409) setError('name', { message: 'Ya existe un grupo con ese nombre' });
      else if (err instanceof ApiError && err.details.length) {
        for (const d of err.details) setError(d.field as keyof FormValues, { message: d.message });
      } else if (err instanceof ApiError && err.statusCode < 500) setFormError(err.message);
      else setFormError('No pudimos guardar el grupo. Intenta de nuevo.');
    },
  });

  const textarea = 'rounded-neo-input border border-neo-border bg-neo-surface p-3 text-sm';
  const back = group ? coachRoutes.group(group.id) : coachRoutes.groups;

  return (
    <AppCard>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={handleSubmit((v) => {
          setFormError(null);
          save.mutate(v);
        })}
      >
        {formError && (
          <p role="alert" className="rounded-neo-input bg-red-50 px-3 py-2 text-sm text-red-900">
            {formError}
          </p>
        )}
        <AppInput label="Nombre" autoComplete="off" maxLength={80} error={errors.name?.message} {...register('name')} />
        <AppInput
          label="Objetivo común"
          autoComplete="off"
          maxLength={200}
          hint="La meta que comparten las integrantes. Por ejemplo: «Correr 5K en 8 semanas»."
          error={errors.objective?.message}
          {...register('objective')}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="gf-description" className="text-sm font-medium">Descripción (opcional)</label>
          <textarea id="gf-description" rows={3} maxLength={500} className={textarea} {...register('description')} />
          {errors.description && <p role="alert" className="text-xs text-red-700">{errors.description.message}</p>}
        </div>
        {!group && <UserPicker selected={userIds} onChange={setUserIds} />}
        <div className="flex justify-end gap-2">
          <Link to={back}>
            <AppButton variant="secondary">Cancelar</AppButton>
          </Link>
          <AppButton type="submit" loading={save.isPending}>
            {group ? 'Guardar cambios' : 'Crear grupo'}
          </AppButton>
        </div>
      </form>
    </AppCard>
  );
}

/** HU-34: crear (con integrantes) o editar la información de un grupo, según la ruta. */
export function GroupFormPage() {
  const { id } = useParams();
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['group', id], queryFn: () => groupsApi.get(id!), enabled: !!id });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link to={id ? coachRoutes.group(id) : coachRoutes.groups} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> {id ? 'Grupo' : 'Grupos'}
      </Link>
      <h1>{id ? 'Editar grupo' : 'Crear grupo'}</h1>
      {!id ? (
        <GroupForm />
      ) : isPending ? (
        <AppCard><SkeletonLoader lines={4} /></AppCard>
      ) : error ? (
        error instanceof ApiError && error.statusCode === 404 ? <ErrorState message="No encontramos ese grupo." /> : <ErrorState message="No pudimos cargar el grupo." onRetry={() => void refetch()} />
      ) : (
        <GroupForm key={data.updatedAt} group={data} />
      )}
    </div>
  );
}
