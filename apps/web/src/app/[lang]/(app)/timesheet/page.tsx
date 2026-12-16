import type { Metadata } from 'next';
import { MyTimesheetPage } from '@/features/timesheet/MyTimesheetPage';

export const metadata: Metadata = { title: 'My timesheet' };

export default function Page() {
  return <MyTimesheetPage />;
}
