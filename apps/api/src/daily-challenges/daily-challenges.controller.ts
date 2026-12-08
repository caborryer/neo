import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  createDailyChallengeSchema,
  listDailyChallengesQuerySchema,
  updateDailyChallengeSchema,
  type CreateDailyChallengeInput,
  type ListDailyChallengesQuery,
  type UpdateDailyChallengeInput,
} from '@neo/validation';
import { CurrentUser, Roles } from '../common/decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { DailyChallengesService } from './daily-challenges.service';

/** Retos diarios de N días (HU-36). Las rutas estáticas van antes que las de `:id`. */
@Controller()
export class DailyChallengesController {
  constructor(private readonly daily: DailyChallengesService) {}

  // ─── Coach ───

  @Roles(UserRole.COACH)
  @Get('coach/daily-challenges/templates')
  templates() {
    return this.daily.templates();
  }

  @Roles(UserRole.COACH)
  @Post('coach/daily-challenges')
  create(@CurrentUser() coach: AuthenticatedUser, @Body(new ZodValidationPipe(createDailyChallengeSchema)) body: CreateDailyChallengeInput) {
    return this.daily.create(coach, body);
  }

  @Roles(UserRole.COACH)
  @Get('coach/daily-challenges')
  listForCoach(@Query(new ZodValidationPipe(listDailyChallengesQuerySchema)) query: ListDailyChallengesQuery) {
    return this.daily.listForCoach(query);
  }

  @Roles(UserRole.COACH)
  @Get('coach/daily-challenges/:id')
  getForCoach(@CurrentUser() coach: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.daily.getForCoach(coach, id);
  }

  @Roles(UserRole.COACH)
  @Patch('coach/daily-challenges/:id')
  update(
    @CurrentUser() coach: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateDailyChallengeSchema)) body: UpdateDailyChallengeInput,
  ) {
    return this.daily.update(coach, id, body);
  }

  @Roles(UserRole.COACH)
  @HttpCode(204)
  @Delete('coach/daily-challenges/:id')
  async remove(@CurrentUser() coach: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.daily.remove(coach, id);
  }

  // ─── Usuaria ───

  @Roles(UserRole.USER)
  @Get('daily-challenges')
  list(@CurrentUser() user: AuthenticatedUser, @Query(new ZodValidationPipe(listDailyChallengesQuerySchema)) query: ListDailyChallengesQuery) {
    return this.daily.listForUser(user, query);
  }

  @Roles(UserRole.USER)
  @Get('daily-challenges/history')
  history(@CurrentUser() user: AuthenticatedUser) {
    return this.daily.history(user);
  }

  @Roles(UserRole.USER)
  @Get('daily-challenges/:id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.daily.getForUser(user, id);
  }

  @Roles(UserRole.USER)
  @Post('daily-challenges/:id/join')
  join(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.daily.join(user, id);
  }

  @Roles(UserRole.USER)
  @HttpCode(200)
  @Post('daily-challenges/:id/abandon')
  abandon(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.daily.abandon(user, id);
  }

  @Roles(UserRole.USER)
  @Put('daily-challenges/:id/days/:dayNumber/complete')
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Param('dayNumber', ParseIntPipe) dayNumber: number) {
    return this.daily.markDay(user, id, dayNumber);
  }

  @Roles(UserRole.USER)
  @Delete('daily-challenges/:id/days/:dayNumber/complete')
  uncomplete(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Param('dayNumber', ParseIntPipe) dayNumber: number) {
    return this.daily.unmarkDay(user, id, dayNumber);
  }
}
