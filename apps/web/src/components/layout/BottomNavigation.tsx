import { NavLink, useLocation } from 'react-router-dom';
import { Dumbbell, House, Trophy, UserRound, Utensils, type LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';
import type { AuthUser } from '@neo/shared-types';
import { userRoutes } from '@/app/routes';

interface Item {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Rutas adicionales que mantienen activo este elemento (p. ej. los retos diarios bajo «Retos»). */
  alsoActiveFor?: string[];
  /** Los módulos posteriores al MVP se muestran deshabilitados (Suposición HU-04). */
  disabled?: boolean;
  /** HU-38: solo se muestra a quien tiene el adicional de Nutrición activado. */
  requiresNutrition?: boolean;
}

/** Navegación inferior de la usuaria (§2.1, U01). Iconos según §3.7. */
export const userNavItems: Item[] = [
  { to: userRoutes.dashboard, label: 'Inicio', icon: House },
  { to: userRoutes.workouts, label: 'Entrenamientos', icon: Dumbbell },
  { to: userRoutes.nutrition, label: 'Nutrición', icon: Utensils, requiresNutrition: true },
  { to: userRoutes.challenges, label: 'Retos', icon: Trophy, alsoActiveFor: ['/app/daily-challenges'] },
  { to: userRoutes.profile, label: 'Perfil', icon: UserRound },
];

/** Activo por la ruta propia (NavLink) o por alguna de las rutas adicionales del elemento. */
export function navItemActive(item: Pick<Item, 'alsoActiveFor'>, isActive: boolean, pathname: string): boolean {
  return isActive || !!item.alsoActiveFor?.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Elementos visibles para la usuaria: sin Nutrición activada se oculta «Nutrición» (HU-38). */
export function visibleUserNavItems(user: Pick<AuthUser, 'nutritionEnabled'> | null): Item[] {
  return userNavItems.filter((i) => !i.requiresNutrition || user?.nutritionEnabled !== false);
}

export function BottomNavigation({ items = userNavItems }: { items?: Item[] }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-neo-border bg-neo-surface md:hidden">
      <ul className="mx-auto flex max-w-xl items-stretch justify-around">
        {items.map(({ to, label, icon: Icon, disabled, alsoActiveFor }) => (
          <li key={to} className="flex-1">
            {disabled ? (
              <span
                aria-disabled="true"
                title="Próximamente"
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-neo-muted opacity-50"
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </span>
            ) : (
              <NavLink
                to={to}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
                    navItemActive({ alsoActiveFor }, isActive, pathname) ? 'text-neo-primary-dark' : 'text-neo-muted',
                  )
                }
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
              </NavLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
