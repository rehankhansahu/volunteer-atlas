import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Unified Admin Auth & Hidden SuperAdmin Login', () => {
  test('/admin/login has Sign in & Register tabs, zero SuperAdmin mention, active org dropdown, and fits 1366x768', async ({
    page,
  }) => {
    await page.route('**/api/v1/platform/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { readOnly: false, updatedAt: null, updatedBy: null } }),
      });
    });
    await page.route('**/api/v1/tenants', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            { id: 't-1', name: 'COMSATS Welfare Society', slug: 'comsats-welfare', tagline: '' },
            { id: 't-2', name: 'Al-Khidmat Youth Corps', slug: 'alkhidmat-youth', tagline: '' },
          ],
        }),
      });
    });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/admin/login', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Register' })).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toLowerCase()).not.toContain('superadmin');
    expect(bodyText.toLowerCase()).not.toContain('super admin');

    // Desktop Sign in fits in one viewport without vertical or horizontal overflow
    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    // Organization dropdown contains active orgs
    const orgOptions = await page.locator('#tenantSlug option').allInnerTexts();
    expect(orgOptions.some((o) => o.includes('comsats-welfare'))).toBe(true);
    expect(orgOptions.some((o) => o.includes('alkhidmat-youth'))).toBe(true);

    // Switch to Register tab: no Organization dropdown, 2-step flow, clean heading
    await page.getByRole('tab', { name: 'Register' }).click();
    await expect(page).toHaveURL(/\/admin\/login\?tab=register/);
    await expect(page.locator('#tenantSlug')).toHaveCount(0);
    await expect(
      page.getByText('Main ek nayi organization register karwana chahta hoon')
    ).toHaveCount(0);
    await expect(page.getByText('Step 1 of 2: Organization details')).toBeVisible();

    // Verify Organization Name input & Organization Type select have aligned heights & labels
    const alignMetrics = await page.evaluate(() => {
      const nameInput = document.querySelector('input[name="orgName"]') as HTMLElement | null;
      const typeSelect = document.querySelector('select[name="orgType"]') as HTMLElement | null;
      const nameRect = nameInput?.getBoundingClientRect();
      const typeRect = typeSelect?.getBoundingClientRect();
      return {
        heightDiff: nameRect && typeRect ? Math.abs(nameRect.height - typeRect.height) : 999,
        topDiff: nameRect && typeRect ? Math.abs(nameRect.top - typeRect.top) : 999,
      };
    });
    expect(alignMetrics.heightDiff).toBeLessThanOrEqual(2);
    expect(alignMetrics.topDiff).toBeLessThanOrEqual(2);

    // Step 1 validation works on empty Next click
    await page.getByRole('button', { name: /Next: Admin account/i }).click();
    await expect(page.getByText(/Organization name is required/i)).toBeVisible();

    // Fill Step 1 and advance to Step 2
    await page.locator('input[name="orgName"]').fill('Edhi Youth Wing');
    await page.locator('select[name="orgType"]').selectOption('NGO');
    await page.locator('input[name="city"]').fill('Islamabad');
    await page.locator('input[name="country"]').fill('Pakistan');
    await page.locator('input[name="phone"]').fill('+92 300 0000000');
    await page.locator('input[name="officialEmail"]').fill('info@edhiyouth.org');
    await page.locator('input[name="plannedEventTypes"]').fill('Blood drives, workshops');
    await page.locator('input[name="firstPlannedEvent"]').fill('Campus Relief Camp');
    await page.locator('input[name="expectedVolunteers"]').fill('30');
    await page
      .locator('textarea[name="description"]')
      .fill('Community service and campus relief organization.');

    await page.getByRole('button', { name: /Next: Admin account/i }).click();
    await expect(page.getByText('Step 2 of 2: Admin account')).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Submit for review/i })).toBeVisible();

    // Verify Back preserves Step 1 values
    await page.getByRole('button', { name: /^Back$/i }).click();
    await expect(page.getByText('Step 1 of 2: Organization details')).toBeVisible();
    await expect(page.locator('input[name="orgName"]')).toHaveValue('Edhi Youth Wing');

    // Light & Dark axe check + no clipping/overflow on Register tab
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      ).toEqual([]);
    }
  });

  test('/admin/register redirects permanently to /admin/login?tab=register', async ({ page }) => {
    await page.goto('/admin/register');
    await expect(page).toHaveURL(/\/admin\/login\?tab=register/);
    await expect(page.getByRole('tab', { name: 'Register' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  test('/superadmin/login is hidden from sitemap, robots, and home page, has noindex, and fits 1366x768', async ({
    page,
    request,
  }) => {
    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).not.toContain('superadmin');

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).not.toContain('superadmin');

    await page.goto('/', { waitUntil: 'networkidle' });
    expect(await page.locator('a[href*="superadmin"]').count()).toBe(0);

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/superadmin/login', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Platform Sign In' })).toBeVisible();
    await expect(page.locator('#tenantSlug')).toHaveCount(0);

    const robotsMeta = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robotsMeta).toContain('noindex');
    expect(robotsMeta).toContain('nofollow');

    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.waitForTimeout(200);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      ).toEqual([]);
    }
  });

  test('/superadmin/login submits in Read-Only Mode and shows Read-Only banner + Disable button after login', async ({
    page,
  }) => {
    await page.route('**/api/v1/platform/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            readOnly: true,
            updatedAt: '2026-12-19T03:41:45.148Z',
            updatedBy: 'SUPER_ADMIN',
          },
        }),
      });
    });
    await page.route('**/api/v1/auth/superadmin/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            accessToken: 'mock-sa-token',
            user: {
              id: 'sa-1',
              name: 'Platform SuperAdmin',
              email: 'sa@test.local',
              role: 'SUPER_ADMIN',
              tenantId: 't-1',
              tenantSlug: 'comsats-welfare',
            },
            tenant: {
              id: 't-1',
              slug: 'comsats-welfare',
              name: 'COMSATS Welfare Society',
              status: 'ACTIVE',
            },
          },
        }),
      });
    });
    await page.route('**/api/v1/tenants/manage', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });

    await page.goto('/superadmin/login', { waitUntil: 'networkidle' });
    await expect(page.getByText('Platform Read-Only mode mein hai.')).toBeVisible();
    await expect(page.locator('form button[type="submit"]')).toBeEnabled();

    await page.getByRole('textbox', { name: /Username/i }).fill('mock_superadmin');
    await page.getByRole('textbox', { name: /^Password/i }).fill('MockPass#1234');
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(/\/admin\/super\/tenants/);
    await expect(page.getByText(/Platform Read-Only Mode is active/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Disable Read-Only Mode/i })).toBeEnabled();
  });

  test('/admin/login?tab=register auto-retries once on 504 with friendly wake-up message', async ({
    page,
  }) => {
    await page.route('**/api/v1/platform/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { readOnly: false, updatedAt: null, updatedBy: null } }),
      });
    });
    let attempts = 0;
    await page.route('**/api/v1/org-registrations', async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 504,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'TIMEOUT', message: 'Gateway Timeout' } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            slug: 'wakeup-org',
            status: 'PENDING_EMAIL_VERIFICATION',
            alreadySubmitted: true,
          },
        }),
      });
    });

    await page.goto('/admin/login?tab=register', { waitUntil: 'networkidle' });
    await page.locator('input[name="orgName"]').fill('Wakeup Test Org');
    await page.locator('select[name="orgType"]').selectOption('NGO');
    await page.locator('input[name="city"]').fill('Islamabad');
    await page.locator('input[name="country"]').fill('Pakistan');
    await page.locator('input[name="phone"]').fill('+92 300 0000000');
    await page.locator('input[name="officialEmail"]').fill('info@wakeup.org');
    await page.locator('input[name="plannedEventTypes"]').fill('Health camps');
    await page.locator('input[name="firstPlannedEvent"]').fill('Camp 1');
    await page.locator('input[name="expectedVolunteers"]').fill('20');
    await page
      .locator('textarea[name="description"]')
      .fill('Testing automatic 504 retry and idempotent response.');

    await page.getByRole('button', { name: /Next: Admin account/i }).click();
    await page.locator('input[name="applicantName"]').fill('Test Applicant');
    await page.locator('input[name="applicantEmail"]').fill('applicant@wakeup.org');
    await page.locator('input[name="password"]').fill('StrongPass123');
    await page.locator('input[name="confirmPassword"]').fill('StrongPass123');
    await page.getByRole('button', { name: /Submit for review/i }).click();

    await expect(page.getByRole('heading', { name: 'Already Submitted' })).toBeVisible();
    expect(attempts).toBe(2);
  });
});
