'use client';

import type { RoleDto, UpdateRoleInput, UpsertRoleInput } from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const rolesKey = ['roles'] as const;

export const useRoles = (enabled = true) =>
  useQuery({ queryKey: rolesKey, queryFn: ({ signal }) => api<RoleDto[]>('/roles', { signal }), enabled });

export function useSaveRole() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: UpsertRoleInput | UpdateRoleInput }) =>
      id
        ? api<RoleDto>(`/roles/${id}`, { method: 'PATCH', body: input })
        : api<RoleDto>('/roles', { method: 'POST', body: input }),
    onSettled: () => client.invalidateQueries({ queryKey: rolesKey }),
  });
}

export function useDeleteRole() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/roles/${id}`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: rolesKey }),
  });
}
