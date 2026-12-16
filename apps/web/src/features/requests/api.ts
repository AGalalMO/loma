'use client';

import type {
  EmployeeRequestDto,
  EmployeeRequestInput,
  LeaveStatus,
  LetterDto,
  RequestDecisionInput,
  RequestType,
} from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['requests'] as const;

export const STATUS_TONE: Record<LeaveStatus, 'warning' | 'success' | 'danger' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

export const useMyRequests = () =>
  useQuery({ queryKey: [...key, 'mine'], queryFn: ({ signal }) => api<EmployeeRequestDto[]>('/requests/mine', { signal }) });

export const useRequests = (query: { type?: RequestType; status?: LeaveStatus }) =>
  useQuery({
    queryKey: [...key, 'all', query],
    queryFn: ({ signal }) => api<EmployeeRequestDto[]>('/requests', { query: { ...query }, signal }),
  });

function useRequestMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: key }) });
}

export const createRequest = (input: EmployeeRequestInput) =>
  api<EmployeeRequestDto>('/requests', { method: 'POST', body: input });

export const uploadReceipt = (id: string, file: File) => {
  const body = new FormData();
  body.append('file', file);
  return api<EmployeeRequestDto>(`/requests/${id}/attachments`, { method: 'POST', body });
};

/** Creates the request, then uploads its receipts. */
export const useCreateRequest = () =>
  useRequestMutation(async ({ input, files }: { input: EmployeeRequestInput; files: File[] }) => {
    const created = await createRequest(input);
    for (const file of files) await uploadReceipt(created.id, file);
    return created;
  });

export const useCancelRequest = () =>
  useRequestMutation((id: string) => api<EmployeeRequestDto>(`/requests/${id}/cancel`, { method: 'POST' }));

export const useDecideRequest = () =>
  useRequestMutation(({ id, input }: { id: string; input: RequestDecisionInput }) =>
    api<EmployeeRequestDto>(`/requests/${id}/decision`, { method: 'POST', body: input }),
  );

export const receiptUrl = (id: string, attachmentId: string) => `/api/requests/${id}/attachments/${attachmentId}`;

export const fetchLetter = (id: string) => api<LetterDto>(`/requests/${id}/letter`);
