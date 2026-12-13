import type { Metadata } from 'next';
import { GlobalSpotlight } from '@/components/global-spotlight';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Volunteer Atlas — A Smart Multi-Tenant Volunteer Management Platform',
    template: '%s — Volunteer Atlas',
  },
  description:
    'Volunteer Atlas is a smart multi-tenant SaaS platform empowering organizations to manage events, volunteer applications, roles, attendance, and PDF certificates.',
  icons: {
    icon: [{ url: '/volunteer-atlas-mark.svg', type: 'image/svg+xml' }],
    shortcut: '/volunteer-atlas-mark.svg',
    apple: '/volunteer-atlas-mark.svg',
  },
};

const THEME_INIT_SCRIPT = `(function(){var r=document.documentElement;try{var s=localStorage.getItem('va_theme');if(s==='light'||s==='dark'){r.dataset.theme=s;}else{delete r.dataset.theme;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <GlobalSpotlight />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
