import type { Metadata } from 'next';
import { JobsPage } from '@/features/recruitment/JobsPage';

export const metadata: Metadata = { title: 'Jobs' };

export default function Page() {
  return <JobsPage />;
}
