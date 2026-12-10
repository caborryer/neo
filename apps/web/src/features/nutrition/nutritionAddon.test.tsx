import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, RouterProvider, createMemoryRouter } from 'react-router-dom';
import type { AuthUser, GroupDetailDto } from '@neo/shared-types';
import { routes } from '@/app/router';
import { ApiError } from '@/services/apiClient';
import { BottomNavigation, visibleUserNavItems } from '@/components/layout/BottomNavigation';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { GroupDetailPage } from '@/features/groups/GroupDetailPage';
import { UserDashboardPage } from '@/features/statistics/UserDashboardPage';
import { CreateUserPage } from '@/features/users/CreateUserPage';
import { UserDetailPage } from '@/features/users/UserDetailPage';
import { UsersListPage } from '@/features/users/UsersListPage';
import type { UserSummary } from '@/features/users/usersApi';
import { coach, json, member, renderWithProviders } from '@/test/utils';
import { isNutritionLockedError, refreshSessionIfNutritionLocked } from './nutritionAccess';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const G_ID = '33333333-3333-4333-8333-333333333333';

const mk = (over: Partial<UserSummary> = {}): UserSummary => ({
  id: U1, firstName: 'Ana', lastName: 'Ruiz', email: 'ana@neo.co', status: 'ACTIVE' as UserSummary['status'], timezone: 'America/Bogota',
  weeklyGoal: 3, accessExpiresAt: null, activatedAt: '2026-11-01T10:00:00.000Z', nutritionEnabled: false, createdAt: '2026-10-30T10:00:00.000Z', ...over,
});
const list = (data: UserSummary[]) => json({ data, meta: { page: 1, limit: 10, total: data.length, totalPages: 1 } });

