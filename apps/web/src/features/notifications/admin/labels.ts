import { ApiError } from '@/services/apiClient';
import type { DeliveryStatus, NotificationChannel, NotificationType } from '@neo/shared-types';

/** Etiquetas en español de cada tipo de aviso (bitácora y plantillas). */
export const TYPE_LABELS: Record<NotificationType, string> = {
  WORKOUT_ASSIGNED: 'Entrenamiento asignado',
  WORKOUT_RESCHEDULED: 'Entrenamiento reprogramado',
  NUTRITION_PLAN_ASSIGNED: 'Plan de alimentación asignado',
  CHALLENGE_PUBLISHED: 'Nuevo reto',
  MEAL_REMINDER: 'Recordatorio de comida',
  WORKOUT_REMINDER: 'Recordatorio de entrenamiento',
  FEEDBACK_RECEIVED: 'Retroalimentación recibida',
  MEAL_LOG_PENDING_REVIEW: 'Comida por revisar',
  MEAL_LOG_REVIEWED: 'Comida revisada',
  CHALLENGE_COMPLETED: 'Reto completado',
  NEW_MESSAGE: 'Mensaje nuevo',
  DAILY_CHALLENGE_REMINDER: 'Recordatorio del reto diario',
  ANNOUNCEMENT: 'Comunicado',
  WEEKLY_GOAL_REACHED: 'Meta semanal cumplida',
};

export const CHANNEL_LABELS: Record<NotificationChannel, string> = { PUSH: 'Push', EMAIL: 'Correo' };

export const STATUS_LABELS: Record<DeliveryStatus, string> = { PENDING: 'Pendiente', SENT: 'Enviado', FAILED: 'Fallido', SKIPPED: 'Omitido' };
export const STATUS_TONES: Record<DeliveryStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  PENDING: 'warning',
  SENT: 'success',
  FAILED: 'danger',
  SKIPPED: 'neutral',
};

export const errMessage = (e: unknown, fallback: string): string => (e instanceof ApiError && e.statusCode < 500 ? e.message : fallback);
