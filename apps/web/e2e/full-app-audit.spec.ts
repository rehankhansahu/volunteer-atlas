import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const AUDIT_SCREENSHOT_DIR = path.resolve(
  'C:/Users/Rehan.Khan.Sahu/.gemini/antigravity/brain/550d2faa-27cf-4c4a-8444-648292d408a8/scratch/screenshots/audit'
);

interface RouteAuditOptions {
  label: string;
  key: string;
  expectFormSpotlightOff?: boolean;
  expectGlobalSpotlight?: 'on' | 'off';
  captureScreenshot?: boolean;
  checkResponsive?: boolean;
}

async function applyTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((chosen) => {
    try {
      window.localStorage.setItem('va_theme', chosen);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.theme = chosen;
  }, theme);
}

async function auditCurrentRoute(page: Page, opts: RouteAuditOptions) {
  for (const theme of ['light', 'dark'] as const) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await applyTheme(page, theme);
    await page.waitForTimeout(320);

    // 1. Check Footer presence, size >= 14px, href, and zero overlap
    const footer = page.locator('footer').first();
    await expect(footer, `${opts.label} [${theme}] footer visible`).toBeVisible();
    const creditLink = footer.locator('a[href*="muhammad-rehan-portfolio"]');
    await expect(creditLink, `${opts.label} [${theme}] developer credit visible`).toBeVisible();
    await expect(creditLink).toHaveAttribute('target', '_blank');
    await expect(creditLink).toHaveAttribute('rel', /noopener/);

    const layoutMetrics = await page.evaluate(() => {
      const f = document.querySelector('footer');
      const link = f?.querySelector('a[href*="muhammad-rehan-portfolio"]');
      const main = document.querySelector('main');
      const fRect = f?.getBoundingClientRect();
      const mRect = main?.getBoundingClientRect();
      return {
        creditFontSize: link ? parseFloat(getComputedStyle(link).fontSize) : 0,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollHeight: document.documentElement.scrollHeight,
        footerTop: fRect?.top ?? -1,
        footerBottom: fRect?.bottom ?? -1,
        mainBottom: mRect?.bottom ?? -1,
      };
    });

    expect(
      layoutMetrics.creditFontSize,
      `${opts.label} [${theme}] footer font >= 14px`
    ).toBeGreaterThanOrEqual(14);
    expect(
      layoutMetrics.scrollWidth,
      `${opts.label} [${theme}] 1280px no horizontal overflow`
    ).toBeLessThanOrEqual(layoutMetrics.innerWidth);
    expect(
      layoutMetrics.footerTop,
      `${opts.label} [${theme}] footer below main`
    ).toBeGreaterThanOrEqual(layoutMetrics.mainBottom - 2);
    // On short pages that don't exceed viewport height, footer reaches bottom of viewport
    if (layoutMetrics.scrollHeight <= layoutMetrics.innerHeight + 2) {
      expect(
        layoutMetrics.footerBottom,
        `${opts.label} [${theme}] short page footer at bottom`
      ).toBeGreaterThanOrEqual(layoutMetrics.innerHeight - 2);
    }

    // 2. Spotlight rule verification
    const expectedSpot = opts.expectGlobalSpotlight ?? 'on';
    const spotStats = await page.evaluate((expectFormOff) => {
      const root = document.documentElement;
      const spot = document.querySelector('.spot');
      const spotZ = spot ? Number(getComputedStyle(spot).zIndex) : 0;
      const controls = Array.from(
        document.querySelectorAll('button, input, select, textarea')
      ).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const minControlZ =
        controls.length > 0
          ? Math.min(...controls.map((el) => Number(getComputedStyle(el).zIndex) || 0))
          : 10;
      const hasNoSpotlightAncestor = expectFormOff
        ? Boolean(
            document.querySelector('main form, main input, main select')?.closest('.no-spotlight')
          )
        : null;
      return {
        dataSpotlight: root.dataset.spotlight ?? null,
        hasSpot: Boolean(spot),
        spotZ,
        minControlZ,
        hasNoSpotlightAncestor,
        formInsideSpotlight: expectFormOff
          ? Boolean(
              document.querySelector('main form, main input, main select')?.closest('.spotlight')
            )
          : false,
      };
    }, Boolean(opts.expectFormSpotlightOff));

    expect(spotStats.dataSpotlight, `${opts.label} data-spotlight`).toBe(expectedSpot);
    if (expectedSpot === 'on') {
      expect(spotStats.hasSpot, `${opts.label} .spot present`).toBe(true);
      expect(spotStats.minControlZ, `${opts.label} controls z >= spotZ`).toBeGreaterThan(
        spotStats.spotZ
      );
    }
    if (opts.expectFormSpotlightOff) {
      expect(spotStats.hasNoSpotlightAncestor, `${opts.label} form card has .no-spotlight`).toBe(
        true
      );
      expect(spotStats.formInsideSpotlight, `${opts.label} form card has NO .spotlight`).toBe(
        false
      );
    }

    // 3. Input/Select/Textarea unified focus style check
    const firstField = page
      .locator('main input:not([type="checkbox"]):not([type="radio"]), main select, main textarea')
      .first();
    if ((await firstField.count()) > 0 && (await firstField.isVisible())) {
      await firstField.focus();
      await expect(firstField, `${opts.label} [${theme}] input focus border = --ac`).toHaveCSS(
        'border-color',
        'rgb(99, 102, 241)'
      );
      await expect(firstField, `${opts.label} [${theme}] input radius`).toHaveCSS(
        'border-radius',
        '8px'
      );
      await expect(firstField, `${opts.label} [${theme}] no default outline`).toHaveCSS(
        'outline-style',
        'none'
      );
      const boxShadow = await firstField.evaluate((el) => getComputedStyle(el).boxShadow);
      expect(boxShadow, `${opts.label} [${theme}] focus ring`).not.toBe('none');
    }

    // 4. Axe accessibility serious/critical check (Light & Dark)
    const axe = await new AxeBuilder({ page }).analyze();
    const blockers = axe.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical'
    );
    expect(
      blockers,
      `${opts.label} [${theme}] axe blockers: ${JSON.stringify(
        blockers.map((v) => ({
          id: v.id,
          impact: v.impact,
          targets: v.nodes.slice(0, 3).map((n) => n.target),
        }))
      )}`
    ).toHaveLength(0);

    if (opts.captureScreenshot) {
      await page.screenshot({
        path: path.join(AUDIT_SCREENSHOT_DIR, `${opts.key}-desktop-${theme}.png`),
      });
    }

    // 5. Responsive horizontal overflow check at 768x1024 and 375x667
    if (opts.checkResponsive !== false) {
      for (const vp of [
        { name: '768x1024', width: 768, height: 1024 },
        { name: '375x667', width: 375, height: 667 },
      ] as const) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          overflow.scrollWidth,
          `${opts.label} [${theme}] @ ${vp.name} zero horizontal overflow`
        ).toBeLessThanOrEqual(overflow.clientWidth);

        if (opts.captureScreenshot && vp.width === 375) {
          await page.screenshot({
            path: path.join(AUDIT_SCREENSHOT_DIR, `${opts.key}-mobile-${theme}.png`),
          });
        }
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(150);
}