interface Call { method: string; path: string; query: URLSearchParams; body: any }
function mockApi(me: AuthUser, handler: (c: Call) => Response | undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const c: Call = { method: (init as RequestInit | undefined)?.method ?? 'GET', path: url.pathname.replace('/api/v1', ''), query: url.searchParams, body: init?.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    if (c.path === '/users/me') return json({ data: me });
    const r = handler(c);
    if (!r) {
      // Lo que el caso no simula (estadísticas, historial…) falla limpio para no romper el render.
      if (/statistics|dashboard|access-history/.test(c.path) && c.path !== '/dashboard') return json({ statusCode: 500, message: 'sin mock', error: 'Internal Server Error' }, 500);
      return json({ data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } });
    }
    return r;
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

describe('navegación y bloqueo (HU-38)', () => {
  it('sin Nutrición activada se oculta «Nutrición» de la navegación; con ella se muestra', () => {
    const labels = (u: Pick<AuthUser, 'nutritionEnabled'> | null) => visibleUserNavItems(u).map((i) => i.label);
    expect(labels({ nutritionEnabled: false })).toEqual(['Inicio', 'Entrenamientos', 'Retos', 'Perfil']);
    expect(labels({ nutritionEnabled: true })).toContain('Nutrición');
    render(<MemoryRouter><BottomNavigation items={visibleUserNavItems({ nutritionEnabled: false })} /></MemoryRouter>);
    expect(screen.queryByText('Nutrición')).not.toBeInTheDocument();
    expect(screen.getByText('Retos')).toBeInTheDocument();
  });

  function renderApp(path: string) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    const view = render(
      <QueryClientProvider client={client}>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </QueryClientProvider>,
    );
    return { router, ...view };
  }

  it('las rutas de Nutrición muestran la pantalla de bloqueo (sin llamar a la API de nutrición)', async () => {
    const calls = mockApi({ ...member, nutritionEnabled: false }, () => undefined);
    for (const path of ['/app/nutrition/my-plan', '/app/nutrition/diary', '/app/nutrition/schedules']) {
      const { unmount } = renderApp(path);
      expect(await screen.findByText('Nutrición es un adicional')).toBeInTheDocument();
      expect(screen.getByText('Tu Coach puede activarlo para ti. Escríbele por el chat si te interesa.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Escribir a mi Coach' })).toHaveAttribute('href', '/app/messages');
      expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/app/dashboard');
      unmount();
    }
    expect(calls.some((c) => c.path.startsWith('/nutrition') || c.path.startsWith('/meal-logs') || c.path.startsWith('/food-schedules'))).toBe(false);
  });

  it('con Nutrición activada la ruta muestra el módulo, no el bloqueo', async () => {
    mockApi({ ...member, nutritionEnabled: true }, (c) => (c.path === '/nutrition/my-plan' ? json({ data: { current: null, upcoming: null } }) : undefined));
    renderApp('/app/nutrition/my-plan');
    expect(await screen.findByText('Aún no tienes un plan activo')).toBeInTheDocument();
    expect(screen.queryByText('Nutrición es un adicional')).not.toBeInTheDocument();
  });

  it('un 403 NUTRITION_NOT_ENABLED refresca la sesión una sola vez, y solo si la sesión decía que sí', async () => {
    const client = new QueryClient();
    const err = new ApiError(403, 'Tu Coach aún no ha activado Nutrición para tu cuenta.', [], 'NUTRITION_NOT_ENABLED');
    expect(isNutritionLockedError(err)).toBe(true);
    expect(isNutritionLockedError(new ApiError(403, 'x'))).toBe(false);
    const spy = vi.spyOn(client, 'invalidateQueries');

    client.setQueryData(['session'], { ...member, nutritionEnabled: false });
    refreshSessionIfNutritionLocked(client, err);
    expect(spy).not.toHaveBeenCalled();

    client.setQueryData(['session'], { ...member, nutritionEnabled: true });
    refreshSessionIfNutritionLocked(client, err);
    expect(spy).toHaveBeenCalledWith({ queryKey: ['session'] });
    refreshSessionIfNutritionLocked(client, new Error('otro'));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('inicio de la usuaria (HU-38)', () => {
  it('sin Nutrición (nutrition = null) no muestra la tarjeta de Alimentación', async () => {
    mockApi(member, (c) =>
      c.path === '/dashboard' ? json({ data: { firstName: 'Ana', weekly: { completed: 1, goal: 3 }, next: null, todayDone: false, nutrition: null, unreadNotifications: 0 } }) : undefined,
    );
    renderWithProviders(<UserDashboardPage />, { route: '/app/dashboard' });
    expect(await screen.findByRole('heading', { name: 'Hola, Ana' })).toBeInTheDocument();
    expect(screen.queryByText('Alimentación')).not.toBeInTheDocument();
    expect(screen.queryByText(/plan de alimentación/i)).not.toBeInTheDocument();
  });
});

describe('Coach: lista de usuarias (HU-38)', () => {
  const users = [mk(), mk({ id: U2, firstName: 'Bea', lastName: 'Paz', email: 'bea@neo.co', nutritionEnabled: true })];

  it('muestra la columna Nutrición y el filtro la envía al backend', async () => {
    const calls = mockApi(coach, (c) => (c.path === '/coach/users' ? list(users) : undefined));
    renderWithProviders(<UsersListPage />);
    await screen.findAllByText('Ana Ruiz');
    expect(screen.getByRole('columnheader', { name: 'Nutrición' })).toBeInTheDocument();
    expect(screen.getAllByText('Nutrición').length).toBeGreaterThan(1); // encabezado + insignia de Bea
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por Nutrición'), 'disabled');
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/coach/users').at(-1)!.query.get('nutrition')).toBe('disabled'));
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por Nutrición'), '');
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/coach/users').at(-1)!.query.has('nutrition')).toBe(false));
  });

  it('selecciona varias, activa Nutrición con sus ids, avisa el resultado y refresca la lista', async () => {
    const calls = mockApi(coach, (c) => {
      if (c.method === 'PUT' && c.path === '/coach/users/nutrition-access') return json({ data: { updated: 2, userIds: [U1, U2] } });
      if (c.path === '/coach/users') return list(users);
      return undefined;
    });
    renderWithProviders(<UsersListPage />);
    await screen.findAllByText('Ana Ruiz');
    expect(screen.queryByRole('region', { name: /seleccionadas/ })).not.toBeInTheDocument();

    // La casilla del encabezado marca toda la página.
    await userEvent.click(screen.getAllByLabelText('Seleccionar todas las usuarias de esta página')[0]!);
    const bar = screen.getByRole('region', { name: 'Acciones para las usuarias seleccionadas' });
    expect(within(bar).getByText('2 seleccionadas')).toBeInTheDocument();

    const before = calls.filter((c) => c.path === '/coach/users').length;
    await userEvent.click(within(bar).getByRole('button', { name: 'Activar nutrición' }));
    expect(await screen.findByText('Nutrición activada para 2 usuarias.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ enabled: true, userIds: [U1, U2] });
    await vi.waitFor(() => expect(calls.filter((c) => c.path === '/coach/users').length).toBeGreaterThan(before));
    expect(screen.queryByRole('region', { name: 'Acciones para las usuarias seleccionadas' })).not.toBeInTheDocument();
  });

  it('quitar nutrición a una sola y limpiar la selección', async () => {
    const calls = mockApi(coach, (c) => {
      if (c.method === 'PUT') return json({ data: { updated: 1, userIds: [U2] } });
      if (c.path === '/coach/users') return list(users);
      return undefined;
    });
    renderWithProviders(<UsersListPage />);
    await screen.findAllByText('Ana Ruiz');
    await userEvent.click(screen.getAllByLabelText('Seleccionar a Bea Paz')[0]!);
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }));
    expect(screen.queryByText('1 seleccionada')).not.toBeInTheDocument();

    await userEvent.click(screen.getAllByLabelText('Seleccionar a Bea Paz')[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Quitar nutrición' }));
    expect(await screen.findByText('Nutrición quitada para 1 usuaria.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ enabled: false, userIds: [U2] });
  });

  it('un error del backend se muestra y conserva la selección', async () => {
    mockApi(coach, (c) => {
      if (c.method === 'PUT') return json({ statusCode: 404, message: 'Usuaria no encontrada', error: 'Not Found' }, 404);
      if (c.path === '/coach/users') return list(users);
      return undefined;
    });
    renderWithProviders(<UsersListPage />);
    await screen.findAllByText('Ana Ruiz');
    await userEvent.click(screen.getAllByLabelText('Seleccionar a Ana Ruiz')[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Activar nutrición' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuaria no encontrada');
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument();
  });
});

describe('Coach: ficha, alta y grupo (HU-38)', () => {
  it('la ficha tiene el interruptor de Nutrición y lo cambia con la API masiva', async () => {
    let enabled = false;
    const calls = mockApi(coach, (c) => {
      if (c.method === 'GET' && c.path === `/coach/users/${U1}`) return json({ data: mk({ nutritionEnabled: enabled }) });
      if (c.method === 'PUT' && c.path === '/coach/users/nutrition-access') {
        enabled = c.body.enabled;
        return json({ data: { updated: 1, userIds: [U1] } });
      }
      return undefined;
    });
    renderWithProviders(<p />, { route: `/coach/users/${U1}`, routes: <Route path="/coach/users/:id" element={<UserDetailPage />} /> });
    const toggle = await screen.findByRole('switch', { name: 'Nutrición (adicional)' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Cuando está desactivada, la usuaria no ve el módulo de Nutrición. Sus planes y registros se conservan.')).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(await screen.findByText('Nutrición activada.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ enabled: true, userIds: [U1] });
    await vi.waitFor(() => expect(screen.getByRole('switch', { name: 'Nutrición (adicional)' })).toHaveAttribute('aria-checked', 'true'));

    await userEvent.click(screen.getByRole('switch', { name: 'Nutrición (adicional)' }));
    expect(await screen.findByText(/Nutrición desactivada/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT').at(-1)!.body).toEqual({ enabled: false, userIds: [U1] });
  });

  it('el alta envía nutritionEnabled=false por defecto y true si se marca la casilla', async () => {
    const calls = mockApi(coach, (c) => (c.method === 'POST' && c.path === '/coach/users' ? json({ data: { ...mk({ id: 'abc' }), invitationSent: true } }, 201) : undefined));
    const fill = async () => {
      await userEvent.type(await screen.findByLabelText('Nombre'), 'Nora');
      await userEvent.type(screen.getByLabelText('Apellido'), 'Pérez');
      await userEvent.type(screen.getByLabelText('Correo'), 'nora@neo.co');
    };
    const first = renderWithProviders(<CreateUserPage />);
    await fill();
    expect(screen.getByRole('checkbox', { name: /Activar Nutrición \(adicional\)/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: /Crear y enviar invitación/ }));
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body.nutritionEnabled).toBe(false);
    first.unmount();

    renderWithProviders(<CreateUserPage />);
    await fill();
    await userEvent.click(screen.getByRole('checkbox', { name: /Activar Nutrición \(adicional\)/ }));
    await userEvent.click(screen.getByRole('button', { name: /Crear y enviar invitación/ }));
    await vi.waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2));
    expect(calls.filter((c) => c.method === 'POST')[1]!.body.nutritionEnabled).toBe(true);
  });

  const group: GroupDetailDto = {
    id: G_ID, name: 'Corredoras', objective: 'Correr 5K', description: null, memberCount: 2, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    members: [
      { id: U1, firstName: 'Ana', lastName: 'Ruiz', email: 'ana@neo.co', status: 'ACTIVE' as GroupDetailDto['members'][number]['status'], nutritionEnabled: false },
      { id: U2, firstName: 'Bea', lastName: 'Paz', email: 'bea@neo.co', status: 'ACTIVE' as GroupDetailDto['members'][number]['status'], nutritionEnabled: false },
    ],
  };
  const groupRoute = <Route path="/coach/users/groups/:id" element={<GroupDetailPage />} />;

  it('el grupo activa Nutrición con confirmación, envía groupIds y muestra cuántas', async () => {
    const calls = mockApi(coach, (c) => {
      if (c.path === `/coach/groups/${G_ID}`) return json({ data: group });
      if (c.method === 'PUT' && c.path === '/coach/users/nutrition-access') return json({ data: { updated: 2, userIds: [U1, U2] } });
      return undefined;
    });
    renderWithProviders(<p />, { route: `/coach/users/groups/${G_ID}`, routes: groupRoute });
    await userEvent.click(await screen.findByRole('button', { name: /Activar nutrición para el grupo/ }));
    const dialog = await screen.findByRole('dialog');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false); // primero se confirma
    expect(within(dialog).getByText(/Se activará Nutrición para las 2 integrantes/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Activar nutrición' }));
    expect(await screen.findByText('Nutrición activada para 2 usuarias.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ enabled: true, groupIds: [G_ID] });
    // Se vuelve a pedir el grupo para refrescar las insignias de las integrantes.
    await vi.waitFor(() => expect(calls.filter((c) => c.path === `/coach/groups/${G_ID}`).length).toBeGreaterThan(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('quitar al grupo: cancelar no envía nada y confirmar envía enabled=false', async () => {
    const calls = mockApi(coach, (c) => {
      if (c.path === `/coach/groups/${G_ID}`) return json({ data: group });
      if (c.method === 'PUT') return json({ data: { updated: 2, userIds: [U1, U2] } });
      return undefined;
    });
    renderWithProviders(<p />, { route: `/coach/users/groups/${G_ID}`, routes: groupRoute });
    await userEvent.click(await screen.findByRole('button', { name: 'Quitar nutrición al grupo' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Sus planes y registros se conservan/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Quitar nutrición al grupo' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Quitar nutrición' }));
    expect(await screen.findByText('Nutrición quitada para 2 usuarias.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ enabled: false, groupIds: [G_ID] });
  });

  it('un grupo sin integrantes no permite cambiar Nutrición', async () => {
    mockApi(coach, (c) => (c.path === `/coach/groups/${G_ID}` ? json({ data: { ...group, members: [], memberCount: 0 } }) : undefined));
    renderWithProviders(<p />, { route: `/coach/users/groups/${G_ID}`, routes: groupRoute });
    expect(await screen.findByRole('button', { name: /Activar nutrición para el grupo/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Quitar nutrición al grupo' })).toBeDisabled();
  });
});
