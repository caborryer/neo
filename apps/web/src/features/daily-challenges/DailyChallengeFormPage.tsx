import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Controller, get, useFieldArray, useForm, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { DailyChallengeCoachDetailDto, DailyChallengeTemplateDto } from '@neo/shared-types';
import { createDailyChallengeSchema } from '@neo/validation';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { ApiError } from '@/services/apiClient';
import { coachRoutes } from '@/app/routes';
import { zodFormResolver } from '@/utils/zodFormResolver';
import { coachDailyChallengesApi, type DailyChallengeFormBody } from './dailyChallengesApi';
import { ImageField } from './ImageField';
import { formatDuration } from './labels';

interface DayValues {
  name: string;
  description: string;
  instructions: string;
  durationSeconds: string;
  durationNote: string;
  imageAssetId: string;
}

interface FormValues {
  name: string;
  description: string;
  coverAssetId: string;
  published: boolean;
  days: DayValues[];
}

const MAX_DAYS = 60;
const LOCKED_HINT = 'Ya hay usuarias en este reto: no puedes cambiar la cantidad de días.';

const emptyDay = (): DayValues => ({ name: '', description: '', instructions: '', durationSeconds: '', durationNote: '', imageAssetId: '' });

const toBody = (v: FormValues, durationOf: (s: string) => number): DailyChallengeFormBody => ({
  name: v.name.trim(),
  description: v.description.trim() || null,
  coverAssetId: v.coverAssetId || null,
  published: v.published,
  days: v.days.map((d, i) => ({
    dayNumber: i + 1,
    name: d.name.trim(),
    description: d.description.trim(),
    instructions: d.instructions.trim(),
    durationSeconds: durationOf(d.durationSeconds),
    durationNote: d.durationNote.trim() || null,
    imageAssetId: d.imageAssetId || null,
  })),
});

const toSchemaInput = (v: FormValues) => toBody(v, (s) => (s.trim() === '' ? NaN : Number(s)));
const toRequestBody = (v: FormValues) => toBody(v, Number);

const fromChallenge = (c: DailyChallengeCoachDetailDto): FormValues => ({
  name: c.name,
  description: c.description ?? '',
  coverAssetId: c.coverAssetId ?? '',
  published: c.published,
  days: c.days.map((d) => ({
    name: d.name,
    description: d.description,
    instructions: d.instructions,
    durationSeconds: String(d.durationSeconds),
    durationNote: d.durationNote ?? '',
    imageAssetId: d.imageAssetId ?? '',
  })),
});

const fromTemplateDays = (t: DailyChallengeTemplateDto): DayValues[] =>
  t.days.map((d) => ({
    name: d.name,
    description: d.description,
    instructions: d.instructions,
    durationSeconds: String(d.durationSeconds),
    durationNote: d.durationNote ?? '',
    imageAssetId: '',
  }));

const textarea = 'rounded-neo-input border border-neo-border bg-neo-surface p-3 text-sm';

/** Resumen de un día colapsado; se suscribe solo a los campos que muestra para no re-renderizar los 30 días. */
function DaySummary({ control, index }: { control: Control<FormValues>; index: number }) {
  const [name, seconds, note] = useWatch({ control, name: [`days.${index}.name`, `days.${index}.durationSeconds`, `days.${index}.durationNote`] });
  const n = Number(seconds);
  return (
    <>
      <span className="font-semibold">Día {index + 1}</span>
      <span className="truncate text-neo-muted">{name || 'Sin nombre'}{Number.isFinite(n) && n > 0 ? ` · ${formatDuration(n, note)}` : ''}</span>
    </>
  );
}

/** Mensaje de error de un campo de un día (el resolver devuelve claves planas «days.3.name»; el servidor, anidadas). */
const dayError = (errors: FieldErrors<FormValues>, index: number, field: keyof DayValues): string | undefined =>
  (get(errors, `days.${index}.${field}`) as { message?: string } | undefined)?.message;

function dayHasError(errors: FieldErrors<FormValues>, index: number): boolean {
  return (['name', 'description', 'instructions', 'durationSeconds', 'durationNote', 'imageAssetId'] as const).some((f) => !!dayError(errors, index, f));
}

