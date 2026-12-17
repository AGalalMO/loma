import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OfferPage } from '@/features/careers/OfferPage';

export const metadata: Metadata = { title: 'Job offer' };

export default function Page() {
  return (
    <Suspense>
      <OfferPage />
    </Suspense>
  );
}
