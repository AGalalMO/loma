import type { Metadata } from 'next';
import { MyLeavePage } from '@/features/leave/MyLeavePage';

export const metadata: Metadata = { title: 'My leave' };

export default function Page() {
  return <MyLeavePage />;
}
