import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Send } from 'lucide-react';
import type { NotificationPreferencesDto, NotificationType } from '@neo/shared-types';
import type { UpdateNotificationPreferencesInput } from '@neo/validation';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { ApiError } from '@/services/apiClient';
import { formatDate } from '@/utils/format';
import { preferencesApi } from './notificationsApi';
import { getPermission, hasLocalSubscription, isIosNotStandalone, isPushSupported, subscribe, unsubscribe } from './push';

const PREFS_KEY = ['notification-preferences'] as const;
const LOCAL_SUB_KEY = ['push-local-subscription'] as const;

export const IOS_INSTRUCTIONS =
  'En iPhone: abre Neo en Safari, toca Compartir → «Agregar a pantalla de inicio», abre Neo desde el ícono y activa aquí las notificaciones.';
export const CONSENT_TEXT = 'Al activar los avisos aceptas recibir notificaciones de Neo. Puedes desactivarlas cuando quieras.';
const CHANNEL_LABEL = { PUSH: 'notificación push', EMAIL: 'correo' } as const;

const errText = (e: unknown, fallback: string) => (e instanceof ApiError && e.statusCode < 500 ? e.message : fallback);

type Msg = { ok: boolean; text: string } | null;

/** HU-37: preferencias de avisos (push, correo, tipos y hora). Para usuaria y Coach. */
export function NotificationPreferencesCard() {
  const qc = useQueryClient();
  const location = useLocation();
  const [msg, setMsg] = useState<Msg>(null);
  const [permission, setPermission] = useState(getPermission);
  const [time, setTime] = useState<string | null>(null);

  const prefs = useQuery({ queryKey: PREFS_KEY, queryFn: preferencesApi.get });
  const key = useQuery({ queryKey: ['push-public-key'], queryFn: preferencesApi.publicKey, staleTime: 5 * 60_000 });
  const localSub = useQuery({ queryKey: LOCAL_SUB_KEY, queryFn: hasLocalSubscription });

  // Enlace directo desde los avisos: /app/profile#notificaciones.
  useEffect(() => {
    if (location.hash === '#notificaciones') document.getElementById('notificaciones')?.scrollIntoView?.({ block: 'start' });
  }, [location.hash, prefs.isSuccess]);

  const update = useMutation({
    mutationFn: (patch: UpdateNotificationPreferencesInput) => preferencesApi.update(patch),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: PREFS_KEY });
      const previous = qc.getQueryData<NotificationPreferencesDto>(PREFS_KEY);
      if (previous) qc.setQueryData<NotificationPreferencesDto>(PREFS_KEY, { ...previous, ...patch });
      return { previous };
    },
    onError: (e, _patch, ctx) => {
      if (ctx?.previous) qc.setQueryData(PREFS_KEY, ctx.previous);
      setMsg({ ok: false, text: errText(e, 'No pudimos guardar el cambio. Intenta de nuevo.') });
    },
    onSuccess: (data) => qc.setQueryData(PREFS_KEY, data),
  });

  const enablePush = useMutation({
    mutationFn: async () => {
      if (!key.data?.enabled || !key.data.publicKey) throw new Error('Las notificaciones push aún no están configuradas en el servidor.');
      // El permiso se pide solo al hacer clic (los navegadores lo exigen).
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') {
        throw new Error(result === 'denied' ? 'denied' : 'No activaste el permiso. Puedes intentarlo de nuevo cuando quieras.');
      }
      await subscribe(key.data.publicKey);
      return preferencesApi.update({ pushEnabled: true });
    },
    onSuccess: (data) => {
      qc.setQueryData(PREFS_KEY, data);
      void qc.invalidateQueries({ queryKey: LOCAL_SUB_KEY });
      setMsg({ ok: true, text: '¡Listo! Ya recibirás avisos de Neo en este dispositivo.' });
    },
    onError: (e) => {
      if (e instanceof Error && e.message === 'denied') return setMsg(null);
      setMsg({ ok: false, text: e instanceof ApiError ? errText(e, 'No pudimos activar las notificaciones.') : e instanceof Error ? e.message : 'No pudimos activar las notificaciones.' });
    },
  });

  const disablePush = useMutation({
    mutationFn: async () => {
      await unsubscribe();
      return preferencesApi.update({ pushEnabled: false });
    },
    onSuccess: (data) => {
      qc.setQueryData(PREFS_KEY, data);
      void qc.invalidateQueries({ queryKey: LOCAL_SUB_KEY });
      setMsg({ ok: true, text: 'Desactivaste las notificaciones en este dispositivo.' });
    },
    onError: (e) => setMsg({ ok: false, text: errText(e, 'No pudimos desactivar las notificaciones.') }),
  });

  const test = useMutation({
    mutationFn: preferencesApi.test,
    onSuccess: (r) =>
      setMsg(
        r.queued.length === 0
          ? { ok: false, text: 'No hay ningún canal activo para enviarte la prueba. Activa las notificaciones o el correo primero.' }
          : { ok: true, text: `Te enviamos una notificación de prueba por: ${r.queued.map((c) => CHANNEL_LABEL[c]).join(' y ')}.` },
      ),
    onError: (e) =>
      setMsg({
        ok: false,
        text: e instanceof ApiError && e.statusCode === 429 ? 'Hiciste varias pruebas seguidas. Espera un minuto e inténtalo de nuevo.' : errText(e, 'No pudimos enviar la prueba.'),
      }),
  });

  const busy = update.isPending || enablePush.isPending || disablePush.isPending || test.isPending;
  const change = (patch: UpdateNotificationPreferencesInput) => {
    setMsg(null);
    update.mutate(patch);
  };

  let body;
  if (prefs.isPending) body = <SkeletonLoader lines={5} />;
  else if (prefs.error) body = <ErrorState message="No pudimos cargar tus preferencias de avisos." onRetry={() => void prefs.refetch()} />;
  else {
    const p = prefs.data;
    const supported = isPushSupported();
    const ios = isIosNotStandalone();
    const serverOff = key.data ? !key.data.enabled : false;
    const denied = permission === 'denied';
    const active = p.pushEnabled && !!localSub.data && permission === 'granted';

    let status: string;
    if (ios) status = 'Para recibir notificaciones en iPhone primero hay que instalar Neo en tu pantalla de inicio.';
    else if (!supported) status = 'Este navegador no admite notificaciones push. Prueba con Chrome, Edge, Firefox o Safari actualizado.';
    else if (serverOff) status = 'Las notificaciones push aún no están configuradas en el servidor.';
    else if (denied) status = 'Bloqueaste las notificaciones para Neo en este navegador.';
    else if (active) status = 'Las notificaciones están activadas en este dispositivo.';
    else if (p.pushEnabled) status = 'Las activaste en tu cuenta, pero este dispositivo aún no está registrado.';
    else status = 'Las notificaciones están desactivadas en este dispositivo.';

    const pushDisabled = ios || !supported || serverOff || (denied && !active) || key.isPending;
    const groups = new Map<string, typeof p.availableTypes>();
    for (const o of p.availableTypes) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
    const currentTime = time ?? p.reminderTime;

    const toggleType = (type: NotificationType, checked: boolean) => {
      const next = checked ? p.disabledTypes.filter((t) => t !== type) : [...new Set([...p.disabledTypes, type])];
      change({ disabledTypes: next });
    };

    body = (
      <div className="flex flex-col gap-6">
        <p className="text-sm text-neo-muted">{CONSENT_TEXT}</p>

        <section aria-labelledby="push-heading" className="flex flex-col gap-2">
          <h4 id="push-heading" className="text-sm font-semibold">Notificaciones en este dispositivo</h4>
          <p className="text-sm" data-testid="push-status">{status}</p>
          {ios && <p role="note" className="rounded-neo-input bg-neo-pink-light/50 p-3 text-sm">{IOS_INSTRUCTIONS}</p>}
          {denied && !ios && (
            <p role="note" className="rounded-neo-input bg-amber-50 p-3 text-sm">
              Para volver a activarlas, abre la configuración del sitio en tu navegador (el candado junto a la dirección), cambia «Notificaciones» a «Permitir» y vuelve a esta pantalla.
            </p>
          )}
          <div>
            {active ? (
              <AppButton variant="secondary" loading={disablePush.isPending} disabled={busy || pushDisabled} onClick={() => { setMsg(null); disablePush.mutate(); }}>
                Desactivar en este dispositivo
              </AppButton>
            ) : (
              <AppButton loading={enablePush.isPending} disabled={busy || pushDisabled} onClick={() => { setMsg(null); enablePush.mutate(); }}>
                <BellRing className="size-4" aria-hidden="true" /> Activar notificaciones en este dispositivo
              </AppButton>
            )}
          </div>
        </section>

        <label className="flex min-h-11 items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5"
            checked={p.emailEnabled}
            disabled={busy}
            onChange={(e) => change({ emailEnabled: e.target.checked })}
          />
          <span>Recibir avisos por correo cuando no lleguen las notificaciones push</span>
        </label>
        {p.consentAt && <p className="-mt-4 text-xs text-neo-muted">Aceptaste recibir avisos el {formatDate(p.consentAt)}.</p>}

        <fieldset className="flex flex-col gap-4" disabled={busy}>
          <legend className="mb-1 text-sm font-semibold">¿Qué avisos quieres recibir?</legend>
          {[...groups.entries()].map(([group, options]) => (
            <div key={group} role="group" aria-label={group} className="flex flex-col">
              {options.length > 1 && <span className="text-xs font-semibold uppercase text-neo-muted">{group}</span>}
              {options.map((o) => (
                <label key={o.type} className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" className="size-5" checked={!p.disabledTypes.includes(o.type)} onChange={(e) => toggleType(o.type, e.target.checked)} />
                  {o.label}
                </label>
              ))}
            </div>
          ))}
        </fieldset>

        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (/^([01]\d|2[0-3]):[0-5]\d$/.test(currentTime) && currentTime !== p.reminderTime) change({ reminderTime: currentTime });
          }}
        >
          <AppInput label="Hora de tus recordatorios" type="time" value={currentTime} disabled={busy} onChange={(e) => setTime(e.target.value)} hint="En tu zona horaria." />
          <AppButton type="submit" variant="secondary" disabled={busy || currentTime === p.reminderTime || !currentTime}>Guardar hora</AppButton>
        </form>

        <div className="flex flex-col gap-2 border-t border-neo-border pt-4">
          <div>
            <AppButton variant="secondary" loading={test.isPending} disabled={busy} onClick={() => { setMsg(null); test.mutate(); }}>
              <Send className="size-4" aria-hidden="true" /> Enviar notificación de prueba
            </AppButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="notificaciones" className="scroll-mt-20">
      <AppCard title="Notificaciones">
        {body}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-4 text-sm ${msg.ok ? 'text-neo-green' : 'text-red-700'}`}>{msg.text}</p>}
      </AppCard>
    </div>
  );
}
