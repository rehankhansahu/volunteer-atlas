import type { Metadata } from 'next';
import type React from 'react';

export const metadata: Metadata = {
  title: 'Platform Console — Volunteer Atlas',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function SuperAdminLoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
