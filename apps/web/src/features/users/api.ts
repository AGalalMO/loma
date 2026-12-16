'use client';

import type { CreateUserInput, Paginated, UpdateUserInput, UserDto } from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { rolesKey } from '../roles/api';

export interface UsersQuery {
  q?: string;
  page: number;
  pageSize: number;
}

export const usersKey = ['users'] as const;

export const useUsers = (query: UsersQuery, enabled = true) =>
  useQuery({
    queryKey: [...usersKey, query],
    queryFn: ({ signal }) => api<Paginated<UserDto>>('/users', { query: { ...query }, signal }),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
    enabled,
  });

export const fetchUser = (id: string) => api<UserDto>(`/users/${id}`);

export function useSaveUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CreateUserInput | UpdateUserInput }) =>
      id
        ? api<UserDto>(`/users/${id}`, { method: 'PATCH', body: input })
        : api<UserDto>('/users', { method: 'POST', body: input }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: usersKey });
      client.invalidateQueries({ queryKey: rolesKey }); // user counts
    },
  });
}

export const useSetUserPassword = () =>
  useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      api(`/users/${id}/password`, { method: 'POST', body: { password } }),
  });
