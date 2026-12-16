'use client';

import type {
  EmployeeSalaryDto,
  EmployeeSalaryInput,
  PayComponentDto,
  PayComponentInput,
  PayrollAdjustmentInput,
  PayrollRunAction,
  PayrollRunDetailDto,
  PayrollRunDto,
  PayrollSettingsDto,
  PayrollSettingsInput,
  PayslipDto,
  UpdatePayComponentInput,
} from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['payroll'] as const;

export const usePayrollSettings = () =>
  useQuery({ queryKey: [...key, 'settings'], queryFn: ({ signal }) => api<PayrollSettingsDto>('/payroll/settings', { signal }) });

export const usePayComponents = () =>
  useQuery({ queryKey: [...key, 'components'], queryFn: ({ signal }) => api<PayComponentDto[]>('/payroll/components', { signal }) });

export const useSalaries = () =>
  useQuery({ queryKey: [...key, 'salaries'], queryFn: ({ signal }) => api<EmployeeSalaryDto[]>('/payroll/salaries', { signal }) });

export const useRuns = () =>
  useQuery({ queryKey: [...key, 'runs'], queryFn: ({ signal }) => api<PayrollRunDto[]>('/payroll/runs', { signal }) });

export const useRun = (id: string | undefined) =>
  useQuery({
    queryKey: [...key, 'run', id],
    queryFn: ({ signal }) => api<PayrollRunDetailDto>(`/payroll/runs/${id}`, { signal }),
    enabled: !!id,
  });

export const useMyPayslips = () =>
  useQuery({ queryKey: [...key, 'mine'], queryFn: ({ signal }) => api<PayslipDto[]>('/payroll/payslips/mine', { signal }) });

function usePayrollMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: key }) });
}

export const useSaveSettings = () =>
  usePayrollMutation((input: PayrollSettingsInput) => api<PayrollSettingsDto>('/payroll/settings', { method: 'PUT', body: input }));

export const useSaveComponent = () =>
  usePayrollMutation(({ id, input }: { id?: string; input: PayComponentInput | UpdatePayComponentInput }) =>
    id
      ? api<PayComponentDto>(`/payroll/components/${id}`, { method: 'PATCH', body: input })
      : api<PayComponentDto>('/payroll/components', { method: 'POST', body: input }),
  );

export const useSaveSalary = () =>
  usePayrollMutation(({ employeeId, input }: { employeeId: string; input: EmployeeSalaryInput }) =>
    api<void>(`/payroll/salaries/${employeeId}`, { method: 'PUT', body: input }),
  );

export const useCreateRun = () =>
  usePayrollMutation((month: string) => api<PayrollRunDetailDto>('/payroll/runs', { method: 'POST', body: { month } }));

export const useRunAction = () =>
  usePayrollMutation(({ id, input }: { id: string; input: PayrollRunAction }) =>
    api<PayrollRunDetailDto>(`/payroll/runs/${id}/actions`, { method: 'POST', body: input }),
  );

export const useDeleteRun = () => usePayrollMutation((id: string) => api<void>(`/payroll/runs/${id}`, { method: 'DELETE' }));

export const useAddAdjustment = () =>
  usePayrollMutation(({ runId, input }: { runId: string; input: PayrollAdjustmentInput }) =>
    api<PayrollRunDetailDto>(`/payroll/runs/${runId}/adjustments`, { method: 'POST', body: input }),
  );

export const useRemoveAdjustment = () =>
  usePayrollMutation(({ runId, id }: { runId: string; id: string }) =>
    api<PayrollRunDetailDto>(`/payroll/runs/${runId}/adjustments/${id}`, { method: 'DELETE' }),
  );

export const fmtMoney = (amount: number, currency: string, locale: string) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(
    amount,
  );

/** The month name, e.g. "December 2026". */
export const fmtMonth = (month: string, locale: string) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
