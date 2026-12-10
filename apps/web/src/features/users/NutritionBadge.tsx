import { Utensils } from 'lucide-react';
import { AppBadge } from '@/components/ui/AppBadge';

/** HU-38: indica que la usuaria tiene el adicional de Nutrición. Texto + icono, con estilo neutro distinto al estado de acceso (§3.2). */
export function NutritionBadge({ enabled }: { enabled: boolean }) {
  if (enabled) {
    return (
      <AppBadge tone="info" className="border border-neo-border" icon={<Utensils className="size-3" aria-hidden="true" />}>
        Nutrición
      </AppBadge>
    );
  }
  return (
    <span className="text-neo-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Sin Nutrición</span>
    </span>
  );
}
