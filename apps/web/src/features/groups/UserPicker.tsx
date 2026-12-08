import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserStatus } from '@neo/shared-types';
import { GROUP_MAX_MEMBERS } from '@neo/validation';
import { usersApi } from '@/features/users/usersApi';
import { StatusBadge } from '@/features/users/userStatus';

export interface UserPickerProps {
  selected: string[];
  onChange: (ids: string[]) => void;
  legend?: string;
}

/**
 * HU-34: lista de usuarias con casillas y búsqueda para elegir integrantes de un grupo.
 * Incluye usuarias de cualquier estado (las que no están activas se omiten al asignar, con motivo).
 */
export function UserPicker({ selected, onChange, legend = 'Integrantes' }: UserPickerProps) {
  const searchId = useId();
  const [search, setSearch] = useState('');
  const users = useQuery({
    queryKey: ['users', 'picker'],
    queryFn: () => usersApi.list({ page: 1, limit: 100, sortBy: 'firstName', sortOrder: 'asc' }),
  });

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const all = users.data?.data ?? [];
    if (!term) return all;
    return all.filter((u) => `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(term));
  }, [users.data, search]);

  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const full = selected.length >= GROUP_MAX_MEMBERS;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-col gap-1">
        <label htmlFor={searchId} className="text-xs text-neo-muted">
          Buscar usuaria
        </label>
        <input
          id={searchId}
          type="search"
          autoComplete="off"
          placeholder="Nombre o correo"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-11 rounded-neo-input border border-neo-border bg-neo-surface px-3 text-sm"
        />
      </div>
      {users.isPending ? (
        <p className="text-sm text-neo-muted">Cargando usuarias…</p>
      ) : users.isError ? (
        <p role="alert" className="text-sm text-red-700">
          No pudimos cargar las usuarias.{' '}
          <button type="button" onClick={() => void users.refetch()} className="font-medium underline">
            Reintentar
          </button>
        </p>
      ) : users.data.data.length === 0 ? (
        <p className="text-sm text-neo-muted">Aún no tienes usuarias para agregar.</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-neo-muted">Ninguna usuaria coincide con la búsqueda.</p>
      ) : (
        <div className="max-h-64 overflow-y-auto rounded-neo-input border border-neo-border p-1">
          {visible.map((u) => {
            const checked = selected.includes(u.id);
            return (
              <label key={u.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 text-sm hover:bg-neo-neutral">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-[var(--color-neo-primary)]"
                  checked={checked}
                  disabled={!checked && full}
                  onChange={() => toggle(u.id)}
                />
                <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
                  <span className="font-medium">
                    {u.firstName} {u.lastName}
                  </span>
                  <span className="truncate text-xs text-neo-muted">{u.email}</span>
                </span>
                {u.status !== UserStatus.ACTIVE && <StatusBadge status={u.status} />}
              </label>
            );
          })}
        </div>
      )}
      <span className="text-xs text-neo-muted">
        {selected.length} seleccionada{selected.length === 1 ? '' : 's'} · máximo {GROUP_MAX_MEMBERS}
      </span>
    </fieldset>
  );
}
