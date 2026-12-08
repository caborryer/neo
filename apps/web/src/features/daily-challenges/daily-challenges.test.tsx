import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, RouterProvider, createMemoryRouter } from 'react-router-dom';
import type {
  DailyChallengeCoachDetailDto,
  DailyChallengeCoachSummaryDto,
  DailyChallengeMyEnrollmentDto,
  DailyChallengeTemplateDto,
  DailyChallengeUserDetailDto,
  DailyChallengeUserSummaryDto,
  NotificationDto,
} from '@neo/shared-types';
import { routes } from '@/app/router';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { UserChallengesPage } from '@/features/challenges/UserChallengesPage';
import { targetOf } from '@/features/notifications/NotificationsPage';
import { coach, json, member, renderWithProviders } from '@/test/utils';
import { CoachDailyChallengeDetailPage } from './CoachDailyChallengeDetailPage';
import { CoachDailyChallengesPage } from './CoachDailyChallengesPage';
import { DailyChallengeDetailPage } from './DailyChallengeDetailPage';
import { DailyChallengeFormPage } from './DailyChallengeFormPage';
import { DailyChallengeHistoryPage } from './DailyChallengeHistoryPage';

const D_ID = '55555555-5555-4555-8555-555555555555';
const U1 = '11111111-1111-4111-8111-111111111111';

interface Call { method: string; path: string; query: URLSearchParams; body: any }
type Handler = (c: Call) => Response | Promise<Response> | undefined;

function mockApi(handler: Handler, me: unknown = member) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const c: Call = { method: (init as RequestInit | undefined)?.method ?? 'GET', path: url.pathname.replace('/api/v1', ''), query: url.searchParams, body: init?.body ? JSON.parse(init.body as string) : undefined };
    calls.push(c);
    if (c.path === '/users/me') return json({ data: me });
    const r = handler(c);
    if (!r) throw new Error(`Sin mock para ${c.method} ${c.path}`);
    return r;
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

const page = (data: unknown[]) => json({ data, meta: { page: 1, limit: 50, total: data.length, totalPages: 1 } });
const N = 5;

const days = (n = N) =>
  Array.from({ length: n }, (_, i) => ({
    dayNumber: i + 1,
    name: `Plancha ${i + 1}`,
    description: `Descripción del día ${i + 1}`,
    instructions: 'Alinea el cuerpo\nContrae el abdomen\nRespira con calma',
    durationSeconds: 30,
    durationNote: i === 1 ? 'cada lado' : null,
    imageUrl: null,
    imageAssetId: null,
  }));

const myState = (over: Partial<DailyChallengeMyEnrollmentDto> = {}): DailyChallengeMyEnrollmentDto => ({
  enrollmentId: 'e1', status: 'IN_PROGRESS' as DailyChallengeMyEnrollmentDto['status'], currentDay: 3, completedDays: 2, percent: 40,
  startedOn: '2026-12-01', completedAt: null, completedDayNumbers: [1, 2], ...over,
});

const userDetail = (over: Partial<DailyChallengeUserDetailDto> = {}): DailyChallengeUserDetailDto => ({
  id: D_ID, name: 'Plancha 5 días', description: 'Reto de plancha', coverUrl: null, dayCount: N, days: days(), my: myState(), ...over,
});

const userSummary = (over: Partial<DailyChallengeUserSummaryDto> = {}): DailyChallengeUserSummaryDto => ({
  id: D_ID, name: 'Plancha 30 días', description: null, coverUrl: null, dayCount: 30,
  my: { enrollmentId: 'e1', status: 'IN_PROGRESS' as never, currentDay: 12, completedDays: 9, percent: 30 }, ...over,
});

const coachSummary = (over: Partial<DailyChallengeCoachSummaryDto> = {}): DailyChallengeCoachSummaryDto => ({
  id: D_ID, name: 'Plancha 30 días', description: null, coverUrl: null, coverAssetId: null, published: true, dayCount: 30,
  activeCount: 2, completedCount: 1, enrollmentCount: 3, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', ...over,
});

