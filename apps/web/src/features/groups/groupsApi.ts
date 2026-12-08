import type { ApiList, ApiSuccess, GroupDetailDto, GroupSummaryDto } from '@neo/shared-types';
import { apiRequest } from '@/services/apiClient';

export interface ListGroupsParams {
  page: number;
  limit: number;
  search?: string;
}

export interface GroupFormBody {
  name: string;
  objective: string;
  description: string | null;
}

export const groupsApi = {
  list: (params: ListGroupsParams) => apiRequest<ApiList<GroupSummaryDto>>('/coach/groups', { query: { ...params } }),
  get: (id: string) => apiRequest<ApiSuccess<GroupDetailDto>>(`/coach/groups/${id}`).then((r) => r.data),
  create: (body: GroupFormBody & { userIds: string[] }) =>
    apiRequest<ApiSuccess<GroupDetailDto>>('/coach/groups', { method: 'POST', body }).then((r) => r.data),
  update: (id: string, body: Partial<GroupFormBody>) =>
    apiRequest<ApiSuccess<GroupDetailDto>>(`/coach/groups/${id}`, { method: 'PATCH', body }).then((r) => r.data),
  setMembers: (id: string, userIds: string[]) =>
    apiRequest<ApiSuccess<GroupDetailDto>>(`/coach/groups/${id}/members`, { method: 'PUT', body: { userIds } }).then((r) => r.data),
  remove: (id: string) => apiRequest<void>(`/coach/groups/${id}`, { method: 'DELETE' }),
};
