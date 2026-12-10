import { Outlet } from 'react-router-dom';
import { AppCard } from '@/components/ui/AppCard';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useSession } from '@/features/auth/SessionProvider';
import { NutritionLockedPage } from './NutritionLockedPage';

/**
 * HU-38: ruta de diseño que envuelve las pantallas de Nutrición de la usuaria. Sin el adicional activado
 * muestra la pantalla de bloqueo en lugar del módulo. Es solo UX: el backend responde 403 igualmente.
 */
export function NutritionGate() {
  const { user, loading } = useSession();
  if (loading && !user) return <AppCard><SkeletonLoader lines={4} /></AppCard>;
  if (user && !user.nutritionEnabled) return <NutritionLockedPage />;
  return <Outlet />;
}
