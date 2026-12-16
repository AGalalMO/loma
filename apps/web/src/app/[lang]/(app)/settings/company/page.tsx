import type { Metadata } from 'next';
import { CompanySettingsPage } from '@/features/company/CompanySettingsPage';

export const metadata: Metadata = { title: 'Company settings' };

export default function Page() {
  return <CompanySettingsPage />;
}
