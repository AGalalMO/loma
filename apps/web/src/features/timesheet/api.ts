'use client';

import type {
  MyTimesheetDto,
  ProjectDto,
  ProjectInput,
  SaveDayInput,
  TimesheetEntryDto,
  TimesheetNamedDto,
  TimesheetNamedInput,
  TimesheetReportRowDto,
  UpdateProjectInput,
  UpdateTimesheetNamedInput,
} from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const timesheetKey = ['timesheet'] as const;
export type NamedKind = 'project-types' | 'activities';

export const useMyTimesheet = (from: string, to: string) =>
  useQuery({
    queryKey: [...timesheetKey, 'me', from, to],
    queryFn: ({ signal }) => api<MyTimesheetDto>('/timesheet/me', { query: { from, to }, signal }),
    placeholderData: keepPreviousData,
  });

export interface ReportQuery {
  from: string;
  to: string;
  scope: 'team' | 'all';
  departmentId?: string;
  projectId?: string;
}

export const useTimesheetReport = (query: ReportQuery) =>
  useQuery({
    queryKey: [...timesheetKey, 'report', query],
    queryFn: ({ signal }) => api<TimesheetReportRowDto[]>('/timesheet/report', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
  });

export const useEmployeeEntries = (employeeId: string | undefined, from: string, to: string) =>
  useQuery({
    queryKey: [...timesheetKey, 'entries', employeeId, from, to],
    queryFn: ({ signal }) =>
      api<TimesheetEntryDto[]>('/timesheet/entries', { query: { employeeId, from, to }, signal }),
    enabled: !!employeeId,
  });

export const useProjects = () =>
  useQuery({ queryKey: [...timesheetKey, 'projects'], queryFn: ({ signal }) => api<ProjectDto[]>('/timesheet/projects', { signal }) });

export const useNamed = (kind: NamedKind) =>
  useQuery({
    queryKey: [...timesheetKey, kind],
    queryFn: ({ signal }) => api<TimesheetNamedDto[]>(`/timesheet/${kind}`, { signal }),
  });

function useTimesheetMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: timesheetKey }) });
}

export const useSaveDay = () =>
  useTimesheetMutation((input: SaveDayInput) =>
    api<TimesheetEntryDto[]>('/timesheet/me/day', { method: 'PUT', body: input }),
  );

export const useSaveProject = () =>
  useTimesheetMutation(({ id, input }: { id?: string; input: ProjectInput | UpdateProjectInput }) =>
    id
      ? api<ProjectDto>(`/timesheet/projects/${id}`, { method: 'PATCH', body: input })
      : api<ProjectDto>('/timesheet/projects', { method: 'POST', body: input }),
  );

export const useSaveNamed = (kind: NamedKind) =>
  useTimesheetMutation(({ id, input }: { id?: string; input: TimesheetNamedInput | UpdateTimesheetNamedInput }) =>
    id
      ? api<TimesheetNamedDto>(`/timesheet/${kind}/${id}`, { method: 'PATCH', body: input })
      : api<TimesheetNamedDto>(`/timesheet/${kind}`, { method: 'POST', body: input }),
  );

// Dates as `YYYY-MM-DD`, computed in UTC so they never shift with the browser's zone.

export const todayIso = () => new Date().toISOString().slice(0, 10);

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The Sunday a week starts on (the working week in Egypt and the Gulf). */
export const weekStart = (date: string) => addDays(date, -new Date(`${date}T00:00:00Z`).getUTCDay());

export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

export const monthEnd = (date: string) => addDays(`${addDays(monthStart(date), 32).slice(0, 7)}-01`, -1);

export const fmtHours = (hours: number) => (Number.isInteger(hours) ? String(hours) : hours.toFixed(2).replace(/0$/, ''));
