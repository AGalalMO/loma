'use client';

import type {
  HolidayDto,
  HolidayInput,
  LeaveDecisionInput,
  LeaveRequestDto,
  LeaveRequestInput,
  LeaveStatus,
  LeaveTypeDto,
  LeaveTypeInput,
  MyLeaveDto,
  Paginated,
  UpdateLeaveTypeInput,
} from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const leaveKey = ['leave'] as const;

export const useMyLeave = () =>
  useQuery({ queryKey: [...leaveKey, 'me'], queryFn: ({ signal }) => api<MyLeaveDto>('/leave/me', { signal }) });

export const useLeaveTypes = () =>
  useQuery({
    queryKey: [...leaveKey, 'types'],
    queryFn: ({ signal }) => api<LeaveTypeDto[]>('/leave/types', { signal }),
  });

export const useHolidays = (year: number) =>
  useQuery({
    queryKey: [...leaveKey, 'holidays', year],
    queryFn: ({ signal }) => api<HolidayDto[]>('/leave/holidays', { query: { year }, signal }),
  });

export interface LeaveRequestsQuery {
  scope: 'team' | 'all';
  status?: LeaveStatus;
  page: number;
  pageSize: number;
}

export const useLeaveRequests = (query: LeaveRequestsQuery) =>
  useQuery({
    queryKey: [...leaveKey, 'requests', query],
    queryFn: ({ signal }) =>
      api<Paginated<LeaveRequestDto>>('/leave/requests', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
  });

/** Every leave write changes balances and lists, so all leave queries are refreshed. */
function useLeaveMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: leaveKey }) });
}

export const useRequestLeave = () =>
  useLeaveMutation((input: LeaveRequestInput) =>
    api<LeaveRequestDto>('/leave/requests', { method: 'POST', body: input }),
  );

export const useCancelLeave = () =>
  useLeaveMutation((id: string) => api<LeaveRequestDto>(`/leave/requests/${id}/cancel`, { method: 'POST' }));

export const useDecideLeave = () =>
  useLeaveMutation(({ id, input }: { id: string; input: LeaveDecisionInput }) =>
    api<LeaveRequestDto>(`/leave/requests/${id}/decision`, { method: 'POST', body: input }),
  );

export const useSaveLeaveType = () =>
  useLeaveMutation(({ id, input }: { id?: string; input: LeaveTypeInput | UpdateLeaveTypeInput }) =>
    id
      ? api<LeaveTypeDto>(`/leave/types/${id}`, { method: 'PATCH', body: input })
      : api<LeaveTypeDto>('/leave/types', { method: 'POST', body: input }),
  );

export const attachmentUrl = (requestId: string, attachmentId: string) =>
  `/api/leave/requests/${requestId}/attachments/${attachmentId}`;

export const uploadAttachment = (requestId: string, file: File) => {
  const body = new FormData();
  body.append('file', file);
  return api(`/leave/requests/${requestId}/attachments`, { method: 'POST', body });
};

export const useUploadAttachment = () =>
  useLeaveMutation(({ requestId, file }: { requestId: string; file: File }) => uploadAttachment(requestId, file));

export const useRemoveAttachment = () =>
  useLeaveMutation(({ requestId, attachmentId }: { requestId: string; attachmentId: string }) =>
    api(`/leave/requests/${requestId}/attachments/${attachmentId}`, { method: 'DELETE' }),
  );

export const ACCEPTED_FILES = 'image/jpeg,image/png,image/webp,application/pdf';
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const useCreateHoliday = () =>
  useLeaveMutation((input: HolidayInput) => api<HolidayDto>('/leave/holidays', { method: 'POST', body: input }));

export const useDeleteHoliday = () =>
  useLeaveMutation((id: string) => api(`/leave/holidays/${id}`, { method: 'DELETE' }));

export const STATUS_TONE: Record<LeaveStatus, 'warning' | 'success' | 'danger' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};
