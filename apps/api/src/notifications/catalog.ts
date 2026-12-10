import { NotificationType, UserRole } from '@prisma/client';
import { userRoutes, coachRoutes } from './routes';

export interface NotificationTypeOption {
  type: NotificationType;
  label: string;
  group: string;
}

/** Variables útiles por tipo (solo orientan a la Coach al editar; cualquier otra se elimina al renderizar). */
export const TYPE_VARIABLES: Partial<Record<NotificationType, string[]>> = {
  [NotificationType.WORKOUT_ASSIGNED]: ['saludo', 'nombre', 'entrenamiento', 'fecha', 'hora', 'enlace'],
  [NotificationType.WORKOUT_RESCHEDULED]: ['saludo', 'nombre', 'entrenamiento', 'fecha', 'hora', 'enlace'],
  [NotificationType.WORKOUT_REMINDER]: ['saludo', 'nombre', 'entrenamiento', 'fecha', 'hora', 'enlace'],
  [NotificationType.CHALLENGE_PUBLISHED]: ['saludo', 'nombre', 'reto', 'enlace'],
  [NotificationType.CHALLENGE_COMPLETED]: ['saludo', 'nombre', 'reto', 'enlace'],
  [NotificationType.DAILY_CHALLENGE_REMINDER]: ['saludo', 'nombre', 'reto', 'mensaje', 'enlace'],
  [NotificationType.WEEKLY_GOAL_REACHED]: ['saludo', 'nombre', 'enlace'],
  [NotificationType.ANNOUNCEMENT]: ['saludo', 'nombre', 'titulo', 'mensaje', 'enlace'],
  [NotificationType.NEW_MESSAGE]: ['saludo', 'nombre', 'enlace'],
  [NotificationType.NUTRITION_PLAN_ASSIGNED]: ['saludo', 'nombre', 'enlace'],
  [NotificationType.MEAL_LOG_REVIEWED]: ['saludo', 'nombre', 'enlace'],
  [NotificationType.FEEDBACK_RECEIVED]: ['mensaje', 'enlace'],
  [NotificationType.MEAL_LOG_PENDING_REVIEW]: ['mensaje', 'enlace'],
};

const USER_OPTIONS: NotificationTypeOption[] = [
  { type: NotificationType.WORKOUT_ASSIGNED, label: 'Entrenamientos asignados', group: 'Entrenamientos asignados' },
  { type: NotificationType.WORKOUT_RESCHEDULED, label: 'Cambios de entrenamiento', group: 'Cambios de entrenamiento' },
  { type: NotificationType.CHALLENGE_PUBLISHED, label: 'Nuevos retos', group: 'Nuevos retos' },
  { type: NotificationType.WORKOUT_REMINDER, label: 'Recordatorio de entrenamiento', group: 'Recordatorio de entrenamiento' },
  { type: NotificationType.DAILY_CHALLENGE_REMINDER, label: 'Recordatorio del reto diario', group: 'Recordatorio del reto diario' },
  { type: NotificationType.CHALLENGE_COMPLETED, label: 'Retos completados', group: 'Logros y metas' },
  { type: NotificationType.WEEKLY_GOAL_REACHED, label: 'Meta semanal cumplida', group: 'Logros y metas' },
  { type: NotificationType.ANNOUNCEMENT, label: 'Comunicados', group: 'Comunicados' },
  { type: NotificationType.NEW_MESSAGE, label: 'Mensajes de tu Coach', group: 'Mensajes de tu Coach' },
  { type: NotificationType.NUTRITION_PLAN_ASSIGNED, label: 'Plan de alimentación asignado', group: 'Plan de alimentación' },
  { type: NotificationType.MEAL_LOG_REVIEWED, label: 'Comidas revisadas', group: 'Plan de alimentación' },
];

