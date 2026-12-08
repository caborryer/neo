import { NavLink } from 'react-router-dom';
import { coachRoutes } from '@/app/routes';
import { cn } from '@/utils/cn';

const TABS = [
  { to: coachRoutes.challenges, label: 'Retos por fechas' },
  { to: coachRoutes.dailyChallenges, label: 'Retos diarios' },
];

/** Pestañas de la sección de retos de la Coach (HU-36): Retos por fechas · Retos diarios. */
export function ChallengesTabs() {
  return (
    <nav aria-label="Tipos de retos" className="flex gap-1 overflow-x-auto">
      {TABS.map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          // `end`: «Retos por fechas» no debe quedar activa en /coach/challenges/daily.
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
