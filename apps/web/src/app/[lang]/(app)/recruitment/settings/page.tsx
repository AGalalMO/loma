import type { Metadata } from 'next';
import { RecruitmentSettingsPage } from '@/features/recruitment/RecruitmentSettingsPage';

export const metadata: Metadata = { title: 'Recruitment settings' };

export default function Page() {
  return <RecruitmentSettingsPage />;
}
