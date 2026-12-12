import type { Metadata } from 'next';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Volunteer Atlas — A Smart Multi-Tenant Volunteer Management Platform',
    template: '%s — Volunteer Atlas',
  },
  description:
    'Volunteer Atlas is a smart multi-tenant SaaS platform empowering organizations to manage events, volunteer applications, roles, attendance, and PDF certificates.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
