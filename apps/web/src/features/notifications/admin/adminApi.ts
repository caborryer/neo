import type {
  AnnouncementCreatedDto, AnnouncementSummaryDto, ApiList, ApiSuccess, GreetingDto, NotificationDeliveryDto, NotificationSettingsDto, NotificationTemplateDto,
} from '@neo/shared-types';
import type {
  CreateAnnouncementInput, CreateGreetingInput, ListNotificationDeliveriesQuery, UpdateGreetingInput, UpdateNotificationSettingsInput, UpdateNotificationTemplateInput,
} from '@neo/validation';
import { apiRequest } from '@/services/apiClient';

/** HU-37: administración de avisos (solo Coach). */
export const adminApi = {
  announcements: {
    list: (page: number, limit = 10) => apiRequest<ApiList<AnnouncementSummaryDto>>('/coach/announcements', { query: { page, limit } }),
    create: (body: Pick<CreateAnnouncementInput, 'title' | 'body' | 'audience' | 'groupIds'>) =>
      apiRequest<ApiSuccess<AnnouncementCreatedDto>>('/coach/announcements', { method: 'POST', body }).then((r) => r.data),
  },
  templates: {
    list: () => apiRequest<ApiSuccess<NotificationTemplateDto[]>>('/coach/notification-templates').then((r) => r.data),
    update: (type: string, body: UpdateNotificationTemplateInput) =>
      apiRequest<ApiSuccess<NotificationTemplateDto>>(`/coach/notification-templates/${type}`, { method: 'PUT', body }).then((r) => r.data),
    reset: (type: string) => apiRequest<ApiSuccess<NotificationTemplateDto>>(`/coach/notification-templates/${type}/reset`, { method: 'POST' }).then((r) => r.data),
  },
  greetings: {
    list: () => apiRequest<ApiSuccess<GreetingDto[]>>('/coach/greetings').then((r) => r.data),
    create: (body: Pick<CreateGreetingInput, 'text' | 'active'>) => apiRequest<ApiSuccess<GreetingDto>>('/coach/greetings', { method: 'POST', body }).then((r) => r.data),
    update: (id: string, body: UpdateGreetingInput) => apiRequest<ApiSuccess<GreetingDto>>(`/coach/greetings/${id}`, { method: 'PATCH', body }).then((r) => r.data),
    remove: (id: string) => apiRequest<unknown>(`/coach/greetings/${id}`, { method: 'DELETE' }),
  },
  settings: {
    get: () => apiRequest<ApiSuccess<NotificationSettingsDto>>('/coach/notification-settings').then((r) => r.data),
    update: (body: UpdateNotificationSettingsInput) =>
      apiRequest<ApiSuccess<NotificationSettingsDto>>('/coach/notification-settings', { method: 'PUT', body }).then((r) => r.data),
  },
  deliveries: {
    list: (q: Partial<ListNotificationDeliveriesQuery> & { page: number; limit: number }) =>
      apiRequest<ApiList<NotificationDeliveryDto>>('/coach/notification-deliveries', { query: { ...q } }),
  },
};
