import type { ReactNode } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/services/apiClient';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { refreshSessionIfNutritionLocked } from '@/features/nutrition/nutritionAccess';

const queryClient: QueryClient = new QueryClient({
  // HU-38: un 403 NUTRITION_NOT_ENABLED de cualquier consulta o acción refresca la sesión en caché (una vez).
  queryCache: new QueryCache({ onError: (error) => refreshSessionIfNutritionLocked(queryClient, error) }),
  mutationCache: new MutationCache({ onError: (error) => refreshSessionIfNutritionLocked(queryClient, error) }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // No reintentar errores 4xx (permisos, validación): solo fallos de red o 5xx.
      retry: (count, error) => !(error instanceof ApiError && error.statusCode < 500) && count < 2,
    },
  },
});

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>{children}</SessionProvider>
    </QueryClientProvider>
  );
}
