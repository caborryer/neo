import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { routes } from '@/app/router';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { coach, json, renderWithProviders } from '@/test/utils';
import { AnnouncementsPage } from './AnnouncementsPage';
import { DeliveryHistoryPage } from './DeliveryHistoryPage';
import { GreetingsPage } from './GreetingsPage';
import { NotificationSettingsPage } from './NotificationSettingsPage';
import { TemplatesPage, renderSample } from './TemplatesPage';

interface Call { method: string; path: string; query: URLSearchParams; body: any }
function mockApi(handler: (c: Call) => Response | undefined) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const c: Call = { method: init?.method ?? 'GET', path: url.pathname.replace('/api/v1', ''), query: url.searchParams, body: init?.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    if (c.path === '/users/me') return json({ data: coach });
    const r = handler(c);
    if (!r) throw new Error(`Sin mock para ${c.method} ${c.path}`);
    return r;
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

const meta = (total: number, page = 1) => ({ page, limit: 10, total, totalPages: Math.max(1, Math.ceil(total / 10)) });
const counts = (sent = 0, failed = 0, pending = 0) => ({ sent, failed, pending, skipped: 0 });
const G1 = '11111111-1111-4111-8111-111111111111';
const G2 = '22222222-2222-4222-8222-222222222222';
const groupsList = () => json({ data: [
  { id: G1, name: 'Mañaneras', objective: 'x', description: null, memberCount: 8, createdAt: '', updatedAt: '' },
  { id: G2, name: 'Fuerza', objective: 'x', description: null, memberCount: 1, createdAt: '', updatedAt: '' },
], meta: meta(2) });
const ann = (over = {}) => ({
  id: 'a1', title: 'Clase especial', body: 'Este sábado clase abierta', audience: 'ALL', groupIds: [], recipientCount: 12, createdAt: '2026-12-01T15:00:00.000Z',
  deliveries: { PUSH: counts(9, 1, 2), EMAIL: counts(3, 0, 0) }, ...over,
});

describe('AnnouncementsPage (HU-37)', () => {
  const base = (c: Call, sent: any[] = []) => {
    if (c.path === '/coach/groups') return groupsList();
    if (c.path === '/coach/announcements' && c.method === 'GET') return json({ data: sent, meta: meta(sent.length) });
    return undefined;
  };

  it('valida título y mensaje antes de enviar', async () => {
    const calls = mockApi((c) => base(c));
    renderWithProviders(<AnnouncementsPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Revisar y enviar/ }));
    expect(await screen.findByText('El título es obligatorio')).toBeInTheDocument();
    expect(screen.getByText('El mensaje es obligatorio')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('muestra el contador de caracteres y la vista previa', async () => {
    mockApi((c) => base(c));
    renderWithProviders(<AnnouncementsPage />);
    await userEvent.type(await screen.findByLabelText('Título'), 'Hola');
    await userEvent.type(screen.getByLabelText('Mensaje'), 'Cinco');
    expect(screen.getByText('5/1000')).toBeInTheDocument();
    const preview = screen.getByRole('group', { name: 'Vista previa' });
    expect(within(preview).getByText('Hola')).toBeInTheDocument();
    expect(within(preview).getByText('Cinco')).toBeInTheDocument();
  });

  it('a todas las usuarias: confirma en un modal y envía; muestra la cantidad de destinatarias', async () => {
    const calls = mockApi((c) => (c.method === 'POST' && c.path === '/coach/announcements' ? json({ data: { id: 'a9', recipientCount: 12 } }, 201) : base(c)));
    renderWithProviders(<AnnouncementsPage />);
    await userEvent.type(await screen.findByLabelText('Título'), ' Clase especial ');
    await userEvent.type(screen.getByLabelText('Mensaje'), 'Este sábado clase abierta');
    await userEvent.click(screen.getByRole('button', { name: /Revisar y enviar/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Se enviará a todas las usuarias activas.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enviar comunicado' }));
    expect(await screen.findByText('Comunicado enviado a 12 usuarias.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ title: 'Clase especial', body: 'Este sábado clase abierta', audience: 'ALL', groupIds: [] });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('');
  });

  it('cancelar el modal no envía nada', async () => {
    const calls = mockApi((c) => base(c));
    renderWithProviders(<AnnouncementsPage />);
    await userEvent.type(await screen.findByLabelText('Título'), 'T');
    await userEvent.type(screen.getByLabelText('Mensaje'), 'M');
    await userEvent.click(screen.getByRole('button', { name: /Revisar y enviar/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('a grupos: lista los grupos con integrantes, exige elegir uno y envía sus ids', async () => {
    const calls = mockApi((c) => (c.method === 'POST' && c.path === '/coach/announcements' ? json({ data: { id: 'a9', recipientCount: 1 } }, 201) : base(c)));
    renderWithProviders(<AnnouncementsPage />);
    await userEvent.type(await screen.findByLabelText('Título'), 'T');
    await userEvent.type(screen.getByLabelText('Mensaje'), 'M');
    await userEvent.click(screen.getByLabelText('Grupos'));
    expect(await screen.findByText(/8 integrantes/)).toBeInTheDocument();
    expect(screen.getByText(/1 integrante$/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Revisar y enviar/ }));
    expect(await screen.findByText('Elige al menos un grupo')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(/Fuerza/));
    await userEvent.click(screen.getByRole('button', { name: /Revisar y enviar/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/integrantes de los grupos seleccionados \(1\)/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enviar comunicado' }));
    expect(await screen.findByText('Comunicado enviado a 1 usuaria.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ audience: 'GROUPS', groupIds: [G2] });
  });

  it('un error del servidor se muestra y el formulario conserva lo escrito', async () => {
    mockApi((c) => (c.method === 'POST' ? json({ message: 'No hay usuarias activas a quienes enviar el comunicado' }, 400) : base(c)));
    renderWithProviders(<AnnouncementsPage />);
    await userEvent.type(await screen.findByLabelText('Título'), 'T');
    await userEvent.type(screen.getByLabelText('Mensaje'), 'M');
    await userEvent.click(screen.getByRole('button', { name: /Revisar y enviar/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar comunicado' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay usuarias activas');
    expect(screen.getByLabelText('Título')).toHaveValue('T');
  });

  it('lista los comunicados enviados con sus estadísticas de envío', async () => {
    mockApi((c) => base(c, [ann(), ann({ id: 'a2', title: 'Para grupos', audience: 'GROUPS', groupIds: [G1], recipientCount: 8, deliveries: { PUSH: counts(7, 0, 1), EMAIL: counts(0, 0, 0) } })]));
    renderWithProviders(<AnnouncementsPage />);
    expect(await screen.findByText('Clase especial')).toBeInTheDocument();
    expect(screen.getByText(/Todas las usuarias activas \(12\)/)).toBeInTheDocument();
    expect(screen.getByText('9 enviados · 1 fallidos · 2 pendientes')).toBeInTheDocument();
    expect(screen.getByText('3 enviados · 0 fallidos · 0 pendientes')).toBeInTheDocument();
    expect(screen.getByText(/Grupos: Mañaneras \(8\)/)).toBeInTheDocument();
  });

  it('sin comunicados muestra el estado vacío', async () => {
    mockApi((c) => base(c));
    renderWithProviders(<AnnouncementsPage />);
    expect(await screen.findByText('Aún no has enviado comunicados')).toBeInTheDocument();
  });
});

const tpl = (over = {}) => ({
  type: 'WORKOUT_ASSIGNED', label: 'Entrenamientos asignados', title: '{saludo} {nombre}', body: 'Tienes {entrenamiento}', active: true, defaultTitle: 'Nuevo entrenamiento', defaultBody: 'Original',
  customized: true, variables: ['{saludo}', '{nombre}', '{entrenamiento}'], updatedAt: '2026-12-01T10:00:00.000Z', ...over,
});

describe('TemplatesPage (HU-37)', () => {
  it('renderSample reemplaza variables conocidas y elimina las desconocidas', () => {
    expect(renderSample('{saludo} {nombre} {desconocida} !')).toBe('¡Hola, bonitas! Ana!');
  });

  it('edita título y mensaje, inserta una variable en el cursor y guarda', async () => {
    const calls = mockApi((c) => {
      if (c.path === '/coach/notification-templates' && c.method === 'GET') return json({ data: [tpl()] });
      if (c.method === 'PUT') return json({ data: tpl(c.body) });
      return undefined;
    });
    renderWithProviders(<TemplatesPage />);
    expect(await screen.findByText('Entrenamientos asignados')).toBeInTheDocument();
    expect(screen.getByText('Personalizada')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Editar Entrenamientos asignados' }));
    const dialog = await screen.findByRole('dialog');
    const body = within(dialog).getByLabelText('Mensaje') as HTMLTextAreaElement;
    await userEvent.clear(body);
    await userEvent.type(body, 'Hola ');
    await userEvent.click(within(dialog).getByRole('button', { name: '{nombre}' }));
    expect(body.value).toBe('Hola {nombre}');
    expect(within(dialog).getByRole('group', { name: 'Vista previa' })).toHaveTextContent('Hola Ana');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.path).toBe('/coach/notification-templates/WORKOUT_ASSIGNED');
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ title: '{saludo} {nombre}', body: 'Hola {nombre}', active: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('valida los límites del servidor (título obligatorio, máximo 80)', async () => {
    const calls = mockApi((c) => (c.path === '/coach/notification-templates' ? json({ data: [tpl()] }) : undefined));
    renderWithProviders(<TemplatesPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Editar/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Título'), { target: { value: '' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('El título es obligatorio')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Título'), { target: { value: 'x'.repeat(81) } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('Máximo 80 caracteres')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('restablecer pide confirmación y llama al reset', async () => {
    const calls = mockApi((c) => {
      if (c.path === '/coach/notification-templates') return json({ data: [tpl()] });
      if (c.path.endsWith('/reset')) return json({ data: tpl({ title: 'Nuevo entrenamiento', body: 'Original', customized: false }) });
      return undefined;
    });
    renderWithProviders(<TemplatesPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Editar/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Restablecer texto original' }));
    expect(calls.some((c) => c.path.endsWith('/reset'))).toBe(false);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sí, restablecer' }));
    await waitFor(() => expect(within(dialog).getByLabelText('Mensaje')).toHaveValue('Original'));
    expect(calls.find((c) => c.path.endsWith('/reset'))!.method).toBe('POST');
    expect(calls.find((c) => c.path.endsWith('/reset'))!.path).toBe('/coach/notification-templates/WORKOUT_ASSIGNED/reset');
  });

  it('el interruptor Activa guarda el estado con el texto actual', async () => {
    const calls = mockApi((c) => {
      if (c.path === '/coach/notification-templates' && c.method === 'GET') return json({ data: [tpl()] });
      if (c.method === 'PUT') return json({ data: tpl(c.body) });
      return undefined;
    });
    renderWithProviders(<TemplatesPage />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Activa: Entrenamientos asignados' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ title: '{saludo} {nombre}', body: 'Tienes {entrenamiento}', active: false }));
  });
});

const greeting = (id: string, text: string, active = true) => ({ id, text, active, sortOrder: 1, createdAt: '2026-12-01T10:00:00.000Z' });

describe('GreetingsPage (HU-37)', () => {
  it('agrega un saludo nuevo', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'POST') return json({ data: greeting('g2', c.body.text) }, 201);
      if (c.path === '/coach/greetings') return json({ data: [greeting('g1', '¡Hola, bonitas!')] });
      return undefined;
    });
    renderWithProviders(<GreetingsPage />);
    expect(await screen.findByText('¡Hola, bonitas!')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Nuevo saludo'), 'Hola, reinas');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ text: 'Hola, reinas', active: true }));
    await waitFor(() => expect(screen.getByLabelText('Nuevo saludo')).toHaveValue(''));
  });

  it('valida el largo máximo de 60 y que no esté vacío', async () => {
    const calls = mockApi((c) => (c.path === '/coach/greetings' ? json({ data: [greeting('g1', 'Hola')] }) : undefined));
    renderWithProviders(<GreetingsPage />);
    await screen.findByText('Hola');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(await screen.findByText('El saludo es obligatorio')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nuevo saludo'), { target: { value: 'x'.repeat(61) } });
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(await screen.findByText('Máximo 60 caracteres')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('edita el texto de un saludo', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'PATCH') return json({ data: greeting('g1', c.body.text) });
      if (c.path === '/coach/greetings') return json({ data: [greeting('g1', 'Hola'), greeting('g2', 'Ey')] });
      return undefined;
    });
    renderWithProviders(<GreetingsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Hola' }));
    const input = screen.getByLabelText('Texto del saludo');
    await userEvent.clear(input);
    await userEvent.type(input, 'Hola, equipo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ text: 'Hola, equipo' }));
    expect(calls.find((c) => c.method === 'PATCH')!.path).toBe('/coach/greetings/g1');
  });

  it('eliminar pide confirmación', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'DELETE') return json({ data: { deleted: true } });
      if (c.path === '/coach/greetings') return json({ data: [greeting('g1', 'Hola'), greeting('g2', 'Ey')] });
      return undefined;
    });
    renderWithProviders(<GreetingsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar Ey' }));
    const dialog = await screen.findByRole('dialog');
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'DELETE')?.path).toBe('/coach/greetings/g2'));
  });

  it('muestra el error del servidor al desactivar o eliminar el último saludo activo', async () => {
    const LAST = 'Debe quedar al menos un saludo activo';
    mockApi((c) => {
      if (c.method === 'PATCH' || c.method === 'DELETE') return json({ message: LAST }, 400);
      if (c.path === '/coach/greetings') return json({ data: [greeting('g1', 'Hola')] });
      return undefined;
    });
    renderWithProviders(<GreetingsPage />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Activo: Hola' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(LAST);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar Hola' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('alert')).toHaveTextContent(LAST);
  });
});

describe('NotificationSettingsPage (HU-37)', () => {
  const settings = { workoutReminderEnabled: true, dailyChallengeReminderEnabled: true, quietHoursStart: '21:00', quietHoursEnd: '07:00' };

  it('carga los ajustes, explica el horario silencioso y guarda los cambios', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'PUT') return json({ data: c.body });
      if (c.path === '/coach/notification-settings') return json({ data: settings });
      return undefined;
    });
    renderWithProviders(<NotificationSettingsPage />);
    expect(await screen.findByText(/No se envían push ni correos en este horario; se envían al terminar/)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Guardar ajustes' });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByLabelText(/Recordatorios del reto diario/));
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '22:30' } });
    await userEvent.click(save);
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ ...settings, dailyChallengeReminderEnabled: false, quietHoursStart: '22:30' }));
    expect(await screen.findByText('Ajustes guardados.')).toBeInTheDocument();
  });

  it('no envía una hora vacía', async () => {
    const calls = mockApi((c) => (c.path === '/coach/notification-settings' ? json({ data: settings }) : undefined));
    renderWithProviders(<NotificationSettingsPage />);
    fireEvent.change(await screen.findByLabelText('Hasta'), { target: { value: '' } });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar ajustes' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });
});

describe('DeliveryHistoryPage (HU-37)', () => {
  const delivery = (over = {}) => ({
    id: 'd1', createdAt: '2026-12-01T15:00:00.000Z', sentAt: null, nextAttemptAt: '2026-12-01T15:00:00.000Z', user: { id: 'u1', firstName: 'Ana', lastName: 'Ruiz' },
    channel: 'PUSH', type: 'WORKOUT_REMINDER', status: 'FAILED', attempts: 5, lastError: 'Suscripción vencida (410) y un texto bastante largo del proveedor', ...over,
  });

  it('muestra la tabla con tipo traducido, estado en texto, intentos y error', async () => {
    mockApi((c) => (c.path === '/coach/notification-deliveries' ? json({ data: [delivery(), delivery({ id: 'd2', status: 'SENT', channel: 'EMAIL', lastError: null, attempts: 1 })], meta: meta(2) }) : undefined));
    renderWithProviders(<DeliveryHistoryPage />);
    expect(await screen.findByText('Ana Ruiz', { selector: 'td' }).catch(() => screen.findAllByText('Ana Ruiz'))).toBeTruthy();
    expect(screen.getAllByText('Recordatorio de entrenamiento').length).toBeGreaterThan(0);
    expect(screen.getByText('Fallido', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Enviado', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByTitle(/Suscripción vencida/)).toBeInTheDocument();
  });

  it('los filtros se envían al servidor y vuelven a la página 1', async () => {
    const calls = mockApi((c) => (c.path === '/coach/notification-deliveries' ? json({ data: [delivery()], meta: { page: 1, limit: 20, total: 40, totalPages: 2 } }) : undefined));
    renderWithProviders(<DeliveryHistoryPage />);
    await screen.findByText('Página 1 de 2');
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(calls.at(-1)!.query.get('page')).toBe('2'));
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'FAILED');
    await userEvent.selectOptions(screen.getByLabelText('Canal'), 'EMAIL');
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'ANNOUNCEMENT');
    await waitFor(() => {
      const q = calls.at(-1)!.query;
      expect(q.get('status')).toBe('FAILED');
      expect(q.get('channel')).toBe('EMAIL');
      expect(q.get('type')).toBe('ANNOUNCEMENT');
      expect(q.get('page')).toBe('1');
    });
  });

  it('sin envíos muestra el estado vacío; con filtros, "Sin resultados"', async () => {
    mockApi((c) => (c.path === '/coach/notification-deliveries' ? json({ data: [], meta: meta(0) }) : undefined));
    renderWithProviders(<DeliveryHistoryPage />);
    expect(await screen.findByText('Aún no hay envíos')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'SENT');
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
  });
});

describe('Rutas /coach/notifications/* y menú', () => {
  function renderApp(path: string) {
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <SessionProvider><RouterProvider router={router} /></SessionProvider>
      </QueryClientProvider>,
    );
  }
  const handler = (c: Call) => {
    if (c.path === '/coach/groups') return groupsList();
    if (c.path === '/coach/announcements') return json({ data: [], meta: meta(0) });
    if (c.path === '/coach/notification-settings') return json({ data: { workoutReminderEnabled: true, dailyChallengeReminderEnabled: true, quietHoursStart: '21:00', quietHoursEnd: '07:00' } });
    if (c.path === '/coach/notification-deliveries') return json({ data: [], meta: meta(0) });
    if (c.path === '/coach/greetings' || c.path === '/coach/notification-templates') return json({ data: [] });
    return json({ data: { count: 0 } });
  };

  it('el menú lateral tiene «Notificaciones» y la campana lleva a la bandeja propia', async () => {
    mockApi(handler);
    renderApp('/coach/notifications');
    const navs = await screen.findAllByRole('navigation', { name: 'Navegación del panel' });
    expect(within(navs[0]!).getByRole('link', { name: 'Notificaciones' })).toHaveAttribute('href', '/coach/notifications');
    expect(await screen.findByText('Aún no has enviado comunicados')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /notificaciones/i }).some((a) => a.getAttribute('href') === '/coach/inbox')).toBe(true);
  });

  it.each([
    ['/coach/notifications', 'Nuevo comunicado', 'Comunicados'],
    ['/coach/notifications/templates', 'Personaliza el texto de cada aviso', 'Plantillas'],
    ['/coach/notifications/greetings', 'Agregar saludo', 'Saludos'],
    ['/coach/notifications/settings', 'Ajustes de avisos', 'Ajustes'],
    ['/coach/notifications/history', 'Aún no hay envíos', 'Historial'],
  ])('%s muestra su pestaña activa', async (path, text, tab) => {
    mockApi(handler);
    renderApp(path);
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Secciones de notificaciones' });
    expect(within(tabs).getAllByRole('link').map((a) => a.textContent)).toEqual(['Comunicados', 'Plantillas', 'Saludos', 'Ajustes', 'Historial']);
    expect(within(tabs).getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
  });
});
