import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Search, UsersRound } from 'lucide-react';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { coachRoutes } from '@/app/routes';
import { UsersTabs } from '@/features/users/UsersTabs';
import { groupsApi } from './groupsApi';

const LIMIT = 10;

export const membersLabel = (n: number) => `${n} integrante${n === 1 ? '' : 's'}`;

/** HU-34: listado de grupos de usuarias. */
export function GroupsListPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search.trim());

  const params = { page, limit: LIMIT, search: debouncedSearch || undefined };
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ['groups', params],
    queryFn: () => groupsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const filtered = !!debouncedSearch;

  return (
    <div className="flex flex-col gap-4">
      <UsersTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Grupos</h1>
        <Link to={coachRoutes.groupsCreate}>
          <AppButton>
            <Plus className="size-4" aria-hidden="true" /> Crear grupo
          </AppButton>
        </Link>
      </div>

      <AppCard>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neo-muted" aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar por nombre u objetivo"
            placeholder="Buscar por nombre u objetivo"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="min-h-11 w-full rounded-neo-input border border-neo-border bg-neo-surface pl-9 pr-3 text-sm"
          />
        </div>
      </AppCard>

      {isPending ? (
        <AppCard>
          <SkeletonLoader lines={5} />
        </AppCard>
      ) : isError ? (
        <ErrorState message="No pudimos cargar los grupos." onRetry={() => void refetch()} />
      ) : data.data.length === 0 ? (
        filtered ? (
          <EmptyState icon={<Search className="size-8" aria-hidden="true" />} title="Sin resultados" description="Ningún grupo coincide con la búsqueda." />
        ) : (
          <EmptyState
            icon={<UsersRound className="size-8" aria-hidden="true" />}
            title="Aún no tienes grupos"
            description="Reúne usuarias con un objetivo común y asígnales entrenamientos en un solo paso."
            action={
              <Link to={coachRoutes.groupsCreate}>
                <AppButton>Crear grupo</AppButton>
              </Link>
            }
          />
        )
      ) : (
        <div className={isFetching ? 'opacity-70 transition-opacity' : undefined}>
          {/* Escritorio: tabla */}
          <div className="hidden overflow-hidden rounded-neo-card border border-neo-border bg-neo-surface shadow-neo-card md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Listado de grupos</caption>
              <thead className="bg-neo-neutral text-xs uppercase text-neo-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">Nombre</th>
                  <th scope="col" className="px-4 py-3">Objetivo</th>
                  <th scope="col" className="px-4 py-3">Integrantes</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((g) => (
                  <tr key={g.id} className="border-t border-neo-border">
                    <td className="px-4 py-3 font-medium">{g.name}</td>
                    <td className="px-4 py-3">{g.objective}</td>
                    <td className="px-4 py-3">{membersLabel(g.memberCount)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link to={coachRoutes.group(g.id)} className="font-medium text-neo-primary-dark hover:underline" aria-label={`Ver el grupo ${g.name}`}>
                        Ver
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Móvil: tarjetas */}
          <ul className="flex flex-col gap-3 md:hidden">
            {data.data.map((g) => (
              <li key={g.id}>
                <Link to={coachRoutes.group(g.id)} className="block rounded-neo-card border border-neo-border bg-neo-surface p-4 shadow-neo-card">
                  <p className="font-medium">{g.name}</p>
                  <p className="text-sm">{g.objective}</p>
                  <p className="mt-2 text-xs text-neo-muted">{membersLabel(g.memberCount)}</p>
                </Link>
              </li>
            ))}
          </ul>

          <nav aria-label="Paginación" className="mt-4 flex items-center justify-between text-sm">
            <span className="text-neo-muted">
              Página {data.meta.page} de {data.meta.totalPages} · {data.meta.total} grupo{data.meta.total === 1 ? '' : 's'}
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
