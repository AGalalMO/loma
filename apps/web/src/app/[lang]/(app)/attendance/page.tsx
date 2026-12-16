import type { Metadata } from 'next';
import { MyAttendancePage } from '@/features/attendance/MyAttendancePage';

export const metadata: Metadata = { title: 'My attendance' };

export default function Page() {
  return <MyAttendancePage />;
}
