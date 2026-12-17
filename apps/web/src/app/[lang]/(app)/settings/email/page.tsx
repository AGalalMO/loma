import type { Metadata } from 'next';
import { EmailSettingsPage } from '@/features/company/EmailSettingsPage';

export const metadata: Metadata = { title: 'Email settings' };

export default function Page() {
  return <EmailSettingsPage />;
}
