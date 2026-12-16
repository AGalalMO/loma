'use client';

import type {
  ChecklistDto,
  ChecklistKind,
  ChecklistTemplateDto,
  ChecklistTemplateInput,
  StartChecklistInput,
  UpdateChecklistTemplateInput,
} from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['checklists'] as const;

export const useTemplates = (enabled = true) =>
  useQuery({
    queryKey: [...key, 'templates'],
    queryFn: ({ signal }) => api<ChecklistTemplateDto[]>('/checklist-templates', { signal }),
    enabled,
  });

export const useChecklists = (query: { kind?: ChecklistKind; status?: 'open' | 'completed' }) =>
  useQuery({
    queryKey: [...key, 'list', query],
    queryFn: ({ signal }) => api<ChecklistDto[]>('/checklists', { query: { ...query }, signal }),
  });

export const useMyChecklists = () =>
  useQuery({ queryKey: [...key, 'mine'], queryFn: ({ signal }) => api<ChecklistDto[]>('/checklists/mine', { signal }) });

function useChecklistMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: key }) });
}

export const useSaveTemplate = () =>
  useChecklistMutation(({ id, input }: { id?: string; input: ChecklistTemplateInput | UpdateChecklistTemplateInput }) =>
    id
      ? api<ChecklistTemplateDto>(`/checklist-templates/${id}`, { method: 'PATCH', body: input })
      : api<ChecklistTemplateDto>('/checklist-templates', { method: 'POST', body: input }),
  );

export const useDeleteTemplate = () =>
  useChecklistMutation((id: string) => api<void>(`/checklist-templates/${id}`, { method: 'DELETE' }));

export const useStartChecklist = () =>
  useChecklistMutation((input: StartChecklistInput) => api<ChecklistDto>('/checklists', { method: 'POST', body: input }));

export const useDeleteChecklist = () =>
  useChecklistMutation((id: string) => api<void>(`/checklists/${id}`, { method: 'DELETE' }));

export const useSetTask = () =>
  useChecklistMutation(({ id, done }: { id: string; done: boolean }) =>
    api<ChecklistDto>(`/checklists/tasks/${id}`, { method: 'PATCH', body: { done } }),
  );
