import type { Metadata } from 'next';
import { RequestsInboxPage } from '@/features/requests/RequestsInboxPage';

export const metadata: Metadata = { title: 'Requests' };

export default function Page() {
  return <RequestsInboxPage />;
}
