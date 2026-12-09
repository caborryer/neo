import { useCallback, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import type { NotificationTemplateDto } from '@neo/shared-types';
import { NOTIFICATION_BODY_MAX, NOTIFICATION_TITLE_MAX, updateNotificationTemplateSchema } from '@neo/validation';
import { AppBadge } from '@/components/ui/AppBadge';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { adminApi } from './adminApi';
import { errMessage } from './labels';

const TEMPLATES_KEY = ['notification-templates'] as const;

/** Valores de ejemplo para la vista previa local (el servidor solo previsualiza el texto ya guardado). */
const SAMPLE: Record<string, string> = {
  saludo: '¡Hola, bonitas!',
  nombre: 'Ana',
  entrenamiento: 'Full Body Neo',
  fecha: 'lunes 12 de enero',
  hora: '6:00 p. m.',
  reto: 'Reto de 21 días',
  titulo: 'Título del comunicado',
  mensaje: 'Mensaje de ejemplo',
  enlace: '',
};

/** Mismas reglas que el servidor: variables desconocidas desaparecen y se compactan espacios. */
export function renderSample(text: string): string {
  return text
    .replace(/\{([A-Za-z_]+)\}/g, (_m, name: string) => SAMPLE[name] ?? '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.;:!?])/g, '$1')
    .trim();
}

function TemplateEditor({ template, onSaved }: { template: NotificationTemplateDto; onSaved: () => void }) {
  const qc = useQueryClient();
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<'title' | 'body'>('body');
  const [title, setTitle] = useState(template.title);
  const [body, setBody] = useState(template.body);
  const [active, setActive] = useState(template.active);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; body?: string }>({});

  const insert = (variable: string) => {
    const isTitle = lastField.current === 'title';
    const el = isTitle ? titleRef.current : bodyRef.current;
    const value = isTitle ? title : body;
    const set = isTitle ? setTitle : setBody;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    set(value.slice(0, start) + variable + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + variable.length, start + variable.length);
    });
  };

  const save = useMutation({
    mutationFn: () => adminApi.templates.update(template.type, { title: title.trim(), body: body.trim(), active }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_KEY });
      onSaved();
    },
    onError: (e) => setError(errMessage(e, 'No pudimos guardar la plantilla.')),
  });
  const reset = useMutation({
    mutationFn: () => adminApi.templates.reset(template.type),
    onSuccess: (t) => {
      setTitle(t.title);
      setBody(t.body);
      setActive(t.active);
      setConfirmReset(false);
      void qc.invalidateQueries({ queryKey: TEMPLATES_KEY });
    },
    onError: (e) => setError(errMessage(e, 'No pudimos restablecer la plantilla.')),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = updateNotificationTemplateSchema.safeParse({ title, body, active });
    if (!parsed.success) {
      const fe: { title?: string; body?: string } = {};
      for (const i of parsed.error.issues) if (i.path[0] === 'title' || i.path[0] === 'body') fe[i.path[0]] ??= i.message;
      return setFieldErrors(fe);
    }
    setFieldErrors({});
    save.mutate();
  };

  const busy = save.isPending || reset.isPending;
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="tpl-title" className="text-sm font-medium">Título</label>
        <input id="tpl-title" ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} onFocus={() => (lastField.current = 'title')} aria-invalid={fieldErrors.title ? true : undefined}
          className="min-h-11 rounded-neo-input border border-neo-border px-3 text-sm" />
        <p className="text-xs text-neo-muted">{title.length}/{NOTIFICATION_TITLE_MAX}</p>
        {fieldErrors.title && <p role="alert" className="text-xs text-red-700">{fieldErrors.title}</p>}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="tpl-body" className="text-sm font-medium">Mensaje</label>
        <textarea id="tpl-body" ref={bodyRef} rows={4} value={body} onChange={(e) => setBody(e.target.value)} onFocus={() => (lastField.current = 'body')} aria-invalid={fieldErrors.body ? true : undefined}
          className="rounded-neo-input border border-neo-border p-3 text-sm" />
        <p className="text-xs text-neo-muted">{body.length}/{NOTIFICATION_BODY_MAX}</p>
        {fieldErrors.body && <p role="alert" className="text-xs text-red-700">{fieldErrors.body}</p>}
      </div>

      <div>
        <p className="mb-1 text-xs font-medium text-neo-muted">Variables (toca una para insertarla donde está el cursor)</p>
        <div className="flex flex-wrap gap-1.5">
          {template.variables.map((v) => (
            <button key={v} type="button" onClick={() => insert(v)} className="min-h-8 rounded-full bg-neo-pink-light px-3 text-xs font-semibold text-neo-primary-dark hover:bg-neo-border">{v}</button>
          ))}
        </div>
      </div>

      <div role="group" aria-label="Vista previa" className="rounded-neo-card border border-dashed border-neo-border bg-neo-neutral/40 p-3">
        <p className="mb-1 text-xs font-semibold uppercase text-neo-muted">Vista previa</p>
        <p className="font-semibold">{renderSample(title)}</p>
        <p className="whitespace-pre-line text-sm">{renderSample(body)}</p>
      </div>

      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5" checked={active} onChange={(e) => setActive(e.target.checked)} /> Plantilla activa
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {confirmReset ? (
        <div role="alert" className="flex flex-col gap-2 rounded-neo-input bg-amber-50 p-3 text-sm">
          <p>¿Restablecer el texto original? Se perderán tus cambios guardados.</p>
          <div className="flex gap-2">
            <AppButton variant="danger" loading={reset.isPending} onClick={() => reset.mutate()}>Sí, restablecer</AppButton>
            <AppButton variant="secondary" disabled={reset.isPending} onClick={() => setConfirmReset(false)}>No</AppButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-between gap-2">
          <AppButton variant="ghost" disabled={busy || !template.customized} onClick={() => setConfirmReset(true)}>Restablecer texto original</AppButton>
          <AppButton type="submit" loading={save.isPending} disabled={busy}>Guardar</AppButton>
        </div>
      )}
    </form>
  );
}

