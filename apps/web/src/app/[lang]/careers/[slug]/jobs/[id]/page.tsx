import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JobPage } from '@/features/careers/JobPage';

export const metadata: Metadata = { title: 'Careers' };

export default function Page() {
  return (
    <Suspense>
      <JobPage />
    </Suspense>
  );
}
