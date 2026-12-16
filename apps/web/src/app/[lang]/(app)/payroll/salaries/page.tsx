import type { Metadata } from 'next';
import { SalariesPage } from '@/features/payroll/SalariesPage';

export const metadata: Metadata = { title: 'Salaries' };

export default function Page() {
  return <SalariesPage />;
}
