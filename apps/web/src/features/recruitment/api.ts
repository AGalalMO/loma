'use client';

import type {
  ApplicationDto,
  ApplicationInput,
  ApplicationStage,
  CandidateDto,
  CandidateInput,
  HireInput,
  InterviewDto,
  InterviewInput,
  JobDto,
  JobInput,
  JobStatus,
  MessageChannel,
  MessageKey,
  MessageTemplateDto,
  MessageTemplateInput,
  OfferStatus,
  Paginated,
  RecruitmentSetupDto,
  ScorecardInput,
  UpdateApplicationInput,
  UpdateCandidateInput,
  UpdateInterviewInput,
  UpdateJobInput,
} from '@hrms/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

const key = ['recruitment'] as const;

/** The stages shown as pipeline columns, in order; rejected and withdrawn are listed apart. */
export const PIPELINE: ApplicationStage[] = ['applied', 'screening', 'interview', 'offer', 'hired'];

export const STAGE_TONE: Record<ApplicationStage, 'neutral' | 'brand' | 'warning' | 'success' | 'danger'> = {
  applied: 'neutral',
  screening: 'brand',
  interview: 'brand',
  offer: 'warning',
  hired: 'success',
  rejected: 'danger',
  withdrawn: 'neutral',
};

export const OFFER_TONE: Record<OfferStatus, 'warning' | 'success' | 'danger'> = {
  sent: 'warning',
  accepted: 'success',
  declined: 'danger',
};

export const JOB_TONE: Record<JobStatus, 'neutral' | 'success' | 'warning'> = {
  draft: 'neutral',
  open: 'success',
  on_hold: 'warning',
  closed: 'neutral',
};

export const useJobs = (status?: JobStatus) =>
  useQuery({
    queryKey: [...key, 'jobs', status],
    queryFn: ({ signal }) => api<JobDto[]>('/recruitment/jobs', { query: { status }, signal }),
  });

export const usePipeline = (jobId: string | undefined) =>
  useQuery({
    queryKey: [...key, 'pipeline', jobId],
    queryFn: ({ signal }) => api<ApplicationDto[]>(`/recruitment/jobs/${jobId}/applications`, { signal }),
    enabled: !!jobId,
  });

export const useApplication = (id: string | undefined) =>
  useQuery({
    queryKey: [...key, 'application', id],
    queryFn: ({ signal }) => api<ApplicationDto>(`/recruitment/applications/${id}`, { signal }),
    enabled: !!id,
  });

export interface CandidatesQuery {
  q?: string;
  jobId?: string;
  page: number;
  pageSize: number;
}

export const useCandidates = (query: CandidatesQuery) =>
  useQuery({
    queryKey: [...key, 'candidates', query],
    queryFn: ({ signal }) => api<Paginated<CandidateDto>>('/recruitment/candidates', { query: { ...query }, signal }),
    placeholderData: keepPreviousData,
  });

export const useMyInterviews = () =>
  useQuery({
    queryKey: [...key, 'my-interviews'],
    queryFn: ({ signal }) => api<InterviewDto[]>('/recruitment/interviews/mine', { signal }),
  });

function useRecruitmentMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => client.invalidateQueries({ queryKey: key }) });
}

export const useSaveJob = () =>
  useRecruitmentMutation(({ id, input }: { id?: string; input: JobInput | UpdateJobInput }) =>
    id
      ? api<JobDto>(`/recruitment/jobs/${id}`, { method: 'PATCH', body: input })
      : api<JobDto>('/recruitment/jobs', { method: 'POST', body: input }),
  );

export const useSaveCandidate = () =>
  useRecruitmentMutation(({ id, input }: { id?: string; input: CandidateInput | UpdateCandidateInput }) =>
    id
      ? api<CandidateDto>(`/recruitment/candidates/${id}`, { method: 'PATCH', body: input })
      : api<CandidateDto>('/recruitment/candidates', { method: 'POST', body: input }),
  );