const COACH_OPTIONS: NotificationTypeOption[] = [
  { type: NotificationType.NEW_MESSAGE, label: 'Mensajes de tus usuarias', group: 'Seguimiento de usuarias' },
  { type: NotificationType.FEEDBACK_RECEIVED, label: 'Retroalimentación de entrenamientos', group: 'Seguimiento de usuarias' },
  { type: NotificationType.MEAL_LOG_PENDING_REVIEW, label: 'Comidas por revisar', group: 'Seguimiento de usuarias' },
];

/** HU-38: tipos del adicional de Nutrición; se ocultan a quien no lo tiene activado. */
export const NUTRITION_NOTIFICATION_TYPES: readonly NotificationType[] = [NotificationType.NUTRITION_PLAN_ASSIGNED, NotificationType.MEAL_LOG_REVIEWED];

/** Tipos que cada rol puede activar o apagar en sus preferencias (sin los de Nutrición si no la tiene activada). */
export const optionsFor = (role: UserRole, nutritionEnabled = true): NotificationTypeOption[] =>
  role === UserRole.COACH ? COACH_OPTIONS : nutritionEnabled ? USER_OPTIONS : USER_OPTIONS.filter((o) => !NUTRITION_NOTIFICATION_TYPES.includes(o.type));

/** Etiqueta (en español) de cada tipo con plantilla, para la pantalla de la Coach. */
export const TEMPLATE_LABELS: Partial<Record<NotificationType, string>> = Object.fromEntries(
  [...USER_OPTIONS, ...COACH_OPTIONS].map((o) => [o.type, o.label]),
);
TEMPLATE_LABELS[NotificationType.NEW_MESSAGE] = 'Mensajes de tu Coach';
TEMPLATE_LABELS[NotificationType.FEEDBACK_RECEIVED] = 'Retroalimentación recibida (para la Coach)';
TEMPLATE_LABELS[NotificationType.MEAL_LOG_PENDING_REVIEW] = 'Comida por revisar (para la Coach)';

const isString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/**
 * Ruta de la web a la que lleva cada aviso (mismos destinos que la pantalla de notificaciones).
 * Nunca incluye tokens ni datos personales: solo ids de recursos que la destinataria ya puede ver.
 */
export function routeFor(type: NotificationType, data: Record<string, unknown> | null, role: UserRole): string {
  const d = data ?? {};
  const isCoach = role === UserRole.COACH;
  switch (type) {
    case NotificationType.WORKOUT_ASSIGNED:
    case NotificationType.WORKOUT_RESCHEDULED:
    case NotificationType.WORKOUT_REMINDER:
      return isString(d.assignmentId) ? userRoutes.workout(d.assignmentId) : userRoutes.calendar;
    case NotificationType.NUTRITION_PLAN_ASSIGNED:
    case NotificationType.MEAL_REMINDER:
      return userRoutes.nutritionPlan;
    case NotificationType.MEAL_LOG_REVIEWED:
      return userRoutes.nutritionDiary;
    case NotificationType.MEAL_LOG_PENDING_REVIEW:
      return coachRoutes.foodReviews;
    case NotificationType.CHALLENGE_PUBLISHED:
    case NotificationType.CHALLENGE_COMPLETED:
    case NotificationType.DAILY_CHALLENGE_REMINDER:
      if (isString(d.dailyChallengeId)) return userRoutes.dailyChallenge(d.dailyChallengeId);
      return isString(d.challengeId) ? userRoutes.challenge(d.challengeId) : userRoutes.challenges;
    case NotificationType.NEW_MESSAGE:
      if (isCoach) return isString(d.threadUserId) ? coachRoutes.messageThread(d.threadUserId) : coachRoutes.messages;
      return userRoutes.messages;
    case NotificationType.FEEDBACK_RECEIVED:
      return coachRoutes.dashboard;
    case NotificationType.WEEKLY_GOAL_REACHED:
      return userRoutes.dashboard;
    case NotificationType.ANNOUNCEMENT:
    default:
      return userRoutes.notifications;
  }
}
