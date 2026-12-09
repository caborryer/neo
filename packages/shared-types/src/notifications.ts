import type { AnnouncementAudience, DeliveryStatus, NotificationChannel, NotificationType } from './enums';

/** HU-37: avisos por Web Push y correo. Fuente: docs/ESPECIFICACION.md (notificaciones). */

/** GET /notifications/push/public-key. `enabled` = el servidor tiene claves VAPID; sin ellas no hay push. */
export interface PushPublicKeyDto {
  publicKey: string | null;
  enabled: boolean;
}

/** POST /notifications/push/subscriptions → { subscribed: true }. */
export interface PushSubscriptionResultDto {
  subscribed: true;
}

/** DELETE /notifications/push/subscriptions → { removed } (false si ya no existía). */
export interface PushUnsubscribeResultDto {
  removed: boolean;
}

export interface NotificationTypeOptionDto {
  type: NotificationType;
  label: string;
  group: string;
}

/** GET/PUT /notifications/preferences. */
export interface NotificationPreferencesDto {
  pushEnabled: boolean;
  emailEnabled: boolean;
  /** Tipos que la usuaria apagó (opt-out). */
  disabledTypes: NotificationType[];
  /** HH:mm en su zona horaria. */
  reminderTime: string;
  /** Fecha en que activó un canal externo; null si ambos están apagados. */
  consentAt: string | null;
  hasPushSubscription: boolean;
  /** Tipos que la usuaria puede activar o apagar, con su etiqueta en español. */
  availableTypes: NotificationTypeOptionDto[];
}

/** POST /notifications/test → { queued: canales encolados }. */
export interface NotificationTestResultDto {
  queued: NotificationChannel[];
}

/** GET /coach/notification-templates. */
export interface NotificationTemplateDto {
  type: NotificationType;
  label: string;
  title: string;
  body: string;
  active: boolean;
  defaultTitle: string;
  defaultBody: string;
  /** true = la Coach la personalizó (hay fila en la base de datos). */
  customized: boolean;
  /** Variables que se pueden usar en esta plantilla, p. ej. "{nombre}". */
  variables: string[];
  updatedAt: string | null;
}

export interface NotificationTemplatePreviewDto {
  title: string;
  body: string;
}

export interface GreetingDto {
  id: string;
  text: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface NotificationSettingsDto {
  workoutReminderEnabled: boolean;
  dailyChallengeReminderEnabled: boolean;
  /** HH:mm (zona horaria de cada usuaria). */
  quietHoursStart: string;
  quietHoursEnd: string;
}

/** GET /coach/notification-deliveries (paginado). */
export interface NotificationDeliveryDto {
  id: string;
  createdAt: string;
  sentAt: string | null;
  nextAttemptAt: string;
  user: { id: string; firstName: string; lastName: string };
  channel: NotificationChannel;
  type: NotificationType;
  status: DeliveryStatus;
  attempts: number;
  lastError: string | null;
}

export interface DeliveryCountsDto {
  sent: number;
  failed: number;
  pending: number;
  skipped: number;
}

/** GET /coach/announcements (paginado). */
export interface AnnouncementSummaryDto {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  groupIds: string[];
  recipientCount: number;
  createdAt: string;
  deliveries: { PUSH: DeliveryCountsDto; EMAIL: DeliveryCountsDto };
}

/** POST /coach/announcements → 201. */
export interface AnnouncementCreatedDto {
  id: string;
  recipientCount: number;
}

/** GET /announcements/:id (destinataria). */
export interface AnnouncementDto {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}
