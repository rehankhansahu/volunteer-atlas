import Link from 'next/link';
import { SpotlightCard } from '@/components/clean-pro';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicNav />
      <main className="mx-auto flex w-full max-w-[720px] flex-1 items-center px-5 py-12">
        <SpotlightCard className="w-full p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--bd)] bg-[var(--bg)] text-[22px] text-[var(--ac-text)]">
            <i className="bi bi-compass" />
          </div>
          <div className="font-mono text-[12px] font-semibold tracking-widest text-[var(--ac-text)] uppercase">
            404 &bull; Not Found
          </div>
          <h1 className="mt-1 mb-2 text-[28px] font-bold text-[var(--tx)]">Page not found</h1>
          <p className="mx-auto mb-5 max-w-md text-[14px] text-[var(--mu)]">
            The page you requested does not exist or may have moved. Return to Volunteer Atlas home
            to continue.
          </p>
          <Link href="/" className="btn-clean no-underline">
            <i className="bi bi-house" />
            Back to Home
          </Link>
        </SpotlightCard>
      </main>
      <PublicFooter />
    </div>
  );
}
