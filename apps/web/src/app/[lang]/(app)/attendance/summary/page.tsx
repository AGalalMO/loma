import type { Metadata } from 'next';
import { AttendanceSummaryPage } from '@/features/attendance/AttendanceSummaryPage';

export const metadata: Metadata = { title: 'Attendance summary' };

export default function Page() {
  return <AttendanceSummaryPage />;
}
