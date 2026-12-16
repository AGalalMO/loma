import type { Metadata } from 'next';
import { MyTasksPage } from '@/features/onboarding/MyTasksPage';

export const metadata: Metadata = { title: 'My tasks' };

export default function Page() {
  return <MyTasksPage />;
}