const coachDetail = (over: Partial<DailyChallengeCoachDetailDto> = {}): DailyChallengeCoachDetailDto => ({
  ...coachSummary({ dayCount: 3 }),
  days: days(3),
  participants: [
    { enrollmentId: 'e1', user: { id: U1, firstName: 'Ana', lastName: 'Ruiz' }, status: 'IN_PROGRESS' as never, startedOn: '2026-12-01', completedDays: 2, currentDay: 3, completedAt: null },
    { enrollmentId: 'e2', user: { id: 'u2', firstName: 'Eva', lastName: 'Paz' }, status: 'COMPLETED' as never, startedOn: '2026-11-01', completedDays: 3, currentDay: 3, completedAt: '2026-11-04T12:00:00.000Z' },
  ],
  ...over,
});

const template = (): DailyChallengeTemplateDto => ({
  key: 'plancha-abdominal-30',
  name: 'Plancha abdominal 30 días',
  description: 'Reto progresivo de 30 días con variaciones de plancha.',
  days: Array.from({ length: 30 }, (_, i) => ({ dayNumber: i + 1, name: `Variación ${i + 1}`, description: 'Trabaja el abdomen.', instructions: 'Alinea el cuerpo\nContrae el abdomen', durationSeconds: 15 + i, durationNote: i === 27 ? 'cada lado' : null })),
});

const detailRoute = <Route path="/app/daily-challenges/:id" element={<DailyChallengeDetailPage />} />;
const openDetail = () => renderWithProviders(<p />, { route: `/app/daily-challenges/${D_ID}`, routes: detailRoute });

describe('Retos diarios · lista de la usuaria (HU-36)', () => {
  it('la sección "Retos diarios" muestra N días, "Día X de N" y el progreso, junto a la lista de retos por fechas', async () => {
    mockApi((c) =>
      c.path === '/daily-challenges' ? page([userSummary(), userSummary({ id: 'd2', name: 'Estiramientos 7 días', dayCount: 7, my: null })])
      : c.path === '/challenges' ? page([])
      : undefined,
    );
    renderWithProviders(<UserChallengesPage />);
    expect(await screen.findByRole('heading', { name: 'Retos diarios' })).toBeInTheDocument();
    expect(await screen.findByText('Plancha 30 días')).toBeInTheDocument();
    expect(screen.getByText('30 días')).toBeInTheDocument();
    expect(screen.getByText('Día 12 de 30')).toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: /Plancha 30 días/ })).toBeInTheDocument();
    expect(screen.getByText('7 días')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Plancha 30 días/ })).toHaveAttribute('href', `/app/daily-challenges/${D_ID}`);
    expect(screen.getByRole('link', { name: /Historial de retos completados/ })).toHaveAttribute('href', '/app/daily-challenges/history');
    // La lista existente sigue funcionando.
    expect(await screen.findByText('Aún no hay retos')).toBeInTheDocument();
  });

  it('si fallan los retos diarios, ofrece reintentar sin romper el resto de la página', async () => {
    mockApi((c) => (c.path === '/daily-challenges' ? json({ message: 'x' }, 500) : c.path === '/challenges' ? page([]) : undefined));
    renderWithProviders(<UserChallengesPage />);
    expect(await screen.findByText('No pudimos cargar los retos diarios.')).toBeInTheDocument();
    expect(await screen.findByText('Aún no hay retos')).toBeInTheDocument();
  });
});