function DailyChallengeForm({ challenge }: { challenge?: DailyChallengeCoachDetailDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  // Con participaciones la cantidad de días queda fija para no romper el avance de las usuarias.
  const locked = !!challenge && challenge.enrollmentCount > 0;

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: challenge ? fromChallenge(challenge) : { name: '', description: '', coverAssetId: '', published: false, days: [emptyDay()] },
    resolver: zodFormResolver<FormValues>(createDailyChallengeSchema, toSchemaInput),
  });
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'days' });

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const body = toRequestBody(v);
      return challenge ? coachDailyChallengesApi.update(challenge.id, body) : coachDailyChallengesApi.create(body);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['coach-daily-challenges'] }),
        queryClient.invalidateQueries({ queryKey: ['coach-daily-challenge'] }),
        queryClient.invalidateQueries({ queryKey: ['daily-challenges'] }),
        queryClient.invalidateQueries({ queryKey: ['daily-challenge'] }),
      ]);
      navigate(coachRoutes.dailyChallenges, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details.length) {
        // Las rutas del servidor (days.3.name) coinciden con las del formulario.
        for (const d of err.details) setError(d.field as never, { message: d.message });
      } else if (err instanceof ApiError && err.statusCode < 500) setFormError(err.message);
      else setFormError('No pudimos guardar el reto. Intenta de nuevo.');
    },
  });

  async function useTemplate() {
    setTemplateError(null);
    setLoadingTemplate(true);
    try {
      const template = (await coachDailyChallengesApi.templates())[0];
      if (!template) throw new Error('sin plantilla');
      setValue('name', template.name, { shouldDirty: true });
      setValue('description', template.description, { shouldDirty: true });
      replace(fromTemplateDays(template));
    } catch {
      setTemplateError('No pudimos cargar la plantilla. Intenta de nuevo.');
    } finally {
      setLoadingTemplate(false);
    }
  }

  const daysError = (get(errors, 'days') as { message?: string } | undefined)?.message;

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => { setFormError(null); save.mutate(v); })}>
      {formError && <p role="alert" className="rounded-neo-input bg-red-50 px-3 py-2 text-sm text-red-900">{formError}</p>}
      <AppCard>
        <div className="flex flex-col gap-4">
          {!challenge && (
            <div className="flex flex-col gap-1">
              <div>
                <AppButton variant="secondary" loading={loadingTemplate} onClick={() => void useTemplate()}>
                  <Sparkles className="size-4" aria-hidden="true" /> Usar plantilla: Plancha abdominal 30 días
                </AppButton>
              </div>
              <p className="text-xs text-neo-muted">Rellena el nombre, la descripción y los 30 días. Puedes editar todo antes de guardar.</p>
              {templateError && <p role="alert" className="text-xs text-red-700">{templateError}</p>}
            </div>
          )}
          <AppInput label="Nombre" error={errors.name?.message} {...register('name')} />
          <div className="flex flex-col gap-1">
            <label htmlFor="dcf-description" className="text-sm font-medium">Descripción (opcional)</label>
            <textarea id="dcf-description" rows={3} className={textarea} {...register('description')} />
            {errors.description && <p role="alert" className="text-xs text-red-700">{errors.description.message}</p>}
          </div>
          <Controller
            control={control}
            name="coverAssetId"
            render={({ field }) => (
              <ImageField label="Imagen de portada (opcional)" alt="Portada del reto" value={field.value} onChange={field.onChange} error={errors.coverAssetId?.message} />
            )}
          />
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--color-neo-primary)]" {...register('published')} />
            <span><strong>Publicado</strong> — al publicarlo, las usuarias reciben un aviso y pueden empezar el reto</span>
          </label>
        </div>
      </AppCard>

      <section aria-labelledby="dcf-days-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="dcf-days-title" className="text-lg">Días del reto ({fields.length})</h2>
          <div className="flex flex-wrap gap-2">
            <AppButton variant="secondary" disabled={locked || fields.length >= MAX_DAYS} onClick={() => append(emptyDay())}>
              <Plus className="size-4" aria-hidden="true" /> Agregar día
            </AppButton>
            <AppButton variant="ghost" disabled={locked || fields.length <= 1} onClick={() => remove(fields.length - 1)}>
              <Trash2 className="size-4" aria-hidden="true" /> Quitar último día
            </AppButton>
          </div>
        </div>
        {locked && <p role="status" className="rounded-neo-input bg-neo-pink-light px-3 py-2 text-sm text-neo-primary-dark">{LOCKED_HINT} Sí puedes cambiar textos, imágenes y duraciones.</p>}
        {daysError && <p role="alert" className="text-sm text-red-700">{daysError}</p>}

        <ol className="flex flex-col gap-2">
          {fields.map((field, i) => (
            <li key={field.id}>
              <details open={dayHasError(errors, i) || undefined} className="rounded-neo-card border border-neo-border bg-neo-surface shadow-neo-card">
                <summary className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 text-sm">
                  <DaySummary control={control} index={i} />
                </summary>
                <div role="group" aria-label={`Datos del día ${i + 1}`} className="flex flex-col gap-3 border-t border-neo-border p-4">
                  <AppInput label="Nombre" error={dayError(errors, i, 'name')} {...register(`days.${i}.name`)} />
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`dcf-d${i}-desc`} className="text-sm font-medium">Descripción</label>
                    <textarea id={`dcf-d${i}-desc`} rows={2} className={textarea} {...register(`days.${i}.description`)} />
                    {dayError(errors, i, 'description') && <p role="alert" className="text-xs text-red-700">{dayError(errors, i, 'description')}</p>}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`dcf-d${i}-inst`} className="text-sm font-medium">Instrucciones</label>
                    <textarea id={`dcf-d${i}-inst`} rows={4} className={textarea} {...register(`days.${i}.instructions`)} />
                    <p className="text-xs text-neo-muted">Un paso por línea; la usuaria los ve como lista numerada.</p>
                    {dayError(errors, i, 'instructions') && <p role="alert" className="text-xs text-red-700">{dayError(errors, i, 'instructions')}</p>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AppInput label="Duración (segundos)" type="number" min={5} max={3600} inputMode="numeric" error={dayError(errors, i, 'durationSeconds')} {...register(`days.${i}.durationSeconds`)} />
                    <AppInput label="Aclaración de la duración (opcional)" placeholder="Ej.: cada lado" error={dayError(errors, i, 'durationNote')} {...register(`days.${i}.durationNote`)} />
                  </div>
                  <Controller
                    control={control}
                    name={`days.${i}.imageAssetId`}
                    render={({ field: f }) => (
                      <ImageField compact label="Imagen del día (opcional)" alt={`Imagen del día ${i + 1}`} value={f.value} onChange={f.onChange} error={dayError(errors, i, 'imageAssetId')} />
                    )}
                  />
                </div>
              </details>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex justify-end gap-2">
        <Link to={coachRoutes.dailyChallenges}><AppButton variant="secondary">Cancelar</AppButton></Link>
        <AppButton type="submit" loading={save.isPending}>{challenge ? 'Guardar cambios' : 'Crear reto'}</AppButton>
      </div>
    </form>
  );
}

export function DailyChallengeFormPage() {
  const { id } = useParams();
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['coach-daily-challenge', id], queryFn: () => coachDailyChallengesApi.get(id!), enabled: !!id });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link to={coachRoutes.dailyChallenges} className="inline-flex items-center gap-1 text-sm font-medium text-neo-primary-dark hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Retos diarios
      </Link>
      <h1>{id ? 'Editar reto diario' : 'Crear reto diario'}</h1>
      {!id ? (
        <DailyChallengeForm />
      ) : isPending ? (
        <AppCard><SkeletonLoader lines={6} /></AppCard>
      ) : error ? (
        error instanceof ApiError && error.statusCode === 404 ? <ErrorState message="No encontramos ese reto." /> : <ErrorState message="No pudimos cargar el reto." onRetry={() => void refetch()} />
      ) : (
        <DailyChallengeForm key={data.updatedAt} challenge={data} />
      )}
    </div>
  );
}