test.describe('Project-Wide 29-Route UI, Input Focus, Footer, Spotlight & Axe Audit', () => {
  test.beforeAll(() => {
    fs.mkdirSync(AUDIT_SCREENSHOT_DIR, { recursive: true });
  });

  test('Public routes, Volunteer portal (incl. [id]), and Admin/SuperAdmin portal (incl. dynamic IDs)', async ({
    page,
  }) => {
    test.setTimeout(360_000);

    // A. Public routes (landing + 404; auth/verify already tested in auth-verify-redesign.spec.ts)
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByText('Volunteer Atlas').first()).toBeVisible();
    await auditCurrentRoute(page, {
      label: '/',
      key: 'public-home',
      captureScreenshot: true,
    });

    await page.goto('/nonexistent-404-audit', { waitUntil: 'networkidle' });
    await expect(page.getByText('Page not found')).toBeVisible();
    await auditCurrentRoute(page, {
      label: '/404',
      key: 'public-404',
      captureScreenshot: true,
    });

    // B. Volunteer Portal (register fresh volunteer so events show View Details links for [id] + check empty lists)
    const uniq = Date.now();
    await page.goto('/volunteer/register', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Full Name/i }).fill(`Audit Vol ${uniq}`);
    await page.getByRole('textbox', { name: /Department/i }).fill('Software Engineering');
    await page
      .getByRole('textbox', { name: /Email Address/i })
      .fill(`audit.vol.${uniq}@comsats-welfare.org`);
    await page.getByRole('textbox', { name: /Phone Number/i }).fill('+92 300 7770199');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasVol#2026');
    await page.getByRole('textbox', { name: /Confirm Password/i }).fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/volunteer\/dashboard/);

    await auditCurrentRoute(page, {
      label: '/volunteer/dashboard',
      key: 'volunteer-dashboard',
      captureScreenshot: true,
    });

    // Visit Volunteer sidebar routes via in-app links so auth session persists cleanly
    const volunteerMenuRoutes = [
      { link: 'Available Events', url: /\/volunteer\/events/, key: 'volunteer-events', shot: true },
      { link: 'My Applications', url: /\/volunteer\/applications/, key: 'volunteer-applications' },
      { link: 'My Roles', url: /\/volunteer\/roles/, key: 'volunteer-roles' },
      { link: 'My Attendance', url: /\/volunteer\/attendance/, key: 'volunteer-attendance' },
      {
        link: 'QR Check-In',
        url: /\/volunteer\/check-in/,
        key: 'volunteer-check-in',
        formOff: true,
        shot: true,
      },
      { link: 'My Certificates', url: /\/volunteer\/certificates/, key: 'volunteer-certificates' },
    ];

    for (const item of volunteerMenuRoutes) {
      await page.getByRole('link', { name: item.link }).first().click();
      await expect(page).toHaveURL(item.url);
      await page.waitForLoadState('networkidle');
      await auditCurrentRoute(page, {
        label: `/${item.key.replace('-', '/')}`,
        key: item.key,
        expectFormSpotlightOff: item.formOff,
        captureScreenshot: Boolean(item.shot),
      });

      // From Available Events, click into dynamic /volunteer/events/[id]
      if (item.key === 'volunteer-events') {
        const viewDetails = page.getByRole('link', { name: 'View Details' }).first();
        await viewDetails.scrollIntoViewIfNeeded();
        await Promise.all([
          page.waitForURL(/\/volunteer\/events\/[0-9a-f-]+/i),
          viewDetails.click(),
        ]);
        await page.waitForLoadState('networkidle');
        await auditCurrentRoute(page, {
          label: '/volunteer/events/[id]',
          key: 'volunteer-event-detail',
          captureScreenshot: true,
        });
      }
    }

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');

    // C. Admin & SuperAdmin Portal (superadmin_cui covers all admin routes + /admin/super/tenants)
    await page.goto('/admin/login', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Username or Email/i }).fill('superadmin_cui');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasSuper#2026');
    await page.getByRole('button', { name: 'Login as Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);

    await auditCurrentRoute(page, {
      label: '/admin/dashboard',
      key: 'admin-dashboard',
      captureScreenshot: true,
    });

    // Manage Events + Create + [id]/volunteers + [id]/edit
    await page.getByRole('link', { name: 'Manage Events' }).click();
    await expect(page).toHaveURL(/\/admin\/events$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, {
      label: '/admin/events',
      key: 'admin-events',
      captureScreenshot: true,
    });

    await page.getByRole('link', { name: 'Create Event' }).click();
    await expect(page).toHaveURL(/\/admin\/events\/create/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, {
      label: '/admin/events/create',
      key: 'admin-events-create',
      expectFormSpotlightOff: true,
      captureScreenshot: true,
    });

    await page.getByRole('link', { name: 'Manage Events' }).click();
    await expect(page).toHaveURL(/\/admin\/events$/);
    await page.waitForLoadState('networkidle');
    await page.locator('a[title="Volunteers"]').first().click();
    await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]+\/volunteers/i);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, {
      label: '/admin/events/[id]/volunteers',
      key: 'admin-event-volunteers',
    });

    await page.getByRole('link', { name: 'Manage Events' }).click();
    await expect(page).toHaveURL(/\/admin\/events$/);
    await page.locator('a[title="Edit"]').first().click();
    await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]+\/edit/i);
    await expect(page.getByLabel('Event Name')).toBeVisible();
    await auditCurrentRoute(page, {
      label: '/admin/events/[id]/edit',
      key: 'admin-event-edit',
      expectFormSpotlightOff: true,
    });

    // All Volunteers + /admin/volunteers/[id]
    await page.getByRole('link', { name: 'All Volunteers' }).click();
    await expect(page).toHaveURL(/\/admin\/volunteers$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, { label: '/admin/volunteers', key: 'admin-volunteers' });

    await page.getByRole('link', { name: 'View' }).first().click();
    await expect(page).toHaveURL(/\/admin\/volunteers\/[0-9a-f-]+/i);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, {
      label: '/admin/volunteers/[id]',
      key: 'admin-volunteer-detail',
    });

    // Applications
    await page.getByRole('link', { name: 'Applications' }).click();
    await expect(page).toHaveURL(/\/admin\/applications$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, { label: '/admin/applications', key: 'admin-applications' });

    // Roles + /admin/roles/[eventId]
    await page.getByRole('link', { name: 'Role Assignment' }).click();
    await expect(page).toHaveURL(/\/admin\/roles$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, { label: '/admin/roles', key: 'admin-roles' });

    await page.getByRole('link', { name: 'Assign Roles' }).first().click();
    await expect(page).toHaveURL(/\/admin\/roles\/[0-9a-f-]+/i);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, { label: '/admin/roles/[eventId]', key: 'admin-roles-detail' });

    // Attendance + /admin/attendance/[eventId]
    await page.getByRole('link', { name: 'Attendance' }).click();
    await expect(page).toHaveURL(/\/admin\/attendance$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, { label: '/admin/attendance', key: 'admin-attendance' });

    await page.getByRole('link', { name: 'Mark Attendance' }).first().click();
    await expect(page).toHaveURL(/\/admin\/attendance\/[0-9a-f-]+/i);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, {
      label: '/admin/attendance/[eventId]',
      key: 'admin-attendance-detail',
      captureScreenshot: true,
    });

    // Certificates + /admin/certificates/all
    await page.getByRole('link', { name: 'Certificates' }).click();
    await expect(page).toHaveURL(/\/admin\/certificates$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, { label: '/admin/certificates', key: 'admin-certificates' });

    await page.getByRole('link', { name: 'View All Certificates' }).click();
    await expect(page).toHaveURL(/\/admin\/certificates\/all$/);
    await page.waitForLoadState('networkidle');
    await auditCurrentRoute(page, {
      label: '/admin/certificates/all',
      key: 'admin-certificates-all',
    });

    // Audit Logs
    await page.getByRole('link', { name: 'Audit Logs' }).click();
    await expect(page).toHaveURL(/\/admin\/audit-logs$/);
    await expect(page.getByLabel('Search')).toBeVisible();
    await auditCurrentRoute(page, {
      label: '/admin/audit-logs',
      key: 'admin-audit-logs',
      expectFormSpotlightOff: true,
      captureScreenshot: true,
    });

    // SuperAdmin Tenants
    await page.getByRole('link', { name: 'Organizations' }).click();
    await expect(page).toHaveURL(/\/admin\/super\/tenants$/);
    await page.getByRole('button', { name: 'New Organization' }).click();
    await expect(page.getByLabel(/Organization Name/i)).toBeVisible();
    await auditCurrentRoute(page, {
      label: '/admin/super/tenants',
      key: 'admin-super-tenants',
      expectFormSpotlightOff: true,
      captureScreenshot: true,
    });
  });
});
