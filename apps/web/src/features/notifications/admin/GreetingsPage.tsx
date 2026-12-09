import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import type { GreetingDto } from '@neo/shared-types';
import { GREETING_MAX, createGreetingSchema } from '@neo/validation';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { adminApi } from './adminApi';
import { errMessage } from './labels';

const KEY = ['greetings'] as const;

/** HU-37 · Saludos de la comunidad ({saludo}); siempre debe quedar al menos uno activo (lo valida el servidor). */
export function GreetingsPage() {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [addError, setAddError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState<GreetingDto | null>(null);
  const list = useQuery({ queryKey: KEY, queryFn: adminApi.greetings.list });
  const refresh = () => void qc.invalidateQueries({ queryKey: KEY });
  const fail = (fallback: string) => (e: unknown) => setError(errMessage(e, fallback));
  const closeDelete = useCallback(() => setDeleting(null), []);

  const add = useMutation({
    mutationFn: (t: string) => adminApi.greetings.create({ text: t, active: true }),
    onSuccess: () => { setText(''); refresh(); },
    onError: fail('No pudimos agregar el saludo.'),
  });
  const patch = useMutation({
    mutationFn: ({ id, ...body }: { id: string; text?: string; active?: boolean }) => adminApi.greetings.update(id, body),
    onSuccess: () => { setEditingId(null); refresh(); },
    onError: fail('No pudimos guardar el saludo.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => adminApi.greetings.remove(id),
    onSuccess: () => { setDeleting(null); refresh(); },
    onError: (e) => { setDeleting(null); setError(errMessage(e, 'No pudimos eliminar el saludo.')); },
  });
  const busy = add.isPending || patch.isPending || remove.isPending;

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = createGreetingSchema.safeParse({ text, active: true });
    if (!parsed.success) return setAddError(parsed.error.issues[0]?.message);
    setAddError(undefined);
    add.mutate(parsed.data.text);
  };

  const saveDraft = (g: GreetingDto) => {
    setError(null);
    const t = draft.trim();
    if (!t || t.length > GREETING_MAX) return setError(t ? `Máximo ${GREETING_MAX} caracteres` : 'El saludo es obligatorio');
    patch.mutate({ id: g.id, text: t });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-neo-muted">Los saludos rotan entre las usuarias en la variable <code>{'{saludo}'}</code> de las plantillas. Debe quedar al menos uno activo.</p>
      <AppCard title="Agregar saludo">
        <form noValidate onSubmit={submitAdd} className="flex flex-wrap items-start gap-3">
          <div className="min-w-56 flex-1">
            <AppInput label="Nuevo saludo" maxLength={GREETING_MAX} value={text} onChange={(e) => setText(e.target.value)} error={addError} hint={`${text.length}/${GREETING_MAX}`} />
          </div>
          <AppButton type="submit" loading={add.isPending} disabled={busy} className="mt-6">Agregar</AppButton>
        </form>
      </AppCard>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {list.isPending ? <SkeletonLoader lines={4} /> : list.error ? (
        <ErrorState message="No pudimos cargar los saludos." onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title="Aún no hay saludos" description="Agrega al menos uno para personalizar tus avisos." />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.data.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-neo-card border border-neo-border bg-neo-surface p-3">
              {editingId === g.id ? (
                <>
                  <div className="min-w-48 flex-1">
                    <AppInput label="Texto del saludo" maxLength={GREETING_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} />
                  </div>
                  <AppButton loading={patch.isPending} onClick={() => saveDraft(g)}>Guardar</AppButton>
                  <AppButton variant="secondary" onClick={() => setEditingId(null)}>Cancelar</AppButton>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 break-words">{g.text}</span>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5" checked={g.active} disabled={busy} aria-label={`Activo: ${g.text}`} onChange={(e) => { setError(null); patch.mutate({ id: g.id, active: e.target.checked }); }} /> Activo
                  </label>
                  <AppButton variant="secondary" disabled={busy} onClick={() => { setEditingId(g.id); setDraft(g.text); setError(null); }} aria-label={`Editar ${g.text}`}>Editar</AppButton>
                  <AppButton variant="ghost" disabled={busy} onClick={() => { setError(null); setDeleting(g); }} aria-label={`Eliminar ${g.text}`}><Trash2 className="size-4" aria-hidden="true" /></AppButton>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!deleting} title="Eliminar saludo" onClose={closeDelete}>
        {deleting && (
          <div className="flex flex-col gap-4">
            <p className="text-sm">¿Eliminar el saludo «{deleting.text}»? No se puede deshacer.</p>
            <div className="flex justify-end gap-2">
              <AppButton variant="secondary" onClick={closeDelete}>Cancelar</AppButton>
              <AppButton variant="danger" loading={remove.isPending} onClick={() => remove.mutate(deleting.id)}>Eliminar</AppButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
