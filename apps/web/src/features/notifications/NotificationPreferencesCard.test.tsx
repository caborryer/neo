import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NotificationPreferencesDto } from '@neo/shared-types';
import { json, member, renderWithProviders } from '@/test/utils';
import { NotificationPreferencesCard } from './NotificationPreferencesCard';
import { installPushEnv, resetUserAgent, setUserAgent, uninstallPushEnv } from './pushTestEnv';

interface Call { method: string; path: string; body: any }

const basePrefs: NotificationPreferencesDto = {
  pushEnabled: false, emailEnabled: false, disabledTypes: [], reminderTime: '08:00', consentAt: null, hasPushSubscription: false,
  availableTypes: [
    { type: 'WORKOUT_ASSIGNED' as never, label: 'Entrenamientos asignados', group: 'Entrenamientos asignados' },
    { type: 'CHALLENGE_COMPLETED' as never, label: 'Retos completados', group: 'Logros y metas' },
    { type: 'WEEKLY_GOAL_REACHED' as never, label: 'Meta semanal cumplida', group: 'Logros y metas' },
    { type: 'ANNOUNCEMENT' as never, label: 'Comunicados', group: 'Comunicados' },
  ],
};

function mockApi(opts: { prefs?: Partial<NotificationPreferencesDto>; keyEnabled?: boolean; failPut?: boolean; test?: () => Response } = {}) {
  const calls: Call[] = [];
  let prefs = { ...basePrefs, ...opts.prefs };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const c: Call = { method: init?.method ?? 'GET', path: url.pathname.replace('/api/v1', ''), body: init?.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    if (c.path === '/users/me') return json({ data: member });
    if (c.path === '/notifications/push/public-key') return json({ data: opts.keyEnabled === false ? { publicKey: null, enabled: false } : { publicKey: 'AQAB', enabled: true } });
    if (c.path === '/notifications/preferences' && c.method === 'GET') return json({ data: prefs });
    if (c.path === '/notifications/preferences' && c.method === 'PUT') {
      if (opts.failPut) return json({ message: 'No se pudo guardar' }, 500);
      prefs = { ...prefs, ...c.body, consentAt: c.body.pushEnabled || c.body.emailEnabled ? '2026-12-01T10:00:00.000Z' : prefs.consentAt };
      return json({ data: prefs });
    }
    if (c.path === '/notifications/push/subscriptions') return json({ data: { subscribed: true, removed: true } });
    if (c.path === '/notifications/test') return opts.test ? opts.test() : json({ data: { queued: ['PUSH'] } });
    throw new Error(`Sin mock para ${c.method} ${c.path}`);
  });
  return calls;
}

const puts = (calls: Call[]) => calls.filter((c) => c.method === 'PUT' && c.path === '/notifications/preferences').map((c) => c.body);
const render = () => renderWithProviders(<NotificationPreferencesCard />, { route: '/app/profile' });

afterEach(() => {
  uninstallPushEnv();
  resetUserAgent();
  vi.restoreAllMocks();
});

