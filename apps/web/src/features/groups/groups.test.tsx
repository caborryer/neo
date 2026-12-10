import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, Route, createMemoryRouter } from 'react-router-dom';
import type { GroupDetailDto, GroupSummaryDto } from '@neo/shared-types';
import { routes } from '@/app/router';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { CoachCalendarPage } from '@/features/calendar/CoachCalendarPage';
import { coach, json, renderWithProviders } from '@/test/utils';
import { GroupsListPage } from './GroupsListPage';
import { GroupFormPage } from './GroupFormPage';
import { GroupDetailPage } from './GroupDetailPage';

const G_ID = '33333333-3333-4333-8333-333333333333';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

const summary = (over: Partial<GroupSummaryDto> = {}): GroupSummaryDto => ({
  id: G_ID, name: 'Corredoras', objective: 'Correr 5K', description: null, memberCount: 2,
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', ...over,
});
const detail = (over: Partial<GroupDetailDto> = {}): GroupDetailDto => ({
  ...summary(),
  members: [
    { id: U1, firstName: 'Ana', lastName: 'Ruiz', email: 'ana@neo.co', status: 'ACTIVE' as GroupDetailDto['members'][number]['status'], nutritionEnabled: true },
    { id: U2, firstName: 'Bea', lastName: 'Paz', email: 'bea@neo.co', status: 'SUSPENDED' as GroupDetailDto['members'][number]['status'], nutritionEnabled: false },
  ],
  ...over,
});
const page = (data: unknown[]) => json({ data, meta: { page: 1, limit: 10, total: data.length, totalPages: 1 } });
const usersPage = () =>
  page([
    { id: U1, firstName: 'Ana', lastName: 'Ruiz', email: 'ana@neo.co', status: 'ACTIVE' },
    { id: U2, firstName: 'Bea', lastName: 'Paz', email: 'bea@neo.co', status: 'SUSPENDED' },
    { id: '44444444-4444-4444-8444-444444444444', firstName: 'Carla', lastName: 'Gil', email: 'carla@neo.co', status: 'ACTIVE' },
  ]);

