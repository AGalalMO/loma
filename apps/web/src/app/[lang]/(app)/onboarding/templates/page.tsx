import type { Metadata } from 'next';
import { TemplatesPage } from '@/features/onboarding/TemplatesPage';

export const metadata: Metadata = { title: 'Checklist templates' };

export default function Page() {
  return <TemplatesPage />;
}
