import type { Metadata } from 'next';
import { TeamReviewsPage } from '@/features/performance/TeamReviewsPage';

export const metadata: Metadata = { title: 'Team reviews' };

export default function Page() {
  return <TeamReviewsPage />;
}
