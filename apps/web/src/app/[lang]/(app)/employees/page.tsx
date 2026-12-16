import type { Metadata } from 'next';
import { EmployeesPage } from '@/features/employees/EmployeesPage';

export const metadata: Metadata = { title: 'Employees' };

export default function Page() {
  return <EmployeesPage />;
}
