import type { Metadata } from 'next';
import { RunsPage } from '@/features/payroll/RunsPage';

export const metadata: Metadata = { title: 'Payroll' };

export default function Page() {
  return <RunsPage />;
}
