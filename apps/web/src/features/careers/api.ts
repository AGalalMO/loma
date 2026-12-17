'use client';

import type { OfferResponseInput, PublicCareersDto, PublicJobDto, PublicOfferDto } from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const useCareers = (slug: string) =>
  useQuery({
    queryKey: ['careers', slug],
    queryFn: ({ signal }) => api<PublicCareersDto>(`/public/careers/${slug}`, { signal }),
    retry: false,
  });

export const usePublicJob = (slug: string, id: string) =>
  useQuery({
    queryKey: ['careers', slug, id],
    queryFn: ({ signal }) => api<PublicJobDto>(`/public/careers/${slug}/jobs/${id}`, { signal }),
    retry: false,
  });

export const useApplyToJob = (slug: string, id: string) =>
  useMutation({
    mutationFn: (body: FormData) => api<{ ok: true }>(`/public/careers/${slug}/jobs/${id}/apply`, { method: 'POST', body }),
  });

export const useOffer = (token: string) =>
  useQuery({
    queryKey: ['offer', token],
    queryFn: ({ signal }) => api<PublicOfferDto>(`/public/offers/${token}`, { signal }),
    retry: false,
  });

export const useRespondToOffer = (token: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: OfferResponseInput) => api<PublicOfferDto>(`/public/offers/${token}`, { method: 'POST', body }),
    onSuccess: (offer) => client.setQueryData(['offer', token], offer),
  });
};
