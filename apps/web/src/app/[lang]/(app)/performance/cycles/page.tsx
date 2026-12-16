import type { Metadata } from 'next';
import { CyclesPage } from '@/features/performance/CyclesPage';

export const metadata: Metadata = { title: 'Review cycles' };

export default function Page() {
  return <CyclesPage />;
}
