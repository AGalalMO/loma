import type { Metadata } from 'next';
import { TimesheetReportPage } from '@/features/timesheet/TimesheetReportPage';

export const metadata: Metadata = { title: 'Timesheet report' };

export default function Page() {
  return <TimesheetReportPage />;
}
