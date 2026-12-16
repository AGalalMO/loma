'use client';

import type { DocumentCategory, EmployeeDocumentDto, Paginated, UpdateEmployeeDocumentInput } from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['employee-documents'] as const;

export interface DocumentsQuery {
  q?: string;
  employeeId?: string;
  category?: DocumentCategory;
  expiringWithinDays?: number;
  page: number;
  pageSize: number;
}

export const useDocuments = (query: DocumentsQuery) =>
  useQuery({
    queryKey: [...key, query],
    queryFn: ({ signal }) => api<Paginated<EmployeeDocumentDto>>('/employee-documents', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
  });

export const useMyDocuments = () =>
  useQuery({
    queryKey: [...key, 'mine'],
    queryFn: ({ signal }) => api<EmployeeDocumentDto[]>('/employee-documents/mine', { signal }),
  });

export const documentUrl = (id: string) => `/api/employee-documents/${id}/file`;

function useDocumentMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: key }) });
}

export interface NewDocument {
  employeeId: string;
  category: DocumentCategory;
  title: string;
  issueDate: string;
  expiryDate: string;
  notes: string;
  file: File;
}

export const useUploadDocument = () =>
  useDocumentMutation(({ file, ...fields }: NewDocument) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    body.append('file', file);
    return api<EmployeeDocumentDto>('/employee-documents', { method: 'POST', body });
  });

export const useUpdateDocument = () =>
  useDocumentMutation(({ id, input }: { id: string; input: UpdateEmployeeDocumentInput }) =>
    api<EmployeeDocumentDto>(`/employee-documents/${id}`, { method: 'PATCH', body: input }),
  );

export const useDeleteDocument = () =>
  useDocumentMutation((id: string) => api<void>(`/employee-documents/${id}`, { method: 'DELETE' }));

/** Days until the expiry date (negative once expired), from today in UTC. */
export const daysUntil = (date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)) / 86_400_000);
