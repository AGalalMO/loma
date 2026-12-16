'use client';

import type {
  AttendanceDayRowDto,
  AttendanceRecordDto,
  AttendanceSummaryRowDto,
  CompanyDto,
  CorrectAttendanceInput,
  DayStatus,
  MyAttendanceDto,
  ShiftDto,
  ShiftInput,
  UpdateShiftInput,
} from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const attendanceKey = ['attendance'] as const;

export const useMyAttendance = (month: string) =>
  useQuery({
    queryKey: [...attendanceKey, 'me', month],
    queryFn: ({ signal }) => api<MyAttendanceDto>('/attendance/me', { query: { month }, signal }),
    placeholderData: keepPreviousData,
  });

export const useAttendanceDay = (query: { date: string; scope: 'team' | 'all'; departmentId?: string }) =>
  useQuery({
    queryKey: [...attendanceKey, 'day', query],
    queryFn: ({ signal }) => api<AttendanceDayRowDto[]>('/attendance/day', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
  });

export const useAttendanceSummary = (query: { month: string; scope: 'team' | 'all'; departmentId?: string }) =>
  useQuery({
    queryKey: [...attendanceKey, 'summary', query],
    queryFn: ({ signal }) =>
      api<AttendanceSummaryRowDto[]>('/attendance/summary', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
  });

export const useShifts = () =>
  useQuery({ queryKey: [...attendanceKey, 'shifts'], queryFn: ({ signal }) => api<ShiftDto[]>('/attendance/shifts', { signal }) });

/** The company's time zone: attendance times are shown and entered in it. */
export const useCompanyTimezone = () =>
  useQuery({
    queryKey: ['company'],
    queryFn: ({ signal }) => api<CompanyDto>('/company', { signal }),
    select: (company) => company.timezone,
    staleTime: 10 * 60_000,
  });

function useAttendanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: attendanceKey }) });
}

export const useClock = () =>
  useAttendanceMutation(({ action, note }: { action: 'in' | 'out'; note?: string }) =>
    api<AttendanceRecordDto>(`/attendance/clock-${action}`, { method: 'POST', body: { note } }),
  );

export const useCorrectAttendance = () =>
  useAttendanceMutation((input: CorrectAttendanceInput) =>
    api<AttendanceRecordDto | null>('/attendance/records', { method: 'PUT', body: input }),
  );

export const useSaveShift = () =>
  useAttendanceMutation(({ id, input }: { id?: string; input: ShiftInput | UpdateShiftInput }) =>
    id
      ? api<ShiftDto>(`/attendance/shifts/${id}`, { method: 'PATCH', body: input })
      : api<ShiftDto>('/attendance/shifts', { method: 'POST', body: input }),
  );

export const useDeleteShift = () =>
  useAttendanceMutation((id: string) => api(`/attendance/shifts/${id}`, { method: 'DELETE' }));

export const DAY_TONE: Record<DayStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'brand'> = {
  present: 'success',
  late: 'warning',
  absent: 'danger',
  on_leave: 'brand',
  weekend: 'neutral',
  holiday: 'neutral',
  upcoming: 'neutral',
};

/** `HH:MM` of an instant in the company's time zone. */
export function timeIn(iso: string | null | undefined, timeZone: string | undefined) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
}

export const hours = (minutes: number | null | undefined) =>
  minutes == null ? '—' : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

export const thisMonth = () => new Date().toISOString().slice(0, 7);
