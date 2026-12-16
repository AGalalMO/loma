import type { Metadata } from 'next';
import { OrganizationPage } from '@/features/organization/OrganizationPage';

export const metadata: Metadata = { title: 'Organization' };

export default function Page() {
  return <OrganizationPage />;
}
