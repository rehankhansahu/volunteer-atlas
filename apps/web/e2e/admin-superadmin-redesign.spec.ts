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

    // Switch to Register tab: no Organization dropdown, org fields + Google button visible
    await page.getByRole('tab', { name: 'Register' }).click();
    await expect(page).toHaveURL(/\/admin\/login\?tab=register/);
    await expect(page.locator('#tenantSlug')).toHaveCount(0);
    await expect(
      page.getByText('Main ek nayi organization register karwana chahta hoon')
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();

    // Validation works on empty Google register click
    await page.getByRole('button', { name: /Continue with Google/i }).click();
    await expect(page.getByText(/Please fill all required organization details/i)).toBeVisible();

    // Light & Dark axe check on /admin/login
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
});