export const useMergeCandidate = () =>
  useRecruitmentMutation(({ id, intoId }: { id: string; intoId: string }) =>
    api<CandidateDto>(`/recruitment/candidates/${id}/merge`, { method: 'POST', body: { intoId } }),
  );

export const uploadCv = (candidateId: string, file: File) => {
  const body = new FormData();
  body.append('file', file);
  return api<CandidateDto>(`/recruitment/candidates/${candidateId}/cv`, { method: 'PUT', body });
};

export const useUploadCv = () =>
  useRecruitmentMutation(({ candidateId, file }: { candidateId: string; file: File }) => uploadCv(candidateId, file));

export const cvUrl = (candidateId: string) => `/api/recruitment/candidates/${candidateId}/cv`;

export const useApply = () =>
  useRecruitmentMutation((input: ApplicationInput) =>
    api<ApplicationDto>('/recruitment/applications', { method: 'POST', body: input }),
  );

export const useUpdateApplication = () =>
  useRecruitmentMutation(({ id, input }: { id: string; input: UpdateApplicationInput }) =>
    api<ApplicationDto>(`/recruitment/applications/${id}`, { method: 'PATCH', body: input }),
  );

export const useSendOffer = () =>
  useRecruitmentMutation(({ id, version }: { id: string; version: number }) =>
    api<ApplicationDto>(`/recruitment/applications/${id}/offer`, { method: 'POST', body: { version } }),
  );

export const useRecruitmentSetup = () =>
  useQuery({
    queryKey: [...key, 'setup'],
    queryFn: ({ signal }) => api<RecruitmentSetupDto>('/recruitment/setup', { signal }),
  });

export const useMessageTemplates = () =>
  useQuery({
    queryKey: [...key, 'templates'],
    queryFn: ({ signal }) => api<MessageTemplateDto[]>('/recruitment/templates', { signal }),
  });

export const useSaveTemplate = () =>
  useRecruitmentMutation(({ key: k, channel, input }: { key: MessageKey; channel: MessageChannel; input: MessageTemplateInput }) =>
    api<MessageTemplateDto>(`/recruitment/templates/${k}/${channel}`, { method: 'PUT', body: input }),
  );

/** Public links of a company's careers page; `source` tags where applicants came from. */
export const careersLinks = (slug: string) => {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const page = `${origin}/careers/${slug}`;
  return {
    page,
    job: (jobId: string, source?: string) => `${page}/jobs/${jobId}${source ? `?source=${source}` : ''}`,
    embed: `<iframe src="${page}?embed=1" style="width:100%;min-height:600px;border:0" title="Careers"></iframe>`,
    feed: `${origin}/api/public/careers/${slug}/feed.xml`,
  };
};

/** LinkedIn's share dialog with the job's link; HR posts it on the company page. */
export const linkedInShareUrl = (jobUrl: string) =>
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(jobUrl)}`;

export const useHire = () =>
  useRecruitmentMutation(({ id, input }: { id: string; input: HireInput }) =>
    api<ApplicationDto>(`/recruitment/applications/${id}/hire`, { method: 'POST', body: input }),
  );

export const useSaveInterview = () =>
  useRecruitmentMutation(({ id, input }: { id?: string; input: InterviewInput | UpdateInterviewInput }) =>
    id
      ? api<InterviewDto>(`/recruitment/interviews/${id}`, { method: 'PATCH', body: input })
      : api<InterviewDto>('/recruitment/interviews', { method: 'POST', body: input }),
  );

export const useSubmitScorecard = () =>
  useRecruitmentMutation(({ id, input }: { id: string; input: ScorecardInput }) =>
    api<InterviewDto>(`/recruitment/interviews/${id}/scorecard`, { method: 'PUT', body: input }),
  );

/** `datetime-local` value (local time) ↔ ISO instant. */
export const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const fromLocalInput = (value: string) => new Date(value).toISOString();