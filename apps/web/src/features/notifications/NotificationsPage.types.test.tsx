import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NotificationDto } from '@neo/shared-types';
import { json, member, renderWithProviders } from '@/test/utils';
import { NotificationsPage, targetOf } from './NotificationsPage';

const notif = (over: Partial<NotificationDto> = {}): NotificationDto => ({
  id: 'n1', type: 'ANNOUNCEMENT' as never, title: 'Clase especial', message: 'Resumen corto', data: { announcementId: 'ann-1' }, readAt: null, createdAt: '2026-12-01T10:00:00.000Z', ...over,
});

interface Call { method: string; path: string }
function mockApi(list: NotificationDto[], extra?: (c: Call) => Response | undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const c = { method: init?.method ?? 'GET', path: url.pathname.replace('/api/v1', '') };
    calls.push(c);
    if (c.path === '/users/me') return json({ data: member });
    if (c.path === '/notifications') return json({ data: list, meta: { page: 1, limit: 20, total: list.length, totalPages: 1 } });
    if (c.path.endsWith('/read')) return json({ data: notif({ readAt: '2026-12-02T00:00:00.000Z' }) });
    const r = extra?.(c);
    if (!r) throw new Error(`Sin mock para ${c.method} ${c.path}`);
    return r;
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

describe('NotificationsPage · tipos de HU-37', () => {
  it('targetOf: reto diario, meta semanal y comunicado', () => {
    expect(targetOf(notif({ type: 'DAILY_CHALLENGE_REMINDER' as never, data: { dailyChallengeId: 'dc1' } }), false)).toBe('/app/daily-challenges/dc1');
    expect(targetOf(notif({ type: 'WEEKLY_GOAL_REACHED' as never, data: null }), false)).toBe('/app/dashboard');
    expect(targetOf(notif(), false)).toBeNull();
  });

  it('un comunicado abre un modal con el texto completo', async () => {
    const calls = mockApi([notif()], (c) => (c.path === '/announcements/ann-1' ? json({ data: { id: 'ann-1', title: 'Clase especial', body: 'Texto completo del comunicado\ncon dos líneas', createdAt: '2026-12-01T10:00:00.000Z' } }) : undefined));
    renderWithProviders(<NotificationsPage />, { route: '/app/notifications' });
    await userEvent.click(await screen.findByRole('button', { name: /Clase especial/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Texto completo del comunicado/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/notifications/n1/read')).toBe(true);
    expect(screen.getByTestId('location')).toHaveTextContent('/app/notifications');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('si el comunicado ya no se puede cargar, muestra el resumen de la notificación', async () => {
    mockApi([notif()], (c) => (c.path === '/announcements/ann-1' ? json({ message: 'Comunicado no encontrado' }, 404) : undefined));
    renderWithProviders(<NotificationsPage />, { route: '/app/notifications' });
    await userEvent.click(await screen.findByRole('button', { name: /Clase especial/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Resumen corto')).toBeInTheDocument();
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
  });

  it('el recordatorio del reto diario lleva al reto', async () => {
    mockApi([notif({ type: 'DAILY_CHALLENGE_REMINDER' as never, title: '¿Ya hiciste el reto de hoy?', data: { dailyChallengeId: 'dc1' } })]);
    renderWithProviders(<NotificationsPage />, { route: '/app/notifications' });
    await userEvent.click(await screen.findByRole('button', { name: /¿Ya hiciste el reto de hoy\?/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/daily-challenges/dc1'));
  });

  it('la meta semanal cumplida lleva al dashboard', async () => {
    mockApi([notif({ type: 'WEEKLY_GOAL_REACHED' as never, title: '¡Meta semanal cumplida!', data: null })]);
    renderWithProviders(<NotificationsPage />, { route: '/app/notifications' });
    await userEvent.click(await screen.findByRole('button', { name: /Meta semanal cumplida/ }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/app/dashboard'));
  });
});
