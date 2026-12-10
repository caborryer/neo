import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { IS_PUBLIC_KEY, REQUIRES_NUTRITION_KEY } from '../decorators';
import type { AuthenticatedUser } from '../types/authenticated-user';

export const NUTRITION_NOT_ENABLED_CODE = 'NUTRITION_NOT_ENABLED';
export const NUTRITION_NOT_ENABLED_MESSAGE = 'Tu Coach aún no ha activado Nutrición para tu cuenta.';

/**
 * HU-38: Nutrición es un adicional. En rutas marcadas con @RequiresNutrition(), una usuaria (rol USER)
 * con `nutritionEnabled = false` recibe 403 con código NUTRITION_NOT_ENABLED. La Coach pasa siempre.
 * Corre después de JwtAuthGuard (necesita request.user) y de RolesGuard.
 */
@Injectable()
export class NutritionAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    if (!this.reflector.getAllAndOverride<boolean>(REQUIRES_NUTRITION_KEY, targets)) return true;
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (user && user.role !== UserRole.USER) return true;
    if (user?.nutritionEnabled) return true;
    throw new ForbiddenException({ message: NUTRITION_NOT_ENABLED_MESSAGE, code: NUTRITION_NOT_ENABLED_CODE });
  }
}
