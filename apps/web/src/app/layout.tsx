import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Volunteer Atlas — A Smart Multi-Tenant Volunteer Management Platform',
  description:
    'Volunteer Atlas helps organizations manage events, volunteers, roles, attendance, and participation certificates.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
