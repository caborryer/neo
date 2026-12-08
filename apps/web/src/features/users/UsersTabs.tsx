import { NavLink } from 'react-router-dom';
import { coachRoutes } from '@/app/routes';
import { cn } from '@/utils/cn';

const TABS = [
  { to: coachRoutes.users, label: 'Usuarias' },
  { to: coachRoutes.groups, label: 'Grupos' },
];

/** Pestañas de la sección de usuarias (HU-34): Usuarias · Grupos. */
export function UsersTabs() {
  return (
    <nav aria-label="Secciones de usuarias" className="flex gap-1 overflow-x-auto">
      {TABS.map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          // `end`: «Usuarias» no debe quedar activa en /coach/users/groups.
          end
          className={({ isActive }) =>
            cn('min-h-11 shrink-0 rounded-neo-button px-3 py-2.5 text-sm font-medium', isActive ? 'bg-neo-primary text-white' : 'bg-neo-neutral text-neo-dark hover:bg-neo-border')
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
