import type { Metadata } from 'next';
import { LeaveRequestsPage } from '@/features/leave/LeaveRequestsPage';

export const metadata: Metadata = { title: 'Leave requests' };

export default function Page() {
  return <LeaveRequestsPage />;
}
