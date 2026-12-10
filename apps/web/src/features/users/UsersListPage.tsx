import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Search, Users } from 'lucide-react';
import { UserStatus } from '@neo/shared-types';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { coachRoutes } from '@/app/routes';
import { formatDate } from '@/utils/format';
import { ApiError } from '@/services/apiClient';
import { NutritionBadge } from './NutritionBadge';
import { UsersTabs } from './UsersTabs';
import { StatusBadge, STATUS_LABEL, isExpired } from './userStatus';
import { usersApi } from './usersApi';

const LIMIT = 10;

type NutritionFilter = '' | 'enabled' | 'disabled';

const usersLabel = (n: number) => `${n} ${n === 1 ? 'usuaria' : 'usuarias'}`;

/** Casilla con estado indeterminado (algunas de la página seleccionadas). */
function SelectAllCheckbox({ checked, indeterminate, onChange }: { checked: boolean; indeterminate: boolean; onChange: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return <input ref={ref} type="checkbox" className="size-4" aria-label="Seleccionar todas las usuarias de esta página" checked={checked} onChange={onChange} />;
}

export function UsersListPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<UserStatus | ''>('');
  const [nutrition, setNutrition] = useState<NutritionFilter>('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const queryClient = useQueryClient();
  const debouncedSearch = useDebouncedValue(search.trim());

  const params = { page, limit: LIMIT, search: debouncedSearch || undefined, status: status || undefined, nutrition: nutrition || undefined, sortBy: 'createdAt', sortOrder: 'desc' as const };
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ['users', params],
    queryFn: () => usersApi.list(params),
    placeholderData: keepPreviousData,
  });

  const filtered = !!debouncedSearch || !!status || !!nutrition;

  // HU-38: acciones masivas sobre las usuarias marcadas (activar o quitar el adicional de Nutrición).
  const bulk = useMutation({
    mutationFn: (enabled: boolean) => usersApi.setNutritionAccess({ enabled, userIds: selected }),
    onSuccess: async (result, enabled) => {
      setFeedback({ ok: true, text: `Nutrición ${enabled ? 'activada' : 'quitada'} para ${usersLabel(result.updated)}.` });
      setSelected([]);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      await queryClient.invalidateQueries({ queryKey: ['user'] });
    },
    onError: (err) => setFeedback({ ok: false, text: err instanceof ApiError && err.statusCode < 500 ? err.message : 'No pudimos actualizar Nutrición. Intenta de nuevo.' }),
  });
  const runBulk = (enabled: boolean) => {
    setFeedback(null);
    bulk.mutate(enabled);
  };

  const pageIds = data?.data.map((u) => u.id) ?? [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const someOnPage = pageIds.some((id) => selected.includes(id));
  const toggleOne = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const togglePage = () => setSelected((s) => (allOnPage ? s.filter((id) => !pageIds.includes(id)) : [...new Set([...s, ...pageIds])]));
  // Cambiar búsqueda o filtros descarta la selección: así nunca se actúa sobre filas que ya no se ven.
  const resetView = () => {
    setPage(1);
    setSelected([]);
  };

  return (
    <div className="flex flex-col gap-4">
      <UsersTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Usuarias</h1>
        <Link to={coachRoutes.usersCreate}>
          <AppButton>
            <Plus className="size-4" aria-hidden="true" /> Crear usuaria
          </AppButton>
        </Link>
      </div>

      <AppCard>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neo-muted" aria-hidden="true" />
            <input
              type="search"
              aria-label="Buscar por nombre o correo"
              placeholder="Buscar por nombre o correo"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetView();
              }}
              className="min-h-11 w-full rounded-neo-input border border-neo-border bg-neo-surface pl-9 pr-3 text-sm"
            />
          </div>
          <select
            aria-label="Filtrar por estado"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as UserStatus | '');
              resetView();
            }}
            className="min-h-11 rounded-neo-input border border-neo-border bg-neo-surface px-3 text-sm"
          >
            <option value="">Todos los estados</option>
            {Object.values(UserStatus).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por Nutrición"
            value={nutrition}
            onChange={(e) => {
              setNutrition(e.target.value as NutritionFilter);
              resetView();
            }}
            className="min-h-11 rounded-neo-input border border-neo-border bg-neo-surface px-3 text-sm"
          >
            <option value="">Todas (Nutrición)</option>
            <option value="enabled">Con nutrición</option>
            <option value="disabled">Sin nutrición</option>
          </select>
        </div>
      </AppCard>

      {feedback && (
        <p role={feedback.ok ? 'status' : 'alert'} className={feedback.ok ? 'rounded-neo-input bg-neo-green-light px-3 py-2 text-sm text-neo-green' : 'rounded-neo-input bg-red-50 px-3 py-2 text-sm text-red-900'}>
          {feedback.text}
        </p>
      )}

      {selected.length > 0 && (
        <div role="region" aria-label="Acciones para las usuarias seleccionadas" className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-neo-card border border-neo-primary bg-neo-surface p-3 shadow-neo-card">
          <span className="mr-auto text-sm font-medium" aria-live="polite">{selected.length} {selected.length === 1 ? 'seleccionada' : 'seleccionadas'}</span>
          <AppButton loading={bulk.isPending && bulk.variables === true} disabled={bulk.isPending} onClick={() => runBulk(true)}>
            Activar nutrición
          </AppButton>
          <AppButton variant="secondary" className="border border-neo-border bg-neo-surface" loading={bulk.isPending && bulk.variables === false} disabled={bulk.isPending} onClick={() => runBulk(false)}>
            Quitar nutrición
          </AppButton>
          <AppButton variant="ghost" disabled={bulk.isPending} onClick={() => setSelected([])}>
            Limpiar selección
          </AppButton>
        </div>
      )}

      {isPending ? (
        <AppCard>
          <SkeletonLoader lines={5} />
        </AppCard>
      ) : isError ? (
        <ErrorState message="No pudimos cargar las usuarias." onRetry={() => void refetch()} />
      ) : data.data.length === 0 ? (
        filtered ? (
          <EmptyState icon={<Search className="size-8" aria-hidden="true" />} title="Sin resultados" description="Ninguna usuaria coincide con la búsqueda o el filtro." />
        ) : (
          <EmptyState
            icon={<Users className="size-8" aria-hidden="true" />}
            title="Aún no tienes usuarias"
            description="Crea la primera y le llegará una invitación por correo."
            action={
              <Link to={coachRoutes.usersCreate}>
                <AppButton>Crear usuaria</AppButton>
              </Link>
            }
          />
        )
      ) : (
        <div className={isFetching ? 'opacity-70 transition-opacity' : undefined}>
          {/* Escritorio: tabla */}
          <div className="hidden overflow-hidden rounded-neo-card border border-neo-border bg-neo-surface shadow-neo-card md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Listado de usuarias</caption>
              <thead className="bg-neo-neutral text-xs uppercase text-neo-muted">
                <tr>
                  <th scope="col" className="w-10 px-4 py-3">
                    <SelectAllCheckbox checked={allOnPage} indeterminate={someOnPage && !allOnPage} onChange={togglePage} />
                  </th>
                  <th scope="col" className="px-4 py-3">Nombre</th>
                  <th scope="col" className="px-4 py-3">Estado</th>
                  <th scope="col" className="px-4 py-3">Nutrición</th>
                  <th scope="col" className="px-4 py-3">Meta semanal</th>
                  <th scope="col" className="px-4 py-3">Entrenamientos</th>
                  <th scope="col" className="px-4 py-3">Acceso hasta</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((u) => (
                  <tr key={u.id} className="border-t border-neo-border">
                    <td className="px-4 py-3">
                      <input type="checkbox" className="size-4" aria-label={`Seleccionar a ${u.firstName} ${u.lastName}`} checked={selected.includes(u.id)} onChange={() => toggleOne(u.id)} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{u.firstName} {u.lastName}</div>
                      <div className="text-xs text-neo-muted">{u.email}</div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={u.status} /></td>
                    <td className="px-4 py-3"><NutritionBadge enabled={u.nutritionEnabled} /></td>
                    <td className="px-4 py-3">{u.weeklyGoal} / semana</td>
                    {/* Se completa cuando existan las sesiones de entrenamiento (Fases 2 y 4). */}
                    <td className="px-4 py-3 text-neo-muted">—</td>
                    <td className="px-4 py-3">
                      {formatDate(u.accessExpiresAt)}
                      {isExpired(u.accessExpiresAt) && <span className="ml-2 text-xs font-semibold text-red-700">Vencido</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={coachRoutes.user(u.id)} className="font-medium text-neo-primary-dark hover:underline" aria-label={`Ver a ${u.firstName} ${u.lastName}`}>
                        Ver
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Móvil: tarjetas */}
          <div className="mb-2 flex items-center gap-2 text-sm md:hidden">
            <label className="flex min-h-11 items-center gap-2">
              <SelectAllCheckbox checked={allOnPage} indeterminate={someOnPage && !allOnPage} onChange={togglePage} />
              Seleccionar esta página
            </label>
          </div>
          <ul className="flex flex-col gap-3 md:hidden">
            {data.data.map((u) => (
              <li key={u.id} className="flex items-stretch rounded-neo-card border border-neo-border bg-neo-surface shadow-neo-card">
                <label className="flex min-w-11 items-center justify-center">
                  <input type="checkbox" className="size-4" aria-label={`Seleccionar a ${u.firstName} ${u.lastName}`} checked={selected.includes(u.id)} onChange={() => toggleOne(u.id)} />
                </label>
                <Link to={coachRoutes.user(u.id)} className="block min-w-0 flex-1 py-4 pr-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{u.firstName} {u.lastName}</p>
                      <p className="truncate text-xs text-neo-muted">{u.email}</p>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <StatusBadge status={u.status} />
                    {u.nutritionEnabled && <NutritionBadge enabled />}
                  </div>
                  <p className="mt-2 text-xs text-neo-muted">
                    Meta: {u.weeklyGoal}/semana · Acceso hasta: {formatDate(u.accessExpiresAt)}
                    {isExpired(u.accessExpiresAt) && ' (vencido)'}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          <nav aria-label="Paginación" className="mt-4 flex items-center justify-between text-sm">
            <span className="text-neo-muted">
              Página {data.meta.page} de {data.meta.totalPages} · {data.meta.total} usuarias
            </span>
            <div className="flex gap-2">
              <AppButton variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Página anterior">
                <ChevronLeft className="size-4" aria-hidden="true" />
              </AppButton>
              <AppButton variant="secondary" disabled={page >= data.meta.totalPages} onClick={() => setPage((p) => p + 1)} aria-label="Página siguiente">
                <ChevronRight className="size-4" aria-hidden="true" />
              </AppButton>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
