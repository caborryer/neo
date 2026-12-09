import type {
  AnnouncementDto, ApiList, ApiSuccess, NotificationDto, NotificationPreferencesDto, NotificationTestResultDto, PushPublicKeyDto, PushSubscriptionResultDto, PushUnsubscribeResultDto,
} from '@neo/shared-types';
import type { SavePushSubscriptionInput, UpdateNotificationPreferencesInput } from '@neo/validation';
import { apiRequest } from '@/services/apiClient';

export const notificationsApi = {
  list: (page: number, unread: boolean, limit = 20) =>
    apiRequest<ApiList<NotificationDto>>('/notifications', { query: { page, limit, unread: unread ? 'true' : undefined } }),
  unreadCount: () => apiRequest<ApiSuccess<{ count: number }>>('/notifications/unread-count').then((r) => r.data.count),
  markRead: (id: string) => apiRequest<ApiSuccess<NotificationDto>>(`/notifications/${id}/read`, { method: 'POST' }).then((r) => r.data),
  markAllRead: () => apiRequest<ApiSuccess<{ updated: number }>>('/notifications/read-all', { method: 'POST' }).then((r) => r.data),
};

/** Cada 60 s mientras la pestaña está visible: no hay push en el MVP. */
export const UNREAD_POLL_MS = 60_000;

/** HU-37: Web Push, preferencias y prueba (usuaria y Coach). */
export const preferencesApi = {
  publicKey: () => apiRequest<ApiSuccess<PushPublicKeyDto>>('/notifications/push/public-key').then((r) => r.data),
  subscribe: (body: SavePushSubscriptionInput) =>
    apiRequest<ApiSuccess<PushSubscriptionResultDto>>('/notifications/push/subscriptions', { method: 'POST', body }).then((r) => r.data),
  unsubscribe: (endpoint: string) =>
    apiRequest<ApiSuccess<PushUnsubscribeResultDto>>('/notifications/push/subscriptions', { method: 'DELETE', body: { endpoint } }).then((r) => r.data),
  get: () => apiRequest<ApiSuccess<NotificationPreferencesDto>>('/notifications/preferences').then((r) => r.data),
  update: (body: UpdateNotificationPreferencesInput) =>
    apiRequest<ApiSuccess<NotificationPreferencesDto>>('/notifications/preferences', { method: 'PUT', body }).then((r) => r.data),
  test: () => apiRequest<ApiSuccess<NotificationTestResultDto>>('/notifications/test', { method: 'POST' }).then((r) => r.data),
};

export const announcementsApi = {
  get: (id: string) => apiRequest<ApiSuccess<AnnouncementDto>>(`/announcements/${id}`).then((r) => r.data),
};
