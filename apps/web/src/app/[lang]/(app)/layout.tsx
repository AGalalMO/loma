import { AppShell } from '@/components/shell/AppShell';

/** Every signed-in page. The shell loads the user; each page loads its own data. */
export default function AppLayout({ children }: LayoutProps<'/[lang]'>) {
  return <AppShell>{children}</AppShell>;
}
