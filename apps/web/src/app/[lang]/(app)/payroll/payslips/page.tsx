import type { Metadata } from 'next';
import { MyPayslipsPage } from '@/features/payroll/MyPayslipsPage';

export const metadata: Metadata = { title: 'My payslips' };

export default function Page() {
  return <MyPayslipsPage />;
}
