import type { QueryClient } from '@tanstack/react-query';
import type { AuthUser } from '@neo/shared-types';
import { ApiError } from '@/services/apiClient';

export const NUTRITION_NOT_ENABLED = 'NUTRITION_NOT_ENABLED';
const SESSION_KEY = ['session'] as const;

export const isNutritionLockedError = (error: unknown): boolean => error instanceof ApiError && error.statusCode === 403 && error.code === NUTRITION_NOT_ENABLED;

/**
 * HU-38: si el backend responde NUTRITION_NOT_ENABLED pero la sesión en caché aún dice que sí la tiene
 * (la Coach la quitó mientras la usuaria navegaba), se refresca la sesión. Solo ocurre una vez por cambio:
 * al llegar `nutritionEnabled = false` la guarda de rutas deja de montar las pantallas de Nutrición.
 */
export function refreshSessionIfNutritionLocked(queryClient: QueryClient, error: unknown): void {
  if (!isNutritionLockedError(error)) return;
  const cached = queryClient.getQueryData<AuthUser | null>(SESSION_KEY);
  if (cached?.nutritionEnabled) void queryClient.invalidateQueries({ queryKey: SESSION_KEY });
}
