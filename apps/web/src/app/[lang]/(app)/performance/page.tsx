import type { Metadata } from 'next';
import { MyPerformancePage } from '@/features/performance/MyPerformancePage';

export const metadata: Metadata = { title: 'My performance' };

export default function Page() {
  return <MyPerformancePage />;
}
