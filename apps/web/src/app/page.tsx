import type { Metadata } from 'next';
import Link from 'next/link';
import { AnimatedCounter, ProgressBar, SpotlightCard } from '@/components/clean-pro';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';
import type { TenantItem } from '@/lib/types';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Volunteer Atlas — A Smart Multi-Tenant Volunteer Management Platform',
  description:
    'Apply to events, get assigned roles, track your attendance, and earn participation certificates across organizations with Volunteer Atlas.',
};

async function fetchPublicTenants(): Promise<TenantItem[]> {
  const apiUrl =
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:4000/api/v1';
  try {
    const res = await fetch(`${apiUrl.replace(/\/$/, '')}/tenants`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: TenantItem[] };
    return json.data ?? [];
  } catch {
    return [];
  }
}

const FEATURES = [
  {
    icon: 'bi-calendar-check',
    title: 'Browse & Apply',
    desc: 'View all available events in your organization and submit your application with a single click.',
  },
  {
    icon: 'bi-tag',
    title: 'Role Assignment',
    desc: 'Organization admins assign specific roles like Registration Desk, Stage Management, Photography, and more.',
  },
  {
    icon: 'bi-qr-code-scan',
    title: 'QR & Live Attendance',
    desc: 'Admins mark attendance or display signed event QR codes for instant real-time Socket.IO check-ins.',
  },
  {
    icon: 'bi-award',
    title: 'Verified PDF Certificates',
    desc: 'Download A4 participation PDFs embedded with QR verification codes verifiable publicly at /verify.',
  },
  {
    icon: 'bi-speedometer2',
    title: 'Admin & SuperAdmin Consoles',
    desc: 'Dedicated dashboards with live stats, organization onboarding, and filterable security audit logs.',
  },
  {
    icon: 'bi-shield-check',
    title: 'Multi-Tenant Isolation',
    desc: 'Strict tenant_id scoping, RBAC guards, Redis caching, and asynchronous Kafka pipelines.',
  },
];

const STEPS = [
  { num: 1, title: 'Register', desc: 'Create your free account.' },
  { num: 2, title: 'Apply', desc: 'Apply to events that interest you.' },
  { num: 3, title: 'Get Approved', desc: 'Admin reviews your application.' },
  { num: 4, title: 'Check In', desc: 'Scan QR or get marked present.' },
  { num: 5, title: 'Verify PDF', desc: 'Download & share your certificate.' },
];

