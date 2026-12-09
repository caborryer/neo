import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationSettingsDto } from '@neo/shared-types';
import { updateNotificationSettingsSchema } from '@neo/validation';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { adminApi } from './adminApi';
import { errMessage } from './labels';

const KEY = ['notification-settings'] as const;

function SettingsForm({ settings }: { settings: NotificationSettingsDto }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<NotificationSettingsDto>(settings);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = JSON.stringify(form) !== JSON.stringify(settings);

  const save = useMutation({
    mutationFn: () => adminApi.settings.update(form),
    onSuccess: (s) => {
      qc.setQueryData(KEY, s);
      setForm(s);
      setMsg({ ok: true, text: 'Ajustes guardados.' });
    },
    onError: (e) => setMsg({ ok: false, text: errMessage(e, 'No pudimos guardar los ajustes.') }),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const parsed = updateNotificationSettingsSchema.safeParse(form);
    if (!parsed.success) {
      const fe: Record<string, string> = {};
      for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
      return setErrors(fe);
    }
    setErrors({});
    save.mutate();
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5" checked={form.workoutReminderEnabled} onChange={(e) => setForm({ ...form, workoutReminderEnabled: e.target.checked })} />
        Recordatorios de entrenamiento («Hoy toca entrenar»)
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5" checked={form.dailyChallengeReminderEnabled} onChange={(e) => setForm({ ...form, dailyChallengeReminderEnabled: e.target.checked })} />
        Recordatorios del reto diario
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">Horario silencioso</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <AppInput label="Desde" type="time" value={form.quietHoursStart} error={errors.quietHoursStart} onChange={(e) => setForm({ ...form, quietHoursStart: e.target.value })} />
          <AppInput label="Hasta" type="time" value={form.quietHoursEnd} error={errors.quietHoursEnd} onChange={(e) => setForm({ ...form, quietHoursEnd: e.target.value })} />
        </div>
        <p className="text-xs text-neo-muted">No se envían push ni correos en este horario; se envían al terminar. Se aplica en la zona horaria de cada usuaria.</p>
      </fieldset>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-neo-green' : 'text-red-700'}`}>{msg.text}</p>}
      <div><AppButton type="submit" loading={save.isPending} disabled={!dirty}>Guardar ajustes</AppButton></div>
    </form>
  );
}

/** HU-37 · Ajustes: recordatorios y horario silencioso. */
export function NotificationSettingsPage() {
  const q = useQuery({ queryKey: KEY, queryFn: adminApi.settings.get });
  return (
    <AppCard title="Ajustes de avisos">
      {q.isPending ? <SkeletonLoader lines={4} /> : q.error ? <ErrorState message="No pudimos cargar los ajustes." onRetry={() => void q.refetch()} /> : <SettingsForm settings={q.data} />}
    </AppCard>
  );
}
