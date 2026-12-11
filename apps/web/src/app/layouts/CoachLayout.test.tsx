import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { CoachLayout } from './CoachLayout';

vi.mock('@/features/auth/LogoutButton', () => ({ LogoutButton: () => <button type="button">Cerrar sesión</button> }));
vi.mock('@/features/messages/MessagesLink', () => ({ MessagesLink: () => null }));
vi.mock('@/features/notifications/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/features/notifications/useSyncPushSubscription', () => ({ useSyncPushSubscription: () => undefined }));

function setup() {
  render(
    <MemoryRouter>
      <CoachLayout />
    </MemoryRouter>,
  );
  const hamburger = screen.getByRole('button', { name: 'Abrir menú' });
  fireEvent.click(hamburger);
  return { hamburger, drawer: screen.getByRole('dialog', { name: 'Menú' }) };
}

describe('CoachLayout: estructura', () => {
  it('la raíz es fila flex desde md y la columna de contenido puede encogerse', () => {
    const { container } = render(
      <MemoryRouter>
        <CoachLayout />
      </MemoryRouter>,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('md:flex');
    expect(root).not.toHaveClass('lg:flex');
    expect(root.querySelector('aside')?.nextElementSibling).toHaveClass('min-w-0', 'flex-1');
  });
});

describe('CoachLayout: drawer móvil', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('tiene región de navegación desplazable y el cierre de sesión fijo fuera de ella', () => {
    const { drawer } = setup();
    const nav = within(drawer).getByTestId('drawer-nav');
    expect(nav).toHaveClass('overflow-y-auto');
    expect(nav).toHaveClass('min-h-0', 'flex-1');
    expect(within(nav).getByRole('link', { name: /Usuarias/ })).toBeInTheDocument();
    const logout = within(drawer).getByRole('button', { name: 'Cerrar sesión' });
    expect(nav).not.toContainElement(logout);
    expect(logout.parentElement).toHaveClass('shrink-0', 'border-t');
  });

  it('mueve el foco al botón de cerrar al abrir', () => {
    const { drawer } = setup();
    expect(within(drawer).getAllByRole('button', { name: 'Cerrar menú' }).pop()).toHaveFocus();
  });

  it('bloquea el scroll de fondo y lo restaura al cerrar', () => {
    document.body.style.overflow = 'scroll';
    const { drawer } = setup();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(drawer).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('scroll');
  });

  it('Escape cierra el drawer y devuelve el foco a la hamburguesa', () => {
    const { hamburger } = setup();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
    expect(hamburger).toHaveFocus();
  });
});
