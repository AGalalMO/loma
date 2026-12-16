import type { Metadata } from 'next';
import { TimesheetSettingsPage } from '@/features/timesheet/TimesheetSettingsPage';

export const metadata: Metadata = { title: 'Timesheet settings' };

export default function Page() {
  return <TimesheetSettingsPage />;
}