interface Call { method: string; path: string; query: URLSearchParams; body: any }
function mockApi(handler: (c: Call) => Response | undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const c: Call = { method: (init as RequestInit | undefined)?.method ?? 'GET', path: url.pathname.replace('/api/v1', ''), query: url.searchParams, body: init?.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    if (c.path === '/users/me') return json({ data: coach });
    const r = handler(c);
    if (!r) throw new Error(`Sin mock para ${c.method} ${c.path}`);
    return r;
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

describe('GroupsListPage (HU-34)', () => {
  it('lista grupos con objetivo e integrantes, y muestra las pestañas', async () => {
    mockApi((c) => (c.path === '/coach/groups' ? page([summary(), summary({ id: 'g2', name: 'Solitaria', memberCount: 1 })]) : undefined));
    renderWithProviders(<GroupsListPage />);
    expect((await screen.findAllByText('Corredoras')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Correr 5K').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2 integrantes').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1 integrante').length).toBeGreaterThan(0);
    const tabs = screen.getByRole('navigation', { name: 'Secciones de usuarias' });
    expect(within(tabs).getByRole('link', { name: 'Usuarias' })).not.toHaveAttribute('aria-current');
  });

  it('sin grupos muestra el estado vacío con acción para crear', async () => {
    mockApi((c) => (c.path === '/coach/groups' ? page([]) : undefined));
    renderWithProviders(<GroupsListPage />);
    expect(await screen.findByText('Aún no tienes grupos')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Crear grupo/ }).length).toBeGreaterThan(1);
  });

  it('la búsqueda se envía al backend y con 0 resultados dice "Sin resultados"', async () => {
    const calls = mockApi((c) => (c.path === '/coach/groups' ? (c.query.get('search') ? page([]) : page([summary()])) : undefined));
    renderWithProviders(<GroupsListPage />);
    await screen.findAllByText('Corredoras');
    await userEvent.type(screen.getByLabelText('Buscar por nombre u objetivo'), 'yoga');
    await vi.waitFor(() => {
      const last = calls.filter((c) => c.path === '/coach/groups').at(-1)!;
      expect(last.query.get('search')).toBe('yoga');
      expect(last.query.get('page')).toBe('1');
    });
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
  });

  it('un error del servidor ofrece reintentar', async () => {
    mockApi((c) => (c.path === '/coach/groups' ? json({ statusCode: 500, message: 'x', error: 'x' }, 500) : undefined));
    renderWithProviders(<GroupsListPage />);
    expect(await screen.findByRole('button', { name: 'Reintentar' }, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe('GroupFormPage: crear (HU-34)', () => {
  const fill = async () => {
    await userEvent.type(await screen.findByLabelText('Nombre'), 'Corredoras');
    await userEvent.type(screen.getByLabelText('Objetivo común'), 'Correr 5K');
  };
  const users = (c: Call) => (c.path === '/coach/users' ? usersPage() : undefined);

  it('valida nombre y objetivo obligatorios', async () => {
    mockApi(users);
    renderWithProviders(<GroupFormPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Crear grupo' }));
    expect(await screen.findByText('El nombre es obligatorio')).toBeInTheDocument();
    expect(screen.getByText('El objetivo es obligatorio')).toBeInTheDocument();
  });

  it('el selector pide usuarias de cualquier estado, filtra por búsqueda y cuenta las elegidas', async () => {
    const calls = mockApi(users);
    renderWithProviders(<GroupFormPage />);
    const ana = await screen.findByRole('checkbox', { name: /Ana Ruiz/ });
    expect(calls.find((c) => c.path === '/coach/users')!.query.get('status')).toBeNull();
    expect(calls.find((c) => c.path === '/coach/users')!.query.get('limit')).toBe('100');
    expect(screen.getByRole('checkbox', { name: /Bea Paz.*Suspendida/ })).toBeInTheDocument();
    expect(screen.getByText(/0 seleccionadas/)).toBeInTheDocument();
    await userEvent.click(ana);
    expect(screen.getByText(/1 seleccionada ·/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Buscar usuaria'), 'carla');
    expect(screen.queryByRole('checkbox', { name: /Ana Ruiz/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Carla Gil/ })).toBeInTheDocument();
  });

  it('crea el grupo con los userIds elegidos y navega al detalle', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'POST' && c.path === '/coach/groups') return json({ data: detail() }, 201);
      return users(c);
    });
    renderWithProviders(<GroupFormPage />);
    await fill();
    await userEvent.type(screen.getByLabelText(/Descripción/), '  Salidas de domingo  ');
    await userEvent.click(await screen.findByRole('checkbox', { name: /Ana Ruiz/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Bea Paz/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Crear grupo' }));
    await vi.waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(`/coach/users/groups/${G_ID}`));
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      name: 'Corredoras', objective: 'Correr 5K', description: 'Salidas de domingo', userIds: [U1, U2],
    });
  });

  it('nombre repetido (409) se muestra en el campo Nombre', async () => {
    mockApi((c) => (c.method === 'POST' ? json({ statusCode: 409, message: 'Ya existe un grupo con ese nombre', error: 'Conflict' }, 409) : users(c)));
    renderWithProviders(<GroupFormPage />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Crear grupo' }));
    expect(await screen.findByText('Ya existe un grupo con ese nombre')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('GroupFormPage: editar (HU-34)', () => {
  const routes_ = <Route path="/coach/users/groups/:id/edit" element={<GroupFormPage />} />;

  it('edita solo la información con PATCH (sin selector de integrantes)', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'PATCH') return json({ data: detail({ name: 'Nuevo' }) });
      if (c.path === `/coach/groups/${G_ID}`) return json({ data: detail() });
      return undefined;
    });
    renderWithProviders(<p />, { route: `/coach/users/groups/${G_ID}/edit`, routes: routes_ });
    const name = await screen.findByLabelText('Nombre');
    expect(name).toHaveValue('Corredoras');
    expect(screen.queryByRole('group', { name: 'Integrantes' })).not.toBeInTheDocument();
    await userEvent.clear(name);
    await userEvent.type(name, 'Nuevo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.path).toBe(`/coach/groups/${G_ID}`);
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ name: 'Nuevo', objective: 'Correr 5K', description: null });
  });
});

describe('GroupDetailPage (HU-34)', () => {
  const routes_ = <Route path="/coach/users/groups/:id" element={<GroupDetailPage />} />;
  const route = `/coach/users/groups/${G_ID}`;

  it('muestra encabezado e integrantes con enlace a su ficha y estado', async () => {
    mockApi((c) => (c.path === `/coach/groups/${G_ID}` ? json({ data: detail({ description: 'Salidas de domingo' }) }) : undefined));
    renderWithProviders(<p />, { route, routes: routes_ });
    expect(await screen.findByRole('heading', { name: 'Corredoras' })).toBeInTheDocument();
    expect(screen.getByText('Correr 5K')).toBeInTheDocument();
    expect(screen.getByText('Salidas de domingo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ana Ruiz' })).toHaveAttribute('href', `/coach/users/${U1}`);
    expect(screen.getByText('Suspendida')).toBeInTheDocument();
    // HU-38: solo Ana (con el adicional) lleva la insignia de Nutrición.
    expect(screen.getAllByText('Nutrición').filter((el) => el.closest('li'))).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Grupos/ })).toHaveAttribute('href', '/coach/users/groups');
  });

  it('grupo sin integrantes muestra el estado vacío y no permite asignar', async () => {
    mockApi((c) => (c.path === `/coach/groups/${G_ID}` ? json({ data: detail({ members: [], memberCount: 0 }) }) : undefined));
    renderWithProviders(<p />, { route, routes: routes_ });
    expect(await screen.findByText('Este grupo aún no tiene integrantes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Asignar entrenamiento/ })).toBeDisabled();
  });

  it('grupo inexistente muestra "No encontramos ese grupo."', async () => {
    mockApi((c) => (c.path === `/coach/groups/${G_ID}` ? json({ statusCode: 404, message: 'Grupo no encontrado', error: 'Not Found' }, 404) : undefined));
    renderWithProviders(<p />, { route, routes: routes_ });
    expect(await screen.findByText('No encontramos ese grupo.')).toBeInTheDocument();
  });

  it('eliminar pide confirmación, avisa que las asignaciones no se borran y envía DELETE', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'DELETE') return new Response(null, { status: 204 });
      if (c.path === `/coach/groups/${G_ID}`) return json({ data: detail() });
      if (c.path === '/coach/groups') return page([]);
      return undefined;
    });
    renderWithProviders(<p />, { route, routes: routes_ });
    await userEvent.click(await screen.findByRole('button', { name: /^Eliminar$/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Las asignaciones ya hechas no se borran.');
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar grupo' }));
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    expect(calls.find((c) => c.method === 'DELETE')!.path).toBe(`/coach/groups/${G_ID}`);
    await vi.waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/coach/users/groups'));
  });

  it('cancelar la eliminación no envía nada', async () => {
    const calls = mockApi((c) => (c.path === `/coach/groups/${G_ID}` ? json({ data: detail() }) : undefined));
    renderWithProviders(<p />, { route, routes: routes_ });
    await userEvent.click(await screen.findByRole('button', { name: /^Eliminar$/ }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('editar integrantes parte de lo guardado y envía PUT con el nuevo conjunto', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'PUT') return json({ data: detail({ members: [], memberCount: 1 }) });
      if (c.path === `/coach/groups/${G_ID}`) return json({ data: detail() });
      if (c.path === '/coach/users') return usersPage();
      return undefined;
    });
    renderWithProviders(<p />, { route, routes: routes_ });
    await userEvent.click(await screen.findByRole('button', { name: 'Editar integrantes' }));
    const dialog = await screen.findByRole('dialog');
    const ana = await within(dialog).findByRole('checkbox', { name: /Ana Ruiz/ });
    expect(ana).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: /Carla Gil/ })).not.toBeChecked();
    await userEvent.click(ana);
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /Carla Gil/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar integrantes' }));
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.path).toBe(`/coach/groups/${G_ID}/members`);
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ userIds: [U2, '44444444-4444-4444-8444-444444444444'] });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Asignar a un grupo (HU-34)', () => {
  const routes_ = <Route path="/coach/users/groups/:id" element={<GroupDetailPage />} />;
  const workout = { id: 'w1', title: 'Full Body', durationMinutes: 55, difficulty: 'INTERMEDIATE', category: 'FULL_BODY', isPublished: true };

  const assignApi = (onAssign: (c: Call) => Response) =>
    mockApi((c) => {
      if (c.method === 'POST' && c.path === '/coach/workout-assignments') return onAssign(c);
      if (c.path === `/coach/groups/${G_ID}`) return json({ data: detail() });
      if (c.path === '/coach/groups') return page([summary(), summary({ id: 'g2', name: 'Tardes', memberCount: 1 })]);
      if (c.path === '/workouts') return page([workout]);
      if (c.path === '/coach/users') return usersPage();
      return undefined;
    });

  it('desde el detalle preselecciona el grupo, envía groupIds y muestra los nombres de las omitidas', async () => {
    const calls = assignApi(() =>
      json({ data: { created: [], skipped: [{ userId: U2, reason: 'La usuaria no tiene el acceso activo', name: 'Bea Paz' }] } }, 201),
    );
    renderWithProviders(<p />, { route: `/coach/users/groups/${G_ID}`, routes: routes_ });
    await userEvent.click(await screen.findByRole('button', { name: /Asignar entrenamiento/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('checkbox', { name: 'Corredoras (2 integrantes)' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Tardes (1 integrante)' })).not.toBeChecked();
    await vi.waitFor(() => expect(within(dialog).getByRole('option', { name: /Full Body/ })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText('Clase'), 'w1');
    // Sin elegir usuarias sueltas: basta el grupo.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Asignar' }));
    // Bea no está en la lista de usuarias activas del modal: el nombre viene del servidor.
    expect(await within(dialog).findByText(/Bea Paz: La usuaria no tiene el acceso activo/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ workoutId: 'w1', userIds: [], groupIds: [G_ID], scheduledTime: null });
  });

  it('en el calendario se puede asignar solo a grupos; sin grupos ni usuarias el botón está deshabilitado', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'POST' && c.path === '/coach/workout-assignments') return json({ data: { created: [], skipped: [] } }, 201);
      if (c.path === '/workout-assignments') return json({ data: [] });
      if (c.path === '/coach/groups') return page([summary()]);
      if (c.path === '/workouts') return page([workout]);
      if (c.path === '/coach/users') return usersPage();
      return undefined;
    });
    renderWithProviders(<CoachCalendarPage />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Asignar clase' }))[0]!);
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(within(dialog).getByRole('option', { name: /Full Body/ })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText('Clase'), 'w1');
    expect(within(dialog).getByRole('button', { name: 'Asignar' })).toBeDisabled();
    await userEvent.click(await within(dialog).findByRole('checkbox', { name: 'Corredoras (2 integrantes)' }));
    expect(within(dialog).getByRole('button', { name: 'Asignar' })).toBeEnabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Asignar' }));
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ userIds: [], groupIds: [G_ID] });
  });
});

describe('Rutas de grupos (HU-34)', () => {
  function renderApp(path: string) {
    mockApi((c) => {
      if (c.path === '/coach/groups') return page([summary()]);
      if (c.path === `/coach/users/${U1}`) return json({ data: { id: U1, firstName: 'Ana', lastName: 'Ruiz', email: 'ana@neo.co', status: 'ACTIVE', timezone: 'America/Bogota', weeklyGoal: 3, accessExpiresAt: null, activatedAt: null, createdAt: '2026-10-30T10:00:00.000Z' } });
      if (c.path === '/coach/users') return page([]);
      // Layout (notificaciones, mensajes) y fichas: respuestas vacías.
      return json({ data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 1 } });
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    render(
      <QueryClientProvider client={client}>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </QueryClientProvider>,
    );
    return router;
  }

  it('/coach/users/groups muestra el listado de grupos, no el detalle de una usuaria', async () => {
    const router = renderApp('/coach/users/groups');
    expect(await screen.findByRole('heading', { name: 'Grupos' })).toBeInTheDocument();
    expect((await screen.findAllByText('Corredoras')).length).toBeGreaterThan(0);
    expect(router.state.location.pathname).toBe('/coach/users/groups');
    const tabs = screen.getByRole('navigation', { name: 'Secciones de usuarias' });
    expect(within(tabs).getByRole('link', { name: 'Grupos' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Usuarias' })).not.toHaveAttribute('aria-current');
  });

  it('/coach/users/groups/create muestra el formulario de creación', async () => {
    renderApp('/coach/users/groups/create');
    expect(await screen.findByRole('heading', { name: 'Crear grupo' })).toBeInTheDocument();
  });

  it('el menú lateral mantiene "Usuarias" activo dentro de Grupos', async () => {
    renderApp('/coach/users/groups');
    await screen.findByRole('heading', { name: 'Grupos' });
    const nav = screen.getAllByRole('navigation', { name: 'Navegación del panel' })[0]!;
    expect(within(nav).getByRole('link', { name: /Usuarias/ })).toHaveAttribute('aria-current', 'page');
  });

  it('/coach/users sigue mostrando el listado de usuarias, con la pestaña Usuarias activa', async () => {
    renderApp('/coach/users');
    expect(await screen.findByRole('heading', { name: 'Usuarias' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Secciones de usuarias' });
    expect(within(tabs).getByRole('link', { name: 'Usuarias' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Grupos' })).toHaveAttribute('href', '/coach/users/groups');
  });

  it('/coach/users/:id sigue abriendo la ficha de la usuaria', async () => {
    renderApp(`/coach/users/${U1}`);
    expect(await screen.findByRole('heading', { name: /Ana Ruiz/ })).toBeInTheDocument();
  });
});
