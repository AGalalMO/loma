import type { Metadata } from 'next';
import { MyInterviewsPage } from '@/features/recruitment/MyInterviewsPage';

export const metadata: Metadata = { title: 'My interviews' };

export default function Page() {
  return <MyInterviewsPage />;
}
