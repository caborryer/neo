import type {
  ApiList,
  ApiSuccess,
  DailyChallengeCoachDetailDto,
  DailyChallengeCoachSummaryDto,
  DailyChallengeHistoryItemDto,
  DailyChallengeMyEnrollmentDto,
  DailyChallengeTemplateDto,
  DailyChallengeUserDetailDto,
  DailyChallengeUserSummaryDto,
} from '@neo/shared-types';
import { apiRequest } from '@/services/apiClient';

const data = <T,>(r: ApiSuccess<T>) => r.data;

export interface DailyChallengeDayBody {
  dayNumber: number;
  name: string;
  description: string;
  instructions: string;
  durationSeconds: number;
  durationNote: string | null;
  imageAssetId: string | null;
}

export interface DailyChallengeFormBody {
  name: string;
  description: string | null;
  coverAssetId: string | null;
  published: boolean;
  days: DailyChallengeDayBody[];
}

export interface ListDailyChallengesParams {
  page: number;
  limit: number;
  search?: string;
  published?: 'true' | 'false';
}

export const dailyChallengesApi = {
  list: (params: { page: number; limit: number } = { page: 1, limit: 50 }) =>
    apiRequest<ApiList<DailyChallengeUserSummaryDto>>('/daily-challenges', { query: { ...params } }),
  get: (id: string) => apiRequest<ApiSuccess<DailyChallengeUserDetailDto>>(`/daily-challenges/${id}`).then(data),
  join: (id: string) => apiRequest<ApiSuccess<DailyChallengeUserDetailDto>>(`/daily-challenges/${id}/join`, { method: 'POST' }).then(data),
  abandon: (id: string) => apiRequest<ApiSuccess<{ id: string; status: 'ABANDONED' }>>(`/daily-challenges/${id}/abandon`, { method: 'POST' }).then(data),
  complete: (id: string, dayNumber: number) =>
    apiRequest<ApiSuccess<DailyChallengeMyEnrollmentDto>>(`/daily-challenges/${id}/days/${dayNumber}/complete`, { method: 'PUT' }).then(data),
  uncomplete: (id: string, dayNumber: number) =>
    apiRequest<ApiSuccess<DailyChallengeMyEnrollmentDto>>(`/daily-challenges/${id}/days/${dayNumber}/complete`, { method: 'DELETE' }).then(data),
  history: () => apiRequest<ApiSuccess<DailyChallengeHistoryItemDto[]>>('/daily-challenges/history').then(data),
};

export const coachDailyChallengesApi = {
  list: (params: ListDailyChallengesParams) => apiRequest<ApiList<DailyChallengeCoachSummaryDto>>('/coach/daily-challenges', { query: { ...params } }),
  get: (id: string) => apiRequest<ApiSuccess<DailyChallengeCoachDetailDto>>(`/coach/daily-challenges/${id}`).then(data),
  templates: () => apiRequest<ApiSuccess<DailyChallengeTemplateDto[]>>('/coach/daily-challenges/templates').then(data),
  create: (body: DailyChallengeFormBody) =>
    apiRequest<ApiSuccess<DailyChallengeCoachDetailDto>>('/coach/daily-challenges', { method: 'POST', body }).then(data),
  update: (id: string, body: Partial<DailyChallengeFormBody>) =>
    apiRequest<ApiSuccess<DailyChallengeCoachDetailDto>>(`/coach/daily-challenges/${id}`, { method: 'PATCH', body }).then(data),
  remove: (id: string) => apiRequest<void>(`/coach/daily-challenges/${id}`, { method: 'DELETE' }),
};
