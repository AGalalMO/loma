import type { Metadata } from 'next';
import { MyRequestsPage } from '@/features/requests/MyRequestsPage';

export const metadata: Metadata = { title: 'My requests' };

export default function Page() {
  return <MyRequestsPage />;
}
