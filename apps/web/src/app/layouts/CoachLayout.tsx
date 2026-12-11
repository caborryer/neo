import { useEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { LogoutButton } from '@/features/auth/LogoutButton';
import { MessagesLink } from '@/features/messages/MessagesLink';
import { useSyncPushSubscription } from '@/features/notifications/useSyncPushSubscription';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { coachRoutes } from '@/app/routes';

/** Layout de la Coach: desktop-first; sidebar en escritorio, colapsada en tablet y drawer en móvil (§3.6). */
export function CoachLayout() {
  useSyncPushSubscription();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Drawer abierto: bloquea el scroll de fondo, Escape cierra y el foco entra al botón de cerrar.
  // Al cerrar, el foco vuelve al botón de la hamburguesa.
  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const menuButton = menuButtonRef.current;
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      menuButton?.focus();
    };
  }, [drawerOpen]);

  return (
    <div className="min-h-screen bg-neo-background supports-[height:100dvh]:min-h-dvh md:flex">
      <aside className="sticky top-0 hidden h-[100vh] flex-col border-r border-neo-border bg-neo-surface supports-[height:100dvh]:h-dvh md:flex md:w-16 lg:w-64">
        <div className="shrink-0 px-4 py-4 md:hidden lg:block"><BrandLogo className="h-12" /></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="md:hidden lg:block"><Sidebar /></div>
          <div className="hidden md:block lg:hidden"><Sidebar collapsed /></div>
        </div>
        <div className="shrink-0 p-3 md:hidden lg:block"><LogoutButton className="w-full" /></div>
        <div className="hidden shrink-0 p-3 md:block lg:hidden"><LogoutButton showLabel={false} className="w-full justify-center" /></div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-3 border-b border-neo-border bg-neo-surface px-4 py-3 md:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Abrir menú"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            className="rounded-neo-button p-2 hover:bg-neo-neutral"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <BrandLogo className="h-9" />
          <div className="ml-auto flex items-center"><MessagesLink to={coachRoutes.messages} /><NotificationBell to={coachRoutes.inbox} /></div>
        </header>

        {drawerOpen && (
          <div className="fixed inset-0 z-30 md:hidden" role="dialog" aria-modal="true" aria-label="Menú">
            <button type="button" aria-label="Cerrar menú" className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
            <div className="absolute inset-y-0 left-0 flex h-full w-72 max-w-[85vw] flex-col bg-neo-surface shadow-neo-card">
              <div className="flex shrink-0 items-center justify-between px-4 py-3">
                <BrandLogo className="h-9" />
                <button ref={closeButtonRef} type="button" aria-label="Cerrar menú" onClick={() => setDrawerOpen(false)} className="rounded-neo-button p-2 hover:bg-neo-neutral">
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
              <div data-testid="drawer-nav" className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain">
                <Sidebar onNavigate={() => setDrawerOpen(false)} />
              </div>
              <div className="shrink-0 border-t border-neo-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"><LogoutButton className="w-full" /></div>
            </div>
          </div>
        )}

        <div className="hidden items-center justify-end border-b border-neo-border bg-neo-surface px-6 py-2 md:flex">
          <MessagesLink to={coachRoutes.messages} />
          <NotificationBell to={coachRoutes.inbox} />
        </div>

        <main className="px-4 py-4 md:px-6 md:py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
