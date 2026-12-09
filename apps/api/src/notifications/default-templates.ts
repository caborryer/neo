import { NotificationType } from '@prisma/client';

export interface DefaultTemplate {
  title: string;
  body: string;
}

/**
 * Textos por defecto (tono de la comunidad). La Coach puede personalizarlos; si no hay fila en BD se usan estos.
 * Solo los tipos que aquí aparecen salen por canales externos (push/correo).
 * Los dirigidos a la Coach van sin saludos.
 */
export const DEFAULT_TEMPLATES: Partial<Record<NotificationType, DefaultTemplate>> = {
  [NotificationType.WORKOUT_ASSIGNED]: {
    title: 'Nuevo entrenamiento 🏋️‍♀️',
    body: '{saludo} {nombre}, tienes «{entrenamiento}» para el {fecha}. ¡Vamos con toda, reina bella! 👑',
  },
  [NotificationType.WORKOUT_RESCHEDULED]: {
    title: 'Cambio en tu entrenamiento',
    body: '{saludo} «{entrenamiento}» ahora es el {fecha}{hora}. ¡Tú puedes con todo!',
  },
  [NotificationType.CHALLENGE_PUBLISHED]: {
    title: '¡Nuevo reto! 💪',
    body: '{saludo} Ya está disponible «{reto}». ¿Lista para demostrar de qué estás hecha?',
  },
  [NotificationType.WORKOUT_REMINDER]: {
    title: 'Hoy toca entrenar ☀️',
    body: '{saludo} Hoy tienes «{entrenamiento}» pendiente. ¡A mover ese cuerpazo!',
  },
  [NotificationType.DAILY_CHALLENGE_REMINDER]: {
    title: '¿Ya hiciste el reto de hoy? 👑',
    body: '{saludo} Hoy es el día {mensaje} de «{reto}». No olvides marcarlo como completado. ¡Un paso más cerca!',
  },
  [NotificationType.CHALLENGE_COMPLETED]: {
    title: '¡Lo lograste! 🔥',
    body: '{saludo} Completaste «{reto}». ¡Qué disciplina, sigue brillando! ✨',
  },
  [NotificationType.WEEKLY_GOAL_REACHED]: {
    title: '¡Meta semanal cumplida! 🎉',
    body: '{saludo} Cumpliste tu meta de la semana. ¡Estamos orgullosas de ti!',
  },
  [NotificationType.ANNOUNCEMENT]: {
    title: '{titulo}',
    body: '{saludo} {mensaje}',
  },
  [NotificationType.NEW_MESSAGE]: {
    title: 'Nuevo mensaje de tu Coach 💬',
    body: '{saludo} Tienes un mensaje nuevo. Entra para leerlo.',
  },
  [NotificationType.NUTRITION_PLAN_ASSIGNED]: {
    title: 'Tu plan de alimentación está listo 🥗',
    body: '{saludo} {nombre}, tu Coach te asignó un nuevo plan de alimentación. Entra a conocerlo. ¡Nutrirte bien también es amor propio!',
  },
  [NotificationType.MEAL_LOG_REVIEWED]: {
    title: 'Tu Coach revisó tu comida 🍽️',
    body: '{saludo} Ya tienes comentarios sobre tu registro de comidas. Entra a verlos. ¡Vas muy bien!',
  },
  [NotificationType.FEEDBACK_RECEIVED]: { title: 'Nueva retroalimentación', body: '{mensaje}' },
  [NotificationType.MEAL_LOG_PENDING_REVIEW]: { title: 'Comida por revisar', body: '{mensaje}' },
};

export const hasDefaultTemplate = (type: NotificationType): boolean => type in DEFAULT_TEMPLATES;
