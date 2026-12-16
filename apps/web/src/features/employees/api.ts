'use client';

import type {
  CreateEmployeeInput,
  EmployeeDto,
  EmployeeStatus,
  OrgChartNode,
  Paginated,
  UpdateEmployeeInput,
  EmployeeAccountInput,
  EmployeeWithLoginDto,
} from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface EmployeesQuery {
  q?: string;
  departmentId?: string;
  status?: EmployeeStatus;
  page: number;
  pageSize: number;
}

export const employeesKey = ['employees'] as const;

export const useEmployees = (query: EmployeesQuery, enabled = true) =>
  useQuery({
    queryKey: [...employeesKey, query],
    queryFn: ({ signal }) => api<Paginated<EmployeeDto>>('/employees', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
    enabled,
  });

export const fetchEmployee = (id: string) => api<EmployeeDto>(`/employees/${id}`);

export function useSaveEmployee() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CreateEmployeeInput | UpdateEmployeeInput }) =>
      id
        ? api<EmployeeDto>(`/employees/${id}`, { method: 'PATCH', body: input })
        : api<EmployeeWithLoginDto>('/employees', { method: 'POST', body: input }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: employeesKey });
      client.invalidateQueries({ queryKey: ['org'] }); // employee counts
    },
  });
}

export const useOrgChart = () =>
  useQuery({
    queryKey: [...employeesKey, 'org-chart'],
    queryFn: ({ signal }) => api<OrgChartNode[]>('/employees/org-chart', { signal }),
  });

export const useMyEmployee = () =>
  useQuery({
    queryKey: [...employeesKey, 'me'],
    queryFn: ({ signal }) => api<{ employee: EmployeeDto | null }>('/employees/me', { signal }),
  });

/** Opens a sign-in account for an employee who has none. */
export function useCreateEmployeeAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: EmployeeAccountInput }) =>
      api<EmployeeWithLoginDto>(`/employees/${id}/account`, { method: 'POST', body: input }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: employeesKey });
      client.invalidateQueries({ queryKey: ['users'] });
    },
  });
}
