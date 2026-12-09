import { NavLink, Outlet } from 'react-router-dom';
import { coachRoutes } from '@/app/routes';
import { cn } from '@/utils/cn';

const TABS = [
  { to: coachRoutes.notifications, label: 'Comunicados', end: true },
  { to: coachRoutes.notificationsTemplates, label: 'Plantillas', end: false },
  { to: coachRoutes.notificationsGreetings, label: 'Saludos', end: false },
  { to: coachRoutes.notificationsSettings, label: 'Ajustes', end: false },
  { to: coachRoutes.notificationsHistory, label: 'Historial', end: false },
];

/** HU-37: sección de avisos de la Coach, con pestañas por enlace. */
export function NotificationsAdminLayout() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1>Notificaciones</h1>
      <nav aria-label="Secciones de notificaciones" className="flex gap-1 overflow-x-auto">
        {TABS.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn('min-h-11 shrink-0 rounded-neo-button px-3 py-2.5 text-sm font-medium', isActive ? 'bg-neo-primary text-white' : 'bg-neo-neutral text-neo-dark hover:bg-neo-border')
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
