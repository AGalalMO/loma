import type { Metadata } from 'next';
import { OrgChartPage } from '@/features/employees/OrgChartPage';

export const metadata: Metadata = { title: 'Org chart' };

export default function Page() {
  return <OrgChartPage />;
}