describe('NotificationPreferencesCard (HU-37)', () => {
  it('muestra el consentimiento, el ancla #notificaciones y los tipos agrupados', async () => {
    mockApi({ prefs: { consentAt: '2026-12-01T10:00:00.000Z', emailEnabled: true } });
    const { container } = render();
    expect(await screen.findByText(/Al activar los avisos aceptas recibir notificaciones de Neo/)).toBeInTheDocument();
    expect(container.querySelector('#notificaciones')).not.toBeNull();
    expect(screen.getByText(/Aceptaste recibir avisos el/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Logros y metas' })).toBeInTheDocument();
    expect(screen.getByLabelText('Meta semanal cumplida')).toBeChecked();
  });

  it('activar push: pide permiso al hacer clic, registra la suscripción y guarda pushEnabled', async () => {
    const env = installPushEnv({ permission: 'default', result: 'granted' });
    const calls = mockApi();
    render();
    const btn = await screen.findByRole('button', { name: /Activar notificaciones en este dispositivo/ });
    expect(env.requestPermission).not.toHaveBeenCalled();
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    expect(await screen.findByRole('button', { name: 'Desactivar en este dispositivo' })).toBeInTheDocument();
    expect(env.requestPermission).toHaveBeenCalledTimes(1);
    const sub = calls.find((c) => c.method === 'POST' && c.path === '/notifications/push/subscriptions')!;
    expect(sub.body).toMatchObject({ endpoint: 'https://push.example.com/send/abc123', keys: { p256dh: 'P256', auth: 'AUTH' } });
    expect(puts(calls)).toContainEqual({ pushEnabled: true });
    expect(screen.getByTestId('push-status')).toHaveTextContent('activadas en este dispositivo');
  });

  it('desactivar en este dispositivo: da de baja la suscripción y guarda pushEnabled=false', async () => {
    const env = installPushEnv({ permission: 'granted', existing: true });
    const calls = mockApi({ prefs: { pushEnabled: true, hasPushSubscription: true } });
    const sub = env.sub!;
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar en este dispositivo' }));
    await waitFor(() => expect(puts(calls)).toContainEqual({ pushEnabled: false }));
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/notifications/push/subscriptions')).toBe(true);
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('permiso denegado: explica cómo reactivarlo y no registra nada', async () => {
    installPushEnv({ permission: 'default', result: 'denied' });
    const calls = mockApi();
    render();
    const btn = await screen.findByRole('button', { name: /Activar notificaciones/ });
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    expect(await screen.findByText(/Bloqueaste las notificaciones/)).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(/configuración del sitio/);
    expect(calls.some((c) => c.path === '/notifications/push/subscriptions')).toBe(false);
    expect(puts(calls)).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Activar notificaciones/ })).toBeDisabled();
  });

  it('iPhone sin instalar: muestra las instrucciones y deshabilita el botón', async () => {
    installPushEnv();
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1');
    mockApi();
    render();
    expect(await screen.findByText(/En iPhone: abre Neo en Safari, toca Compartir/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Activar notificaciones/ })).toBeDisabled();
  });

  it('navegador sin soporte: mensaje y botón deshabilitado, pero el correo sigue disponible', async () => {
    mockApi();
    render();
    expect(await screen.findByText(/no admite notificaciones push/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Activar notificaciones/ })).toBeDisabled();
    expect(screen.getByLabelText(/Recibir avisos por correo/)).toBeEnabled();
  });

  it('push sin configurar en el servidor: lo dice y no deja activar', async () => {
    installPushEnv();
    mockApi({ keyEnabled: false });
    render();
    expect(await screen.findByText('Las notificaciones push aún no están configuradas en el servidor.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Activar notificaciones/ })).toBeDisabled();
  });

  it('el interruptor de correo envía emailEnabled y refleja el cambio', async () => {
    const calls = mockApi();
    render();
    const box = await screen.findByLabelText(/Recibir avisos por correo/);
    await userEvent.click(box);
    await waitFor(() => expect(puts(calls)).toContainEqual({ emailEnabled: true }));
    await waitFor(() => expect(box).toBeChecked());
  });

  it('si el servidor falla, revierte el cambio optimista y muestra el error', async () => {
    mockApi({ failPut: true });
    render();
    const box = await screen.findByLabelText(/Recibir avisos por correo/);
    await userEvent.click(box);
    expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos guardar el cambio/);
    expect(box).not.toBeChecked();
  });

  it('apagar un tipo envía disabledTypes completo; volver a marcarlo lo quita', async () => {
    const calls = mockApi();
    render();
    const box = await screen.findByRole('checkbox', { name: 'Comunicados' });
    await userEvent.click(box);
    await waitFor(() => expect(puts(calls)).toContainEqual({ disabledTypes: ['ANNOUNCEMENT'] }));
    await waitFor(() => expect(box).not.toBeChecked());
    await userEvent.click(box);
    await waitFor(() => expect(puts(calls)).toContainEqual({ disabledTypes: [] }));
  });

  it('la hora de recordatorios se guarda con su botón', async () => {
    const calls = mockApi();
    render();
    const input = await screen.findByLabelText('Hora de tus recordatorios');
    expect(screen.getByRole('button', { name: 'Guardar hora' })).toBeDisabled();
    fireEvent.change(input, { target: { value: '07:30' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar hora' }));
    await waitFor(() => expect(puts(calls)).toContainEqual({ reminderTime: '07:30' }));
  });

  it('notificación de prueba: informa los canales encolados', async () => {
    const calls = mockApi({ test: () => json({ data: { queued: ['PUSH', 'EMAIL'] } }) });
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar notificación de prueba' }));
    expect(await screen.findByRole('status')).toHaveTextContent('notificación push y correo');
    expect(calls.some((c) => c.method === 'POST' && c.path === '/notifications/test')).toBe(true);
  });

  it('notificación de prueba sin canales activos lo explica', async () => {
    mockApi({ test: () => json({ data: { queued: [] } }) });
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar notificación de prueba' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No hay ningún canal activo/);
  });

  it('notificación de prueba con 429 pide esperar', async () => {
    mockApi({ test: () => json({ message: 'Too Many Requests' }, 429) });
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar notificación de prueba' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Espera un minuto/);
  });
});