/** HU-37 · Plantillas de cada tipo de aviso. */
export function TemplatesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<NotificationTemplateDto | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const list = useQuery({ queryKey: TEMPLATES_KEY, queryFn: adminApi.templates.list });
  const close = useCallback(() => setEditing(null), []);

  const toggle = useMutation({
    mutationFn: (t: NotificationTemplateDto) => adminApi.templates.update(t.type, { title: t.title, body: t.body, active: !t.active }),
    onSuccess: (t) => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_KEY });
      setMsg({ ok: true, text: t.active ? 'Plantilla activada.' : 'Plantilla desactivada: ya no se enviará este aviso.' });
    },
    onError: (e) => setMsg({ ok: false, text: errMessage(e, 'No pudimos cambiar el estado de la plantilla.') }),
  });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-neo-muted">Personaliza el texto de cada aviso con el tono de tu comunidad. Si desactivas una plantilla, ese aviso no se envía por push ni por correo (en la app sigue apareciendo).</p>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-neo-green' : 'text-red-700'}`}>{msg.text}</p>}
      {list.isPending ? <SkeletonLoader lines={6} /> : list.error ? (
        <ErrorState message="No pudimos cargar las plantillas." onRetry={() => void list.refetch()} />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.data.map((t) => (
            <li key={t.type}>
              <AppCard className="!p-3 md:!p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">{t.label} {t.customized && <AppBadge tone="info">Personalizada</AppBadge>}</p>
                    <p className="truncate text-sm text-neo-muted">{t.title}</p>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5" checked={t.active} disabled={toggle.isPending} onChange={() => { setMsg(null); toggle.mutate(t); }} aria-label={`Activa: ${t.label}`} /> Activa
                  </label>
                  <AppButton variant="secondary" onClick={() => setEditing(t)} aria-label={`Editar ${t.label}`}><Pencil className="size-4" aria-hidden="true" /> Editar</AppButton>
                </div>
              </AppCard>
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!editing} title={editing ? `Editar: ${editing.label}` : 'Editar'} onClose={close}>
        {editing && <TemplateEditor key={editing.type} template={editing} onSaved={close} />}
      </Modal>
    </div>
  );
}
