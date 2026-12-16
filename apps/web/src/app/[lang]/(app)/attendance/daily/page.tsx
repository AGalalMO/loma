import type { Metadata } from 'next';
import { DailyAttendancePage } from '@/features/attendance/DailyAttendancePage';

export const metadata: Metadata = { title: 'Daily attendance' };

export default function Page() {
  return <DailyAttendancePage />;
}
