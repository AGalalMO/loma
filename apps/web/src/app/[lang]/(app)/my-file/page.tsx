import type { Metadata } from 'next';
import { MyFilePage } from '@/features/employees/MyFilePage';

export const metadata: Metadata = { title: 'My file' };

export default function Page() {
  return <MyFilePage />;
}