describe('Retos diarios · detalle de la usuaria (HU-36)', () => {
  it('sin empezar: descripción, nota de salud, vista previa de días y "Empezar reto" que hace POST join', async () => {
    let started = false;
    const calls = mockApi((c) => {
      if (c.method === 'POST' && c.path === `/daily-challenges/${D_ID}/join`) { started = true; return json({ data: userDetail() }, 201); }
      if (c.path === `/daily-challenges/${D_ID}`) return json({ data: started ? userDetail() : userDetail({ my: null }) });
      return page([]);
    });
    openDetail();
    expect(await screen.findByRole('heading', { name: 'Plancha 5 días' })).toBeInTheDocument();
    expect(screen.getByText('Sin empezar')).toBeInTheDocument();
    expect(screen.getByText('Reto de plancha')).toBeInTheDocument();
    expect(screen.getByText(/Los tiempos son orientativos\. Adapta la duración a tu condición/)).toBeInTheDocument();
    expect(screen.getByText('Ver los 5 días del reto')).toBeInTheDocument();
    expect(screen.queryByLabelText('Marcar reto como completado')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Empezar reto' }));
    expect(await screen.findByText('Reto de hoy')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === `/daily-challenges/${D_ID}/join`)).toBe(true);
    expect(screen.getByText('En progreso')).toBeInTheDocument();
  });

  it('en progreso: encabezado con insignia, X/N días, porcentaje y barra de progreso accesible', async () => {
    mockApi(() => json({ data: userDetail() }));
    openDetail();
    expect(await screen.findByText('En progreso')).toBeInTheDocument();
    expect(screen.getByText('2/5 días')).toBeInTheDocument();
    expect(screen.getByText('40% completado')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '2');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    expect(bar).toHaveAccessibleName(/40% completado/);
    expect(screen.getByText(/Los tiempos son orientativos/)).toBeInTheDocument();
  });

  it('"Reto de hoy": muestra el día actual con descripción, instrucciones numeradas y duración', async () => {
    mockApi(() => json({ data: userDetail() }));
    openDetail();
    expect(await screen.findByText('Reto de hoy')).toBeInTheDocument();
    expect(screen.getByText('Día 3 de 5')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Plancha 3' })).toBeInTheDocument();
    expect(screen.getByText('Descripción del día 3')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').some((li) => li.textContent === 'Contrae el abdomen')).toBe(true);
    expect(screen.getByText('30 segundos')).toBeInTheDocument();
    expect(screen.getByLabelText('Marcar reto como completado')).not.toBeChecked();
  });

  it('marcar el día de hoy: actualiza la interfaz de inmediato (optimista), deshabilita mientras espera y hace PUT', async () => {
    let state = userDetail();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const calls = mockApi(async (c) => {
      if (c.method === 'PUT' && c.path === `/daily-challenges/${D_ID}/days/3/complete`) {
        await gate;
        state = userDetail({ my: myState({ completedDayNumbers: [1, 2, 3], completedDays: 3, percent: 60 }) });
        return json({ data: state.my });
      }
      return json({ data: state });
    });
    openDetail();
    const box = await screen.findByLabelText('Marcar reto como completado');
    await userEvent.click(box);
    // Optimista: ya figura marcado y con 3/5 antes de que el servidor responda.
    await waitFor(() => expect(box).toBeChecked());
    expect(box).toBeDisabled();
    expect(screen.getByText('3/5 días')).toBeInTheDocument();
    expect(screen.getByText('60% completado')).toBeInTheDocument();
    expect(screen.getByText('¡Hecho por hoy!')).toBeInTheDocument();
    release();
    await waitFor(() => expect(box).not.toBeDisabled());
    expect(box).toBeChecked();
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Día 3, hoy, completado' })).toBeInTheDocument();
  });

  it('si el servidor rechaza la marca, revierte el cambio y muestra el motivo', async () => {
    mockApi((c) => {
      if (c.method === 'PUT') return json({ statusCode: 400, message: 'Este día aún no está disponible', error: 'Bad Request', details: [] }, 400);
      return json({ data: userDetail() });
    });
    openDetail();
    const box = await screen.findByLabelText('Marcar reto como completado');
    await userEvent.click(box);
    expect(await screen.findByRole('alert')).toHaveTextContent('Este día aún no está disponible');
    await waitFor(() => expect(box).not.toBeChecked());
    expect(screen.getByText('2/5 días')).toBeInTheDocument();
  });

  it('con el día de hoy ya hecho muestra "¡Hecho por hoy!" y permite desmarcar (DELETE)', async () => {
    let state = userDetail({ my: myState({ completedDayNumbers: [1, 2, 3], completedDays: 3, percent: 60 }) });
    const calls = mockApi((c) => {
      if (c.method === 'DELETE') { state = userDetail(); return json({ data: state.my }); }
      return json({ data: state });
    });
    openDetail();
    const box = await screen.findByLabelText('Marcar reto como completado');
    expect(box).toBeChecked();
    expect(screen.getByText('¡Hecho por hoy!')).toBeInTheDocument();
    await userEvent.click(box);
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === `/daily-challenges/${D_ID}/days/3/complete`)).toBe(true));
    await waitFor(() => expect(screen.queryByText('¡Hecho por hoy!')).not.toBeInTheDocument());
  });

  it('calendario: completados, hoy, pendientes pasados y días futuros bloqueados (deshabilitados) con etiquetas accesibles', async () => {
    mockApi(() => json({ data: userDetail({ my: myState({ currentDay: 3, completedDayNumbers: [2], completedDays: 1, percent: 20 }) }) }));
    openDetail();
    await screen.findByText('Tu calendario de progreso');
    expect(screen.getByRole('button', { name: 'Día 1, pendiente' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Día 2, completado' })).toBeEnabled();
    const today = screen.getByRole('button', { name: 'Día 3, hoy, pendiente' });
    expect(today).toBeEnabled();
    expect(today).toHaveAttribute('aria-current', 'date');
    for (const n of [4, 5]) {
      const locked = screen.getByRole('button', { name: `Día ${n}, bloqueado` });
      expect(locked).toBeDisabled();
    }
  });

  it('ponerse al día: elegir un día pasado muestra su tarjeta y permite marcarlo (PUT de ese día)', async () => {
    let state = userDetail({ my: myState({ completedDayNumbers: [2], completedDays: 1, percent: 20 }) });
    const calls = mockApi((c) => {
      if (c.method === 'PUT' && c.path === `/daily-challenges/${D_ID}/days/1/complete`) {
        state = userDetail({ my: myState({ completedDayNumbers: [1, 2], completedDays: 2, percent: 40 }) });
        return json({ data: state.my });
      }
      return json({ data: state });
    });
    openDetail();
    await userEvent.click(await screen.findByRole('button', { name: 'Día 1, pendiente' }));
    expect(screen.getByText('Reto del día 1')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Plancha 1' })).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Marcar reto como completado'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === `/daily-challenges/${D_ID}/days/1/complete`)).toBe(true));
    expect(await screen.findByRole('button', { name: 'Día 1, completado' })).toBeInTheDocument();
  });

  it('un día bloqueado no hace nada al hacer clic', async () => {
    const calls = mockApi(() => json({ data: userDetail() }));
    openDetail();
    await userEvent.click(await screen.findByRole('button', { name: 'Día 5, bloqueado' }));
    expect(screen.getByText('Reto de hoy')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('reto completado: celebración (role status), fecha, "Volver a empezar" (POST join) y enlace al historial', async () => {
    let restarted = false;
    const done = userDetail({ my: myState({ status: 'COMPLETED' as never, currentDay: 5, completedDays: 5, percent: 100, completedDayNumbers: [1, 2, 3, 4, 5], completedAt: '2026-12-05T15:00:00.000Z' }) });
    const calls = mockApi((c) => {
      if (c.method === 'POST' && c.path === `/daily-challenges/${D_ID}/join`) { restarted = true; return json({ data: userDetail({ my: myState({ currentDay: 1, completedDays: 0, percent: 0, completedDayNumbers: [] }) }) }, 201); }
      return json({ data: restarted ? userDetail({ my: myState({ currentDay: 1, completedDays: 0, percent: 0, completedDayNumbers: [] }) }) : done });
    });
    openDetail();
    await screen.findByText('¡Felicitaciones! Completaste los 5 días');
    const celebration = screen.getAllByRole('status').find((el) => el.textContent?.includes('Felicitaciones'))!;
    expect(within(celebration).getByRole('heading', { name: '¡Felicitaciones! Completaste los 5 días' })).toBeInTheDocument();
    expect(celebration).toHaveTextContent(/dic/);
    expect(screen.getAllByText('Completado').length).toBeGreaterThan(0);
    expect(screen.getByText('100% completado')).toBeInTheDocument();
    expect(within(celebration).getByRole('link', { name: 'Historial de retos completados' })).toHaveAttribute('href', '/app/daily-challenges/history');
    expect(screen.getByLabelText('Marcar reto como completado')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Abandonar reto' })).not.toBeInTheDocument();
    await userEvent.click(within(celebration).getByRole('button', { name: 'Volver a empezar' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/join'))).toBe(true));
    expect(await screen.findByText('Reto de hoy')).toBeInTheDocument();
    expect(screen.getByText('0/5 días')).toBeInTheDocument();
  });

  it('abandonar: pide confirmación, no hace nada si cancelas y con "Sí, abandonar" hace POST y vuelve a Retos', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'POST' && c.path === `/daily-challenges/${D_ID}/abandon`) return json({ data: { id: 'e1', status: 'ABANDONED' } });
      if (c.path === `/daily-challenges/${D_ID}`) return json({ data: userDetail() });
      return page([]);
    });
    const routes_ = (
      <>
        <Route path="/app/daily-challenges/:id" element={<DailyChallengeDetailPage />} />
        <Route path="/app/challenges" element={<p>Pantalla de retos</p>} />
      </>
    );
    renderWithProviders(<p />, { route: `/app/daily-challenges/${D_ID}`, routes: routes_ });
    await userEvent.click(await screen.findByRole('button', { name: 'Abandonar reto' }));
    const dialog = screen.getByRole('dialog', { name: '¿Abandonar el reto?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/abandon'))).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Abandonar reto' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, abandonar' }));
    expect(await screen.findByText('Pantalla de retos')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/abandon'))).toHaveLength(1);
  });

  it('un reto que no existe o no está publicado muestra "No encontramos ese reto."', async () => {
    mockApi(() => json({ statusCode: 404, message: 'Reto no encontrado', error: 'Not Found', details: [] }, 404));
    openDetail();
    expect(await screen.findByText('No encontramos ese reto.')).toBeInTheDocument();
  });

  it('al empezar, un 409 (ya lo estás haciendo) muestra el mensaje del servidor', async () => {
    mockApi((c) => (c.method === 'POST' ? json({ statusCode: 409, message: 'Ya estás haciendo este reto', error: 'Conflict', details: [] }, 409) : json({ data: userDetail({ my: null }) })));
    openDetail();
    await userEvent.click(await screen.findByRole('button', { name: 'Empezar reto' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya estás haciendo este reto');
  });
});

describe('Retos diarios · historial (HU-36)', () => {
  it('lista los retos completados con fechas de inicio y finalización y días', async () => {
    mockApi(() => json({ data: [{ enrollmentId: 'e1', challengeId: D_ID, name: 'Plancha 30 días', startedOn: '2026-11-01', completedAt: '2026-11-30T15:00:00.000Z', dayCount: 30 }] }));
    renderWithProviders(<DailyChallengeHistoryPage />);
    expect(await screen.findByRole('heading', { name: 'Plancha 30 días' })).toBeInTheDocument();
    expect(screen.getByText('30 días')).toBeInTheDocument();
    expect(screen.getByText('Fecha de inicio')).toBeInTheDocument();
    expect(screen.getByText('Fecha de finalización')).toBeInTheDocument();
    expect(screen.getByText(/1 de nov/)).toBeInTheDocument();
    expect(screen.getByText(/30 de nov/)).toBeInTheDocument();
  });

  it('sin retos completados muestra el estado vacío', async () => {
    mockApi(() => json({ data: [] }));
    renderWithProviders(<DailyChallengeHistoryPage />);
    expect(await screen.findByText('Aún no completas ningún reto diario')).toBeInTheDocument();
  });
});

describe('Retos diarios · notificaciones (HU-36)', () => {
  const n = (type: string, data: Record<string, unknown> | null): NotificationDto => ({ id: 'n1', type: type as never, title: 't', message: 'm', data, readAt: null, createdAt: '2026-12-01T10:00:00Z' });
  it('los avisos con dailyChallengeId llevan al detalle del reto diario; challengeId conserva su comportamiento', () => {
    expect(targetOf(n('CHALLENGE_PUBLISHED', { dailyChallengeId: D_ID }), false)).toBe(`/app/daily-challenges/${D_ID}`);
    expect(targetOf(n('CHALLENGE_COMPLETED', { dailyChallengeId: D_ID, enrollmentId: 'e1' }), false)).toBe(`/app/daily-challenges/${D_ID}`);
    expect(targetOf(n('CHALLENGE_PUBLISHED', { challengeId: 'abc' }), false)).toBe('/app/challenges/abc');
    expect(targetOf(n('CHALLENGE_COMPLETED', null), false)).toBe('/app/challenges');
  });
});

describe('Retos diarios · Coach (HU-36)', () => {
  it('lista con nombre, N días, estado, participantes y acciones; publicar/despublicar hace PATCH', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'PATCH') return json({ data: coachDetail() });
      return c.path === '/coach/daily-challenges' ? page([coachSummary(), coachSummary({ id: 'd2', name: 'Borrador X', published: false, dayCount: 7, activeCount: 0, completedCount: 0, enrollmentCount: 0 })]) : undefined;
    }, coach);
    renderWithProviders(<CoachDailyChallengesPage />);
    expect(await screen.findByText('Plancha 30 días')).toBeInTheDocument();
    expect(screen.getByText('30 días')).toBeInTheDocument();
    expect(screen.getByText('Publicado')).toBeInTheDocument();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
    expect(screen.getByText(/2 en curso · 1 completaron/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar Plancha 30 días' }).closest('a')).toHaveAttribute('href', `/coach/challenges/daily/${D_ID}/edit`);
    const tabs = screen.getByRole('navigation', { name: 'Tipos de retos' });
    expect(within(tabs).getByRole('link', { name: 'Retos diarios' })).toHaveAttribute('href', '/coach/challenges/daily');
    expect(within(tabs).getByRole('link', { name: 'Retos por fechas' })).toHaveAttribute('href', '/coach/challenges');
    await userEvent.click(screen.getByRole('button', { name: 'Despublicar Plancha 30 días' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: `/coach/daily-challenges/${D_ID}`, body: { published: false } }));
    await userEvent.click(screen.getByRole('button', { name: 'Publicar Borrador X' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH').at(-1)).toMatchObject({ path: '/coach/daily-challenges/d2', body: { published: true } }));
  });

  it('sin retos diarios muestra el estado vacío con acción para crear', async () => {
    mockApi((c) => (c.path === '/coach/daily-challenges' ? page([]) : undefined), coach);
    renderWithProviders(<CoachDailyChallengesPage />);
    expect(await screen.findByText('Aún no tienes retos diarios')).toBeInTheDocument();
  });

  it('la búsqueda se envía al backend', async () => {
    const calls = mockApi((c) => (c.path === '/coach/daily-challenges' ? page([coachSummary()]) : undefined), coach);
    renderWithProviders(<CoachDailyChallengesPage />);
    await screen.findByText('Plancha 30 días');
    await userEvent.type(screen.getByLabelText('Buscar reto diario por nombre'), 'plan');
    await waitFor(() => expect(calls.filter((c) => c.path === '/coach/daily-challenges').at(-1)!.query.get('search')).toBe('plan'));
  });

  it('crear con la plantilla precarga el formulario y el POST lleva los 30 días', async () => {
    const calls = mockApi((c) => {
      if (c.path === '/coach/daily-challenges/templates') return json({ data: [template()] });
      if (c.method === 'POST' && c.path === '/coach/daily-challenges') return json({ data: coachDetail() }, 201);
      return page([]);
    }, coach);
    renderWithProviders(<p />, { route: '/coach/challenges/daily/create', routes: <Route path="/coach/challenges/daily/create" element={<DailyChallengeFormPage />} /> });
    await userEvent.click(await screen.findByRole('button', { name: /Usar plantilla: Plancha abdominal 30 días/ }));
    await waitFor(() => expect(screen.getByText('Días del reto (30)')).toBeInTheDocument());
    expect(screen.getByDisplayValue('Plancha abdominal 30 días')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Crear reto' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/coach/daily-challenges')).toBe(true));
    const body = calls.find((c) => c.method === 'POST')!.body;
    expect(body.name).toBe('Plancha abdominal 30 días');
    expect(body.published).toBe(false);
    expect(body.days).toHaveLength(30);
    expect(body.days.map((d: { dayNumber: number }) => d.dayNumber)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(body.days[0]).toMatchObject({ name: 'Variación 1', durationSeconds: 15, durationNote: null, imageAssetId: null });
    expect(body.days[27]).toMatchObject({ durationNote: 'cada lado' });
  });

  it('crear a mano: agregar y quitar días, y los errores de validación aparecen en el día correspondiente', async () => {
    const calls = mockApi(() => page([]), coach);
    renderWithProviders(<p />, { route: '/coach/challenges/daily/create', routes: <Route path="/coach/challenges/daily/create" element={<DailyChallengeFormPage />} /> });
    expect(await screen.findByText('Días del reto (1)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar día' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agregar día' }));
    expect(screen.getByText('Días del reto (3)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar último día' }));
    expect(screen.getByText('Días del reto (2)')).toBeInTheDocument();
    await userEvent.type(screen.getAllByLabelText('Nombre')[0]!, 'Mi reto');
    await userEvent.click(screen.getByRole('button', { name: 'Crear reto' }));
    // Nada se envía; cada día vacío muestra sus errores.
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    const group2 = screen.getByRole('group', { name: 'Datos del día 2' });
    expect(within(group2).getByText('El nombre es obligatorio')).toBeInTheDocument();
    expect(within(group2).getByText('La duración es obligatoria')).toBeInTheDocument();
    expect(within(group2).getByText('Las instrucciones son obligatorias')).toBeInTheDocument();
  });

  it('los errores del servidor con ruta days.N.campo se muestran en el día correcto', async () => {
    mockApi((c) => {
      if (c.path === '/coach/daily-challenges/templates') return json({ data: [template()] });
      if (c.method === 'POST') return json({ statusCode: 400, message: 'Validation failed', error: 'Bad Request', details: [{ field: 'days.1.name', message: 'Nombre ya usado' }] }, 400);
      return page([]);
    }, coach);
    renderWithProviders(<p />, { route: '/coach/challenges/daily/create', routes: <Route path="/coach/challenges/daily/create" element={<DailyChallengeFormPage />} /> });
    await userEvent.click(await screen.findByRole('button', { name: /Usar plantilla/ }));
    await screen.findByText('Días del reto (30)');
    await userEvent.click(screen.getByRole('button', { name: 'Crear reto' }));
    const group = await screen.findByRole('group', { name: 'Datos del día 2' });
    expect(await within(group).findByText('Nombre ya usado')).toBeInTheDocument();
  });

  it('editar con participaciones: no se puede cambiar la cantidad de días, pero sí los textos', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'PATCH') return json({ data: coachDetail() });
      if (c.path === `/coach/daily-challenges/${D_ID}`) return json({ data: coachDetail() });
      return page([]);
    }, coach);
    renderWithProviders(<p />, { route: `/coach/challenges/daily/${D_ID}/edit`, routes: <Route path="/coach/challenges/daily/:id/edit" element={<DailyChallengeFormPage />} /> });
    expect(await screen.findByText('Días del reto (3)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar día' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Quitar último día' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Ya hay usuarias en este reto: no puedes cambiar la cantidad de días');
    expect(screen.queryByRole('button', { name: /Usar plantilla/ })).not.toBeInTheDocument();
    const name = screen.getByDisplayValue('Plancha 30 días');
    await userEvent.clear(name);
    await userEvent.type(name, 'Plancha renovada');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toBeDefined());
    const body = calls.find((c) => c.method === 'PATCH')!.body;
    expect(body.name).toBe('Plancha renovada');
    expect(body.days).toHaveLength(3);
  });

  it('editar sin participaciones permite agregar y quitar días', async () => {
    mockApi((c) => (c.path === `/coach/daily-challenges/${D_ID}` ? json({ data: coachDetail({ enrollmentCount: 0, participants: [] }) }) : page([])), coach);
    renderWithProviders(<p />, { route: `/coach/challenges/daily/${D_ID}/edit`, routes: <Route path="/coach/challenges/daily/:id/edit" element={<DailyChallengeFormPage />} /> });
    await screen.findByText('Días del reto (3)');
    expect(screen.getByRole('button', { name: 'Agregar día' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Quitar último día' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('detalle de la Coach: días, participantes con X/N y estado; no se puede eliminar con participaciones', async () => {
    mockApi((c) => (c.path === `/coach/daily-challenges/${D_ID}` ? json({ data: coachDetail() }) : undefined), coach);
    renderWithProviders(<p />, { route: `/coach/challenges/daily/${D_ID}`, routes: <Route path="/coach/challenges/daily/:id" element={<CoachDailyChallengeDetailPage />} /> });
    expect(await screen.findByRole('heading', { name: 'Plancha 30 días' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Participantes del reto' });
    expect(within(table).getByText('Ana Ruiz')).toBeInTheDocument();
    expect(within(table).getByText('2/3')).toBeInTheDocument();
    expect(within(table).getByText('En progreso')).toBeInTheDocument();
    expect(within(table).getByText('Completado')).toBeInTheDocument();
    expect(screen.getByText(/Día 1 · Plancha 1/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument();
  });

  it('sin participaciones, "Eliminar" pide confirmación y hace DELETE', async () => {
    const calls = mockApi((c) => {
      if (c.method === 'DELETE') return new Response(null, { status: 204 });
      if (c.path === `/coach/daily-challenges/${D_ID}`) return json({ data: coachDetail({ enrollmentCount: 0, participants: [] }) });
      return page([]);
    }, coach);
    renderWithProviders(<p />, {
      route: `/coach/challenges/daily/${D_ID}`,
      routes: (
        <>
          <Route path="/coach/challenges/daily/:id" element={<CoachDailyChallengeDetailPage />} />
          <Route path="/coach/challenges/daily" element={<p>Lista de retos diarios</p>} />
        </>
      ),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, eliminar' }));
    expect(await screen.findByText('Lista de retos diarios')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === `/coach/daily-challenges/${D_ID}`)).toBe(true);
  });
});

describe('Retos diarios · enrutamiento (HU-36)', () => {
  function renderApp(path: string, me: unknown) {
    mockApi((c) => {
      if (c.path === `/coach/daily-challenges/${D_ID}`) return json({ data: coachDetail() });
      if (c.path === '/coach/daily-challenges/templates') return json({ data: [template()] });
      if (c.path === '/coach/daily-challenges') return page([coachSummary()]);
      if (c.path === '/daily-challenges/history') return json({ data: [] });
      if (c.path.startsWith('/daily-challenges/')) return json({ data: userDetail() });
      return page([]);
    }, me);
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

  it('/coach/challenges/daily muestra los retos diarios, no el detalle de un reto por fechas', async () => {
    const router = renderApp('/coach/challenges/daily', coach);
    expect(await screen.findByText('Plancha 30 días')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/coach/challenges/daily');
    const tabs = screen.getByRole('navigation', { name: 'Tipos de retos' });
    expect(within(tabs).getByRole('link', { name: 'Retos diarios' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Retos por fechas' })).not.toHaveAttribute('aria-current');
  });

  it('/coach/challenges/daily/create muestra el formulario de reto diario', async () => {
    renderApp('/coach/challenges/daily/create', coach);
    expect(await screen.findByRole('heading', { name: 'Crear reto diario' })).toBeInTheDocument();
  });

  it(`/coach/challenges/daily/:id muestra el detalle del reto diario y /edit su formulario`, async () => {
    renderApp(`/coach/challenges/daily/${D_ID}`, coach);
    expect(await screen.findByRole('table', { name: 'Participantes del reto' })).toBeInTheDocument();
  });

  it('/coach/challenges/daily/:id/edit muestra el formulario de edición', async () => {
    renderApp(`/coach/challenges/daily/${D_ID}/edit`, coach);
    expect(await screen.findByRole('heading', { name: 'Editar reto diario' })).toBeInTheDocument();
  });

  it('la barra lateral mantiene "Retos" activo dentro de los retos diarios', async () => {
    renderApp('/coach/challenges/daily', coach);
    await screen.findByText('Plancha 30 días');
    const links = screen.getAllByRole('link', { name: 'Retos' });
    expect(links.some((l) => l.getAttribute('aria-current') === 'page')).toBe(true);
  });

  it('/app/daily-challenges/history muestra el historial, no el detalle de un reto', async () => {
    renderApp('/app/daily-challenges/history', member);
    expect(await screen.findByRole('heading', { name: 'Historial de retos completados' })).toBeInTheDocument();
  });

  it('/app/daily-challenges/:id muestra el detalle de la usuaria', async () => {
    renderApp(`/app/daily-challenges/${D_ID}`, member);
    expect(await screen.findByRole('heading', { name: 'Plancha 5 días' })).toBeInTheDocument();
  });
});
