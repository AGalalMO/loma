import type { Metadata } from 'next';
import { ChecklistsPage } from '@/features/onboarding/ChecklistsPage';

export const metadata: Metadata = { title: 'Onboarding & offboarding' };

export default function Page() {
  return <ChecklistsPage />;
}