export default async function HomePage() {
  const tenants = await fetchPublicTenants();

  return (
    <div className="flex min-h-screen flex-col">
      <PublicNav />

      <main className="mx-auto w-full max-w-[1040px] flex-1 px-5 pt-12 pb-16">
        {/* HERO */}
        <section className="max-w-[680px] pb-10">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--ac-border)] bg-[var(--ac-soft)] px-3.5 py-1 text-[12.5px] font-medium text-[var(--ac)]">
            <i className="bi bi-stars" />
            <span>A Smart Multi-Tenant Volunteer Management Platform</span>
          </div>
          <h1 className="mb-3.5 font-extrabold text-[var(--tx)]">
            Run volunteer programs <span className="text-[var(--ac)]">without spreadsheets.</span>
          </h1>
          <p className="mb-6 text-[16px] leading-[1.65] text-[var(--mu)]">
            Create events, approve applications, track attendance via QR check-ins, and issue
            verifiable PDF certificates — isolated cleanly per organization on Volunteer Atlas.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/volunteer/register" className="btn-clean no-underline">
              <i className="bi bi-person-plus" />
              Get Started Free
            </Link>
            <Link
              href="/volunteer/login"
              className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-5 py-2.5 text-[14.5px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac)]"
            >
              <i className="bi bi-box-arrow-in-right" />
              Sign In
            </Link>
            <Link
              href="/verify"
              className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-4 py-2.5 text-[14px] font-medium text-[var(--mu)] no-underline transition-colors hover:border-[var(--ac)] hover:text-[var(--ac)]"
            >
              <i className="bi bi-patch-check" />
              Verify Certificate
            </Link>
          </div>

          {tenants.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-medium text-[var(--mu)]">
                Active Organizations:
              </span>
              {tenants.map((t) => (
                <span
                  key={t.id}
                  className="rounded-full border border-[var(--bd)] bg-[var(--sf)] px-3 py-1 text-[12px] font-medium text-[var(--tx)]"
                >
                  <i className="bi bi-building mr-1.5 text-[var(--ac)]" />
                  {t.name}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* ANIMATED METRICS STRIP */}
        <SpotlightCard className="mb-8 grid grid-cols-1 gap-6 p-6 md:grid-cols-3">
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-medium text-[var(--mu)]">
              Multi-Tenant Isolation
            </h3>
            <div className="text-[28px] font-bold tracking-[-0.02em] text-[var(--tx)]">
              <AnimatedCounter value={100} />%
            </div>
            <ProgressBar percent={100} className="mt-2.5" />
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-medium text-[var(--mu)]">
              Specialized Event Roles
            </h3>
            <div className="text-[28px] font-bold tracking-[-0.02em] text-[var(--tx)]">
              <AnimatedCounter value={6} />+
            </div>
            <ProgressBar percent={78} className="mt-2.5" />
          </div>
          <div>
            <h3 className="m-0 mb-1 text-[13px] font-medium text-[var(--mu)]">
              Live &amp; Async Throughput
            </h3>
            <div className="text-[28px] font-bold tracking-[-0.02em] text-[var(--tx)]">
              <AnimatedCounter value={99} />%
            </div>
            <ProgressBar percent={92} className="mt-2.5" />
          </div>
        </SpotlightCard>

        {/* 3-COLUMN HIGHLIGHTS STRIP (style2-clean-pro layout) */}
        <SpotlightCard className="mb-12 grid grid-cols-1 divide-y divide-[var(--bd)] p-0 md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-5">
            <b className="text-[14.5px] font-semibold text-[var(--tx)]">Separate workspaces</b>
            <p className="mt-1 mb-0 text-[13px] text-[var(--mu)]">
              Every organization operates with strict tenant_id isolation and custom roles.
            </p>
          </div>
          <div className="p-5">
            <b className="text-[14.5px] font-semibold text-[var(--tx)]">Live attendance</b>
            <p className="mt-1 mb-0 text-[13px] text-[var(--mu)]">
              See QR check-ins and application approvals update instantaneously via Socket.IO.
            </p>
          </div>
          <div className="p-5">
            <b className="text-[14.5px] font-semibold text-[var(--tx)]">Verified certificates</b>
            <p className="mt-1 mb-0 text-[13px] text-[var(--mu)]">
              PDFs include embedded QR verification codes backed by public /verify lookups.
            </p>
          </div>
        </SpotlightCard>

        {/* FEATURES */}
        <section className="mb-14">
          <div className="mb-7 max-w-[500px]">
            <div className="mb-1.5 text-[11.5px] font-semibold tracking-[0.14em] text-[var(--ac)] uppercase">
              Platform Features
            </div>
            <h2 className="m-0 mb-2 text-[clamp(22px,3vw,32px)] font-bold text-[var(--tx)]">
              Everything you need to coordinate volunteers
            </h2>
            <p className="m-0 text-[14.5px] text-[var(--mu)]">
              A complete workflow for event organizers and volunteers — from application to verified
              certificate.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {FEATURES.map((feat) => (
              <SpotlightCard
                key={feat.title}
                className="h-full p-6 transition-colors hover:border-[var(--ac-border)]"
              >
                <div className="mb-3.5 flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--ac-border)] bg-[var(--ac-soft)] text-[18px] text-[var(--ac)]">
                  <i className={`bi ${feat.icon}`} />
                </div>
                <div className="mb-1 text-[15px] font-semibold text-[var(--tx)]">{feat.title}</div>
                <p className="m-0 text-[13.5px] leading-[1.6] text-[var(--mu)]">{feat.desc}</p>
              </SpotlightCard>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="mb-14">
          <SpotlightCard className="p-7">
            <div className="mb-7 text-center">
              <div className="mb-1.5 text-[11.5px] font-semibold tracking-[0.14em] text-[var(--ac)] uppercase">
                How It Works
              </div>
              <h2 className="m-0 text-[clamp(20px,2.8vw,28px)] font-bold text-[var(--tx)]">
                Simple 5-step process
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-5">
              {STEPS.map((step) => (
                <div key={step.num} className="text-center">
                  <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--ac-border)] bg-[var(--ac-soft)] text-[13.5px] font-bold text-[var(--ac)]">
                    {step.num}
                  </div>
                  <div className="mb-0.5 text-[14px] font-semibold text-[var(--tx)]">
                    {step.title}
                  </div>
                  <p className="m-0 text-[12.5px] text-[var(--mu)]">{step.desc}</p>
                </div>
              ))}
            </div>
          </SpotlightCard>
        </section>

        {/* CTA */}
        <SpotlightCard className="mx-auto max-w-[660px] border-[var(--ac-border)] px-7 py-10 text-center">
          <h2 className="m-0 mb-2 text-[24px] font-bold text-[var(--tx)]">
            Ready to start volunteering?
          </h2>
          <p className="mx-auto mb-6 max-w-md text-[14.5px] text-[var(--mu)]">
            Create your free Volunteer Atlas account and join an organization workspace today.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/volunteer/register" className="btn-clean no-underline">
              <i className="bi bi-person-plus" />
              Create Free Account
            </Link>
            <Link
              href="/volunteer/login"
              className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-5 py-2.5 text-[14.5px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac)]"
            >
              <i className="bi bi-box-arrow-in-right" />
              Sign In
            </Link>
          </div>
        </SpotlightCard>
      </main>

      <PublicFooter />
    </div>
  );
}
