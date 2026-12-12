import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicNav } from '@/components/layouts/public-nav';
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
    icon: 'bi-check2-square',
    title: 'Attendance Tracking',
    desc: 'Admins mark your attendance as Present or Absent for each event with real-time updates.',
  },
  {
    icon: 'bi-award',
    title: 'PDF Certificates',
    desc: 'Download your official Volunteer Atlas participation certificate as a PDF for every event you attended.',
  },
  {
    icon: 'bi-speedometer2',
    title: 'Admin Dashboard',
    desc: 'Organization admins get a dedicated dashboard with live stats, approvals, and management tools.',
  },
  {
    icon: 'bi-person-check',
    title: 'Real-time Status',
    desc: 'Track your application status — Pending, Approved, or Rejected — instantaneously via live rooms.',
  },
];

const STEPS = [
  { num: 1, title: 'Register', desc: 'Create your free account.' },
  { num: 2, title: 'Apply', desc: 'Apply to events that interest you.' },
  { num: 3, title: 'Get Approved', desc: 'Admin reviews your application.' },
  { num: 4, title: 'Attend', desc: 'Show up and get attendance marked.' },
  { num: 5, title: 'Certificate', desc: 'Download your PDF certificate.' },
];

export default async function HomePage() {
  const tenants = await fetchPublicTenants();

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <PublicNav />

      {/* HERO */}
      <section className="border-b border-[var(--border)] bg-[var(--bg-card)] py-20 text-center transition-colors">
        <div className="mx-auto max-w-[1140px] px-4">
          <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-1.5 text-[12.5px] font-medium tracking-[0.4px] text-[var(--accent)]">
            <i className="bi bi-stars" />
            <span>A Smart Multi-Tenant Volunteer Management Platform</span>
          </div>
          <h1 className="mb-4 text-[clamp(30px,5vw,54px)] leading-[1.15] font-extrabold tracking-[-0.5px] text-[var(--text-primary)]">
            Manage Events.
            <br />
            Empower <span className="text-[var(--accent)]">Volunteers.</span>
          </h1>
          <p className="mx-auto mb-8 max-w-[520px] text-[16.5px] leading-[1.7] text-[var(--text-sub)]">
            Apply to events, get assigned roles, track your attendance, and earn participation
            certificates — all in one multi-tenant Volunteer Atlas workspace.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/volunteer/register"
              className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--accent)] bg-[var(--accent)] px-6 py-3 text-[15px] font-semibold text-white no-underline transition-all hover:-translate-y-0.5 hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)]"
            >
              <i className="bi bi-person-plus" />
              Get Started Free
            </Link>
            <Link
              href="/volunteer/login"
              className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--btn-outline-border)] bg-transparent px-6 py-3 text-[15px] font-medium text-[var(--text-sub)] no-underline transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-light)] hover:text-[var(--accent)]"
            >
              <i className="bi bi-box-arrow-in-right" />
              Sign In
            </Link>
          </div>

          {tenants.length > 0 && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">
                Active Organizations:
              </span>
              {tenants.map((t) => (
                <span
                  key={t.id}
                  className="rounded-full border border-[var(--border)] bg-[var(--stat-bg)] px-3 py-1 text-[12px] font-medium text-[var(--text-sub)]"
                >
                  <i className="bi bi-building mr-1 text-[var(--accent)]" />
                  {t.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* STATS */}
      <div className="border-b border-[var(--border)] bg-[var(--stat-bg)] py-8 transition-colors">
        <div className="mx-auto grid max-w-[1140px] grid-cols-2 gap-4 px-4 md:grid-cols-4">
          {[
            { num: '6+', lbl: 'Volunteer Roles' },
            { num: 'PDF', lbl: 'Certificates' },
            { num: '100%', lbl: 'Multi-Tenant Isolated' },
            { num: 'Live', lbl: 'Status Tracking' },
          ].map((stat) => (
            <div key={stat.lbl} className="text-center">
              <div className="mb-1 text-[30px] leading-none font-extrabold text-[var(--accent)]">
                {stat.num}
              </div>
              <div className="text-[12px] font-semibold tracking-[0.8px] text-[var(--text-muted)] uppercase">
                {stat.lbl}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* FEATURES */}
      <section className="bg-[var(--bg-base)] py-20 transition-colors">
        <div className="mx-auto max-w-[1140px] px-4">
          <div className="mb-12 max-w-[460px]">
            <div className="mb-2.5 text-[11.5px] font-bold tracking-[2px] text-[var(--accent)] uppercase">
              Platform Features
            </div>
            <h2 className="mb-3 text-[clamp(22px,3vw,34px)] font-bold text-[var(--text-primary)]">
              Everything you need to volunteer effectively
            </h2>
            <p className="text-[15.5px] leading-[1.7] text-[var(--text-sub)]">
              A complete system for event organizers and volunteers — from application to
              certificate.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="h-full rounded-[12px] border border-[var(--border)] bg-[var(--bg-feature)] p-6 transition-all hover:-translate-y-0.5 hover:border-[var(--accent)]"
              >
                <div className="mb-4 flex h-[46px] w-[46px] items-center justify-center rounded-[10px] bg-[var(--accent-light)] text-[20px] text-[var(--accent)]">
                  <i className={`bi ${feat.icon}`} />
                </div>
                <div className="mb-1.5 text-[15px] font-semibold text-[var(--text-primary)]">
                  {feat.title}
                </div>
                <p className="m-0 text-[13.5px] leading-[1.65] text-[var(--text-muted)]">
                  {feat.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="border-y border-[var(--border)] bg-[var(--bg-steps)] py-20 transition-colors">
        <div className="mx-auto max-w-[1140px] px-4">
          <div className="mb-12 text-center">
            <div className="mb-2 text-[11.5px] font-bold tracking-[2px] text-[var(--accent)] uppercase">
              How It Works
            </div>
            <h2 className="text-[clamp(22px,3vw,34px)] font-bold text-[var(--text-primary)]">
              Simple 5-step process
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
            {STEPS.map((step) => (
              <div key={step.num} className="text-center">
                <div className="mx-auto mb-3.5 flex h-[38px] w-[38px] items-center justify-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-light)] text-[14px] font-bold text-[var(--accent)]">
                  {step.num}
                </div>
                <div className="mb-1 text-[14px] font-semibold text-[var(--text-primary)]">
                  {step.title}
                </div>
                <p className="text-[12.5px] leading-[1.6] text-[var(--text-muted)]">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-[var(--bg-base)] py-20 transition-colors">
        <div className="mx-auto max-w-[1140px] px-4">
          <div className="mx-auto max-w-[620px] rounded-[16px] border border-[var(--border-accent)] bg-[var(--bg-cta)] px-8 py-14 text-center transition-colors">
            <h2 className="mb-2.5 text-[27px] font-bold text-[var(--text-primary)]">
              Ready to start volunteering?
            </h2>
            <p className="mb-7 text-[15px] text-[var(--text-sub)]">
              Create your free Volunteer Atlas account and start applying to events today.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/volunteer/register"
                className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--accent)] bg-[var(--accent)] px-6 py-3 text-[15px] font-semibold text-white no-underline transition-all hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)]"
              >
                <i className="bi bi-person-plus" />
                Create Free Account
              </Link>
              <Link
                href="/volunteer/login"
                className="inline-flex items-center gap-2 rounded-[8px] border border-[var(--btn-outline-border)] bg-transparent px-6 py-3 text-[15px] font-medium text-[var(--text-sub)] no-underline transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-light)] hover:text-[var(--accent)]"
              >
                <i className="bi bi-box-arrow-in-right" />
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-[var(--border)] bg-[var(--bg-nav)] py-5 text-center transition-colors">
        <p className="m-0 text-[13px] text-[var(--text-muted)]">
          &copy; {new Date().getFullYear()} Volunteer Atlas
          <span className="mx-2 opacity-40">&middot;</span>
          <Link
            href="/admin/login"
            className="text-[var(--text-muted)] no-underline hover:text-[var(--accent)]"
          >
            Admin Panel
          </Link>
        </p>
      </footer>
    </div>
  );
}
