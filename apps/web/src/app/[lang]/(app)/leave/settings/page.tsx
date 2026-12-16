import type { Metadata } from 'next';
import { LeaveSettingsPage } from '@/features/leave/LeaveSettingsPage';

export const metadata: Metadata = { title: 'Leave settings' };

export default function Page() {
  return <LeaveSettingsPage />;
}
