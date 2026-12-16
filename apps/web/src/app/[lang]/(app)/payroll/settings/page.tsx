import type { Metadata } from 'next';
import { PayrollSettingsPage } from '@/features/payroll/PayrollSettingsPage';

export const metadata: Metadata = { title: 'Payroll settings' };

export default function Page() {
  return <PayrollSettingsPage />;
}
