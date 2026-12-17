import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CareersPage } from '@/features/careers/CareersPage';

export const metadata: Metadata = { title: 'Careers' };

export default function Page() {
  return (
    <Suspense>
      <CareersPage />
    </Suspense>
  );
}
