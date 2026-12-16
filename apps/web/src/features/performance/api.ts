'use client';

import type {
  GoalDto,
  GoalInput,
  GoalStatus,
  MyPerformanceDto,
  PerformanceReviewDto,
  ReviewCycleActionInput,
  ReviewCycleDto,
  ReviewCycleInput,
  ReviewPartInput,
  ReviewStatus,
  UpdateGoalInput,
  UpdateReviewCycleInput,
} from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['performance'] as const;

export const REVIEW_TONE: Record<ReviewStatus, 'warning' | 'brand' | 'success'> = {
  self_review: 'warning',
  manager_review: 'brand',
  completed: 'success',
};

export const GOAL_TONE: Record<GoalStatus, 'neutral' | 'brand' | 'warning' | 'success' | 'danger'> = {
  not_started: 'neutral',
  on_track: 'brand',
  at_risk: 'warning',
  done: 'success',
  cancelled: 'danger',
};

export const CYCLE_TONE = { draft: 'neutral', active: 'success', closed: 'brand' } as const;

export const useMyPerformance = () =>
  useQuery({
    queryKey: [...key, 'me'],
    queryFn: ({ signal }) => api<MyPerformanceDto>('/performance/me', { signal }),
  });

export const useCycles = (enabled = true) =>
  useQuery({
    queryKey: [...key, 'cycles'],
    queryFn: ({ signal }) => api<ReviewCycleDto[]>('/performance/cycles', { signal }),
    enabled,
  });

export interface ReviewsQuery {
  scope: 'team' | 'all';
  cycleId?: string;
  status?: ReviewStatus;
}

export const useReviews = (query: ReviewsQuery) =>
  useQuery({
    queryKey: [...key, 'reviews', query],
    queryFn: ({ signal }) => api<PerformanceReviewDto[]>('/performance/reviews', { query: { ...query }, signal }),
  });

export const useGoals = (employeeId: string | undefined) =>
  useQuery({
    queryKey: [...key, 'goals', employeeId],
    queryFn: ({ signal }) => api<GoalDto[]>('/performance/goals', { query: { employeeId }, signal }),
    enabled: !!employeeId,
  });

/** Reviews, goals and cycle counts depend on each other, so every write refreshes them all. */
function usePerformanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: key }) });
}

export const useSaveCycle = () =>
  usePerformanceMutation(({ id, input }: { id?: string; input: ReviewCycleInput | UpdateReviewCycleInput }) =>
    id
      ? api<ReviewCycleDto>(`/performance/cycles/${id}`, { method: 'PATCH', body: input })
      : api<ReviewCycleDto>('/performance/cycles', { method: 'POST', body: input }),
  );

export const useCycleAction = () =>
  usePerformanceMutation(({ id, input }: { id: string; input: ReviewCycleActionInput }) =>
    api<ReviewCycleDto>(`/performance/cycles/${id}/actions`, { method: 'POST', body: input }),
  );

export const useDeleteCycle = () =>
  usePerformanceMutation((id: string) => api<void>(`/performance/cycles/${id}`, { method: 'DELETE' }));

export const useSaveReviewPart = () =>
  usePerformanceMutation(({ id, part, input }: { id: string; part: 'self' | 'manager'; input: ReviewPartInput }) =>
    api<PerformanceReviewDto>(`/performance/reviews/${id}/${part}`, { method: 'PUT', body: input }),
  );

export const useSaveGoal = () =>
  usePerformanceMutation(({ id, input }: { id?: string; input: GoalInput | UpdateGoalInput }) =>
    id
      ? api<GoalDto>(`/performance/goals/${id}`, { method: 'PATCH', body: input })
      : api<GoalDto>('/performance/goals', { method: 'POST', body: input }),
  );

export const useDeleteGoal = () =>
  usePerformanceMutation((id: string) => api<void>(`/performance/goals/${id}`, { method: 'DELETE' }));
