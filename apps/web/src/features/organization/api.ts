'use client';

import type { OrgUnitDto, OrgUnitInput, UpdateOrgUnitInput } from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type OrgKind = 'departments' | 'job-titles';

export const orgKey = (kind: OrgKind) => ['org', kind] as const;

export const useOrgUnits = (kind: OrgKind, enabled = true) =>
  useQuery({
    queryKey: orgKey(kind),
    queryFn: ({ signal }) => api<OrgUnitDto[]>(`/${kind}`, { signal }),
    enabled,
  });

export function useSaveOrgUnit(kind: OrgKind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: OrgUnitInput | UpdateOrgUnitInput }) =>
      id
        ? api<OrgUnitDto>(`/${kind}/${id}`, { method: 'PATCH', body: input })
        : api<OrgUnitDto>(`/${kind}`, { method: 'POST', body: input }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: orgKey(kind) });
      client.invalidateQueries({ queryKey: ['employees'] }); // names shown on employees
    },
  });
}

export function useDeleteOrgUnit(kind: OrgKind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/${kind}/${id}`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: orgKey(kind) }),
  });
}
