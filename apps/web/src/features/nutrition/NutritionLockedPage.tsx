import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AppButton } from '@/components/ui/AppButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { userRoutes } from '@/app/routes';

/** HU-38: lo que ve una usuaria cuando su Coach aún no le activó Nutrición (adicional). */
export function NutritionLockedPage() {
  return (
    <div className="mx-auto max-w-md py-6">
      <EmptyState
        icon={<Lock className="size-10" aria-hidden="true" />}
        title="Nutrición es un adicional"
        description="Tu Coach puede activarlo para ti. Escríbele por el chat si te interesa."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link to={userRoutes.messages}>
              <AppButton>Escribir a mi Coach</AppButton>
            </Link>
            <Link to={userRoutes.dashboard}>
              <AppButton variant="secondary">Ir al inicio</AppButton>
            </Link>
          </div>
        }
      />
    </div>
  );
}
